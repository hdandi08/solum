import { welcomeStorefrontOrigin } from "./metaPromo.ts";

type WelcomeClaim = {
  id: string;
  email: string;
  code: string;
  created_at: string;
  email_kit: string | null;
  email_sent_at: string | null;
  email_dispatch_id?: string | null;
  email_dispatch_at?: string | null;
};

export async function sendWelcomePromoEmail(
  claim: WelcomeClaim,
  resendKey: string | undefined,
  send = fetch,
  now = Date.now(),
  storefrontOrigin = welcomeStorefrontOrigin(),
): Promise<"sent" | "onscreen" | "failed"> {
  if (claim.email_sent_at) return "sent";
  if (!resendKey) return "onscreen";
  // Resend keeps idempotency keys for 24 hours, including a lost response.
  if (!(now - Date.parse(claim.email_dispatch_at ?? claim.created_at) < 23 * 60 * 60 * 1000)) {
    return "failed";
  }
  const url = new URL("/buy", storefrontOrigin);
  if (claim.email_kit === "ground" || claim.email_kit === "ritual") {
    url.searchParams.set("kit", claim.email_kit);
  }
  const label = url.searchParams.has("kit")
    ? "Return to your kit"
    : "Choose your kit";
  try {
    const response = await send("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${resendKey}`,
        "Content-Type": "application/json",
        "Idempotency-Key": `welcome-offer/${claim.email_dispatch_id ?? claim.id}`,
      },
      body: JSON.stringify({
        from: "SOLUM <no-reply@orders.bysolum.co.uk>",
        to: [claim.email],
        subject: "Your SOLUM welcome",
        text: [
          "Enjoy 10% off your first SOLUM order.",
          `Your personal code is ${claim.code}.`,
          "Use this email address when you check out.",
          `${label}: ${url.href}`,
        ].join("\n\n"),
      }),
      signal: AbortSignal.timeout(8000),
    });
    return response.ok ? "sent" : "failed";
  } catch {
    return "failed";
  }
}
