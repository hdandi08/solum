import { createClient } from "https://esm.sh/@supabase/supabase-js@2?target=deno";
import {
  META_PROMO_CONSENT_TEXT,
  META_PROMO_CONSENT_VERSION,
  META_PROMO_ENDS_AT,
  metaPromoEnabled,
  readSharedOffer,
  recordPromoVisit,
  welcomePromoEnabled,
} from "../_shared/metaPromo.ts";
import { sendWelcomePromoEmail } from "../_shared/welcomePromoEmail.ts";
import { ReservationError } from "../_shared/checkoutReservation.ts";
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Content-Type": "application/json",
  "Cache-Control": "no-store",
};
const db = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
);
const json = (body: any, status = 200) =>
  Response.json(body, { status, headers: cors });
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const welcome = welcomePromoEnabled();
  if (!welcome && !metaPromoEnabled()) {
    return json(
      { error: "Offer is unavailable.", code: "promo_unavailable" },
      409,
    );
  }
  try {
    if (Number(req.headers.get("content-length")) > 12000) {
      return json({ error: "Invalid request" }, 400);
    }
    const raw = await req.text();
    if (raw.length > 12000) return json({ error: "Invalid request" }, 400);
    const body = JSON.parse(raw);
    if (!body || !["visit", "quote", "claim", "capture"].includes(body.action)) {
      return json({ error: "Invalid action" }, 400);
    }
    if (
      body.visitor_token !== undefined &&
      !/^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/i.test(
        body.visitor_token,
      )
    ) return json({ error: "Invalid visitor" }, 400);
    if (body.action === "quote") {
      return json({ shared_offer: welcome ? await readSharedOffer(db, body.offer) : null });
    }
    if (body.action === "capture" && !welcome) {
      return json({ error: "Offer is unavailable.", code: "promo_unavailable" }, 409);
    }
    // Hash the network address with a private key: no raw IPs are persisted.
    const ip = req.headers.get("cf-connecting-ip") ??
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
    const digest = await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(
        `${Deno.env.get("META_PROMO_ENTRY_SECRET")}:${ip}`,
      ),
    );
    const bucket = Array.from(new Uint8Array(digest)).map((x) =>
      x.toString(16).padStart(2, "0")
    ).join("");
    const limit = await db.rpc("rate_limit_meta_promo", {
      p_bucket: bucket,
      p_action: body.action === "capture" ? "claim" : body.action,
    });
    if (limit.error || limit.data !== true) {
      return json({ error: "Please try again later." }, 429);
    }
    const visit = await recordPromoVisit(db, body);
    if (body.action === "visit") {
      const sharedOffer = welcome && visit.eligible && !visit.blocked
        ? await readSharedOffer(db, body.offer)
        : null;
      return json({
        ...visit,
        shared_offer: sharedOffer,
        ends_at: welcome ? visit.ends_at : META_PROMO_ENDS_AT,
        discount_percent: 10,
      });
    }
    if (!visit.eligible || visit.blocked || body.attribution_checked !== true) {
      return json(
        { error: "Offer is unavailable.", code: "promo_unavailable" },
        409,
      );
    }
    const email = typeof body.email === "string"
      ? body.email.trim().toLowerCase()
      : "";
    if (
      !body.visitor_token || email.length > 254 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      typeof body.marketing_consent !== "boolean"
    ) return json({ error: "Enter a valid email and consent choice." }, 400);
    if (body.action === "capture") {
      const code = typeof body.code === "string" ? body.code.trim().toUpperCase() : "";
      if (!/^[A-Z0-9][A-Z0-9-]{2,31}$/.test(code) || /^(BF-|WELCOME-|REDEMPTION-)/.test(code)) {
        return json({ error: "Offer is unavailable.", code: "promo_unavailable" }, 409);
      }
      const { data: lead, error: captureError } = await db.rpc("capture_shared_offer_lead", {
        p_visitor_token: visit.visitor_token,
        p_email: email,
        p_marketing_consent: body.marketing_consent,
        p_kit: typeof body.kit === "string" ? body.kit : null,
        p_code: code,
      });
      if (captureError || !lead?.id) {
        return json({ error: "Offer details could not be saved.", code: "capture_unavailable" }, 409);
      }
      return json({ success: true, lead_event_id: lead.id });
    }
    if (welcome) {
      const code = typeof body.code === "string"
        ? body.code.trim().toUpperCase()
        : null;
      if (code !== null && !/^WELCOME-[A-F0-9]{16}$/.test(code)) {
        return json({
          error: "Check your code and email address.",
          code: "promo_unavailable",
        }, 409);
      }
      const { data: claim, error: claimError } = await db.rpc(
        "claim_welcome_promo",
        {
          p_visitor_token: body.visitor_token,
          p_email: email,
          p_code: code,
          p_marketing_consent: body.marketing_consent,
          p_kit: typeof body.kit === "string" ? body.kit : null,
        },
      );
      const recovery = claim?.recovery_required === true;
      const emailClaim = recovery ? claim.email_claim : claim;
      if (claimError || !emailClaim?.id) {
        return json({
          error:
            "We couldn’t apply the offer. Check your details or continue at the regular price.",
          code: "promo_unavailable",
        }, 409);
      }
      const resendKey =
        !code && Deno.env.get("WELCOME_PROMO_EMAIL_ENABLED") === "true"
          ? Deno.env.get("RESEND_API_KEY")
          : undefined;
      const delivery = await sendWelcomePromoEmail(emailClaim, resendKey);
      if (delivery === "sent" && !emailClaim.email_sent_at) {
        const delivered = db.from("meta_promo_claims")
          .update({ welcome_email_sent_at: new Date().toISOString() })
          .eq("id", emailClaim.id);
        const { error: emailError } = await (emailClaim.email_dispatch_id
          ? delivered.eq("welcome_email_dispatch_id", emailClaim.email_dispatch_id)
          : delivered.is("welcome_email_dispatch_id", null));
        if (emailError) console.error("WELCOME_EMAIL_STATUS_WRITE_FAILED");
      }
      if (recovery) return json({ recovery_required: true, email_delivery: delivery });
      return json({
        visitor_token: claim.visitor_token,
        code: claim.code,
        email: claim.email,
        discount_percent: claim.discount_percent,
        ends_at: claim.ends_at,
        email_delivery: delivery,
        ...(claim.new_claim && { lead_event_id: claim.id }),
      });
    }
    const { data, error } = await db.rpc("claim_meta_promo", {
      p_visitor_token: body.visitor_token,
      p_email: email,
      p_marketing_consent: body.marketing_consent,
      p_consent_text: META_PROMO_CONSENT_TEXT,
      p_consent_version: META_PROMO_CONSENT_VERSION,
    });
    if (error || !data?.code) {
      return json(
        { error: "Offer is unavailable.", code: "promo_unavailable" },
        409,
      );
    }
    // The personal code is shown on screen; claiming never sends an email.
    return json({
      ...data,
      email_delivery: Deno.env.get("SUPABASE_URL") ===
          "https://rodvvmfzkyjsqbufkjbc.supabase.co"
        ? "preview"
        : "onscreen",
    });
  } catch (error) {
    if (error instanceof ReservationError) {
      return json(
        { error: "Offer is unavailable.", code: error.code },
        error.status,
      );
    }
    if (error instanceof SyntaxError) {
      return json({ error: "Invalid request" }, 400);
    }
    console.error("META_PROMO_REQUEST_FAILED");
    return json(
      { error: "Offer is unavailable.", code: "promo_unavailable" },
      409,
    );
  }
});
