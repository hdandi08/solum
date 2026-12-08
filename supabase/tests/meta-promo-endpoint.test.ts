import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
Deno.env.set("SUPABASE_URL", "https://rodvvmfzkyjsqbufkjbc.supabase.co");
Deno.env.set("STRIPE_SECRET_KEY", "sk_test_fixture");
Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", "fixture-service-role");
for (
  const key of [
    "META_PROMO_ENABLED",
    "MULTI_KIT_CHECKOUT_ENABLED",
    "CHECKOUT_RESERVATIONS_ENABLED",
  ]
) Deno.env.set(key, "true");
Deno.env.set("META_PROMO_ENTRY_SECRET", "fixture-entry-secret");
let transport: typeof fetch = () =>
  Promise.reject(Error("Unexpected external request"));
globalThis.fetch = (...args) => transport(...args);
let handler: (r: Request) => Promise<Response>;
const serve = Deno.serve;
Deno.serve = ((fn: typeof handler) => {
  handler = fn;
}) as typeof Deno.serve;
await import("../functions/meta-promo/index.ts");
Deno.serve = serve;
const submit = (body: any) =>
  handler(
    new Request("http://localhost", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  );
Deno.test("DEV claim stores exact consent and returns preview without outbound email", async () => {
  transport = async (input, init) => {
    const req = new Request(input, init),
      url = new URL(req.url),
      body = await req.json();
    if (url.pathname.endsWith("/rpc/rate_limit_meta_promo")) {
      return Response.json(true);
    }
    if (url.pathname.endsWith("/rpc/record_meta_promo_visit")) {
      return Response.json({
        visitor_token: "11111111-1111-4111-8111-111111111111",
        eligible: true,
        blocked: false,
      });
    }
    if (url.pathname.endsWith("/rpc/claim_meta_promo")) {
      assertEquals(body.p_email, "fixture@example.test");
      assertEquals(body.p_marketing_consent, false);
      assertEquals(body.p_consent_text, "Send me SOLUM news and offers");
      assertEquals(body.p_consent_version, "black-friday-2026-v1");
      return Response.json({
        code: "BF-fixture",
        email: body.p_email,
        discount_percent: 10,
        ends_at: "2026-12-01T00:00:00Z",
      });
    }
    throw Error(`Unexpected outbound ${url.hostname}${url.pathname}`);
  };
  const res = await submit({
    action: "claim",
    visitor_token: "11111111-1111-4111-8111-111111111111",
    email: " Fixture@Example.test ",
    marketing_consent: false,
    attribution_checked: true,
  });
  assertEquals(res.status, 200);
  assertEquals((await res.json()).email_delivery, "preview");
  Deno.env.set("META_PROMO_ENABLED", "false");
  assertEquals((await submit({ action: "claim" })).status, 409);
  Deno.env.set("META_PROMO_ENABLED", "true");
});
Deno.test("invalid consent, unknown action and affiliate claim cannot acquire grant", async () => {
  let claim = false;
  transport = async (input) => {
    const url = new URL(String(input instanceof Request ? input.url : input));
    if (url.pathname.endsWith("/rpc/rate_limit_meta_promo")) {
      return Response.json(true);
    }
    if (url.pathname.endsWith("/rpc/record_meta_promo_visit")) {
      return Response.json({
        visitor_token: "11111111-1111-4111-8111-111111111111",
        eligible: false,
        blocked: true,
      });
    }
    claim = true;
    throw Error("Unexpected");
  };
  assertEquals(
    (await submit({
      action: "claim",
      visitor_token: "11111111-1111-4111-8111-111111111111",
      email: "fixture@example.test",
      marketing_consent: false,
      attribution: { awc: "partner" },
      attribution_checked: true,
    })).status,
    409,
  );
  assertEquals(claim, false);
  assertEquals((await submit({ action: "unknown" })).status, 400);
  assertEquals((await submit({ action: "capture" })).status, 409);
});

Deno.test("repeat welcome signup emails the existing code without exposing it to a new browser", async () => {
  const visitor = "11111111-1111-4111-8111-111111111111";
  const code = "WELCOME-ABCDEF1234567890";
  const email = "fixture@example.test";
  let deliveries = 0;
  Deno.env.set("WELCOME_PROMO_ENABLED", "true");
  Deno.env.set("WELCOME_PROMO_EMAIL_ENABLED", "true");
  Deno.env.set("RESEND_API_KEY", "fixture-resend-key");
  transport = async (input, init) => {
    const req = new Request(input, init);
    const url = new URL(req.url);
    if (url.pathname.endsWith("/rpc/rate_limit_meta_promo")) return Response.json(true);
    if (url.pathname.endsWith("/rpc/record_welcome_promo_visit")) {
      return Response.json({ visitor_token: visitor, eligible: true, blocked: false });
    }
    if (url.pathname.endsWith("/rpc/claim_welcome_promo")) {
      const body = await req.json();
      assertEquals(body.p_email, email);
      assertEquals(body.p_code, null);
      return Response.json({
        recovery_required: true,
        email_claim: {
          id: "existing-claim", code, email, email_kit: "ritual", email_sent_at: null,
          created_at: "2026-11-20T00:00:00Z", email_dispatch_id: "new-delivery", email_dispatch_at: new Date().toISOString(),
        },
      });
    }
    if (url.hostname === "api.resend.com") {
      const mail = await req.json();
      assertEquals(mail.to, [email]);
      assertEquals(mail.text.includes(code), true);
      assertEquals(req.headers.get("Idempotency-Key"), "welcome-offer/new-delivery");
      deliveries++;
      return Response.json({ id: "resend-fixture" });
    }
    if (req.method === "PATCH" && url.pathname.endsWith("/meta_promo_claims")) {
      assertEquals(url.searchParams.get("welcome_email_dispatch_id"), "eq.new-delivery");
      return new Response(null, { status: 204 });
    }
    throw Error(`Unexpected outbound ${url.hostname}${url.pathname}`);
  };
  try {
    const response = await submit({
      action: "claim", visitor_token: visitor, email, marketing_consent: false,
      attribution_checked: true, landing_url: "https://dev.bysolum.co.uk/",
    });
    assertEquals(response.status, 200);
    assertEquals(await response.json(), { recovery_required: true, email_delivery: "sent" });
    assertEquals(deliveries, 1);
  } finally {
    for (const key of ["WELCOME_PROMO_ENABLED", "WELCOME_PROMO_EMAIL_ENABLED", "RESEND_API_KEY"]) Deno.env.delete(key);
  }
});

Deno.test("public offer capture saves normalized email without private claim or outbound email", async () => {
  const visitor = "11111111-1111-4111-8111-111111111111";
  Deno.env.set("WELCOME_PROMO_ENABLED", "true");
  Deno.env.set("WELCOME_PROMO_EMAIL_ENABLED", "true");
  let captures = 0;
  transport = async (input, init) => {
    const req = new Request(input, init), url = new URL(req.url);
    const body = await req.json();
    if (url.pathname.endsWith("/rpc/rate_limit_meta_promo")) {
      assertEquals(body.p_action, "claim"); return Response.json(true);
    }
    if (url.pathname.endsWith("/rpc/record_welcome_promo_visit")) return Response.json({ visitor_token: visitor, eligible: true, blocked: false });
    if (url.pathname.endsWith("/rpc/capture_shared_offer_lead")) {
      captures++;
      assertEquals(body, { p_visitor_token: visitor, p_email: "fixture@example.test", p_marketing_consent: false, p_kit: "ritual", p_code: "WELCOME10" });
      return Response.json({ id: "stable-lead-id" });
    }
    throw Error("Capture must not claim private codes or contact email providers");
  };
  try {
    const response = await submit({ action: "capture", visitor_token: visitor, email: " Fixture@Example.test ", marketing_consent: false, kit: "ritual", code: "WELCOME10", attribution_checked: true, landing_url: "https://dev.bysolum.co.uk/" });
    assertEquals(response.status, 200);
    assertEquals(await response.json(), { success: true, lead_event_id: "stable-lead-id" });
    assertEquals(captures, 1);
  } finally { Deno.env.delete("WELCOME_PROMO_ENABLED"); Deno.env.delete("WELCOME_PROMO_EMAIL_ENABLED"); }
});

Deno.test("public capture rejects blocked attribution and failed saves without leaking private codes", async () => {
  Deno.env.set("WELCOME_PROMO_ENABLED", "true");
  const visitor = "11111111-1111-4111-8111-111111111111";
  const request = { action: "capture", visitor_token: visitor, email: "fixture@example.test", marketing_consent: false, code: "WELCOME10", attribution_checked: true, landing_url: "https://dev.bysolum.co.uk/" };
  let blocked = true, captures = 0;
  transport = async (input) => {
    const url = new URL(String(input instanceof Request ? input.url : input));
    if (url.pathname.endsWith("/rpc/rate_limit_meta_promo")) return Response.json(true);
    if (url.pathname.endsWith("/rpc/record_welcome_promo_visit")) return Response.json({ visitor_token: visitor, eligible: !blocked, blocked });
    if (url.pathname.endsWith("/rpc/capture_shared_offer_lead")) { captures++; return Response.json({ message: "fixture save failed" }, { status: 500 }); }
    throw Error("Unexpected external operation");
  };
  try {
    assertEquals((await submit(request)).status, 409); assertEquals(captures, 0);
    blocked = false;
    assertEquals((await submit({ ...request, attribution_checked: false })).status, 409); assertEquals(captures, 0);
    assertEquals((await submit({ ...request, email: "invalid" })).status, 400); assertEquals(captures, 0);
    const failed = await submit(request);
    assertEquals(failed.status, 409);
    assertEquals(await failed.json(), { error: "Offer details could not be saved.", code: "capture_unavailable" });
    assertEquals(captures, 1);
  } finally { Deno.env.delete("WELCOME_PROMO_ENABLED"); }
});
