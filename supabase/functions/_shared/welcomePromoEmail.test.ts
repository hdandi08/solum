import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { sendWelcomePromoEmail } from "./welcomePromoEmail.ts";
import { welcomeStorefrontOrigin } from "./metaPromo.ts";

const now = Date.parse("2026-11-30T21:00:00Z");
const claim = {
  id: "claim-id",
  email: "new-buyer@example.test",
  code: "WELCOME-ABCDEF1234567890",
  created_at: new Date(now).toISOString(),
  email_kit: "ritual",
  email_sent_at: null,
};

Deno.test("welcome email retries use the same key and contain a private code and dev kit link", async () => {
  let count = 0;
  const send: typeof fetch = async (input, init) => {
    count++;
    assertEquals(String(input), "https://api.resend.com/emails");
    assertEquals(
      new Headers(init?.headers).get("Idempotency-Key"),
      "welcome-offer/claim-id",
    );
    const mail = JSON.parse(String(init?.body));
    assertEquals(mail.to, [claim.email]);
    assertEquals(mail.subject, "Your SOLUM welcome");
    assertEquals(mail.text.includes(claim.code), true);
    assertEquals(
      mail.text.includes(
        "https://dev.d3pa095gzazg3c.amplifyapp.com/buy?kit=ritual",
      ),
      true,
    );
    return Response.json({ id: "email-id" });
  };
  assertEquals(
    await sendWelcomePromoEmail(claim, "resend-key", send, now),
    "sent",
  );
  assertEquals(
    await sendWelcomePromoEmail(claim, "resend-key", send, now),
    "sent",
  );
  assertEquals(
    await sendWelcomePromoEmail(
      { ...claim, email_sent_at: claim.created_at },
      "resend-key",
      send,
      now,
    ),
    "sent",
  );
  assertEquals(
    await sendWelcomePromoEmail(
      claim,
      "resend-key",
      send,
      now + 24 * 60 * 60 * 1000,
    ),
    "failed",
  );
  assertEquals(
    await sendWelcomePromoEmail(claim, undefined, send, now),
    "onscreen",
  );
  assertEquals(count, 2);
});

Deno.test("the production welcome email points to the live kit checkout", async () => {
  const origin = welcomeStorefrontOrigin((key) => key === "SUPABASE_URL" ? "https://gvfptmjluxpngfjendbi.supabase.co" : undefined);
  const send: typeof fetch = async (_input, init) => {
    const mail = JSON.parse(String(init?.body));
    assertEquals(mail.text.includes("https://bysolum.co.uk/buy?kit=ritual"), true);
    return Response.json({ id: "email-id" });
  };
  assertEquals(await sendWelcomePromoEmail(claim, "resend-key", send, now, origin), "sent");
});
