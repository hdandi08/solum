import { assertEquals } from "jsr:@std/assert";
import { sendDeliveredEmail, sendFailedDeliveryEmail } from "./emails.ts";

Deno.test("Trustpilot is blind-copied only on the configured delivery email", async () => {
  const requests: { headers: Headers; body: Record<string, unknown> }[] = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (_input, init) => {
    requests.push({
      headers: new Headers(init?.headers),
      body: JSON.parse(String(init?.body)),
    });
    return Response.json({ id: "mock-resend-id" });
  };

  const to = "customer@example.test";
  const bcc = "example+fixture@invite.trustpilot.com";
  const orderId = "86d8234d-6a11-48ae-92a3-23b5c6acf460";

  try {
    assertEquals(await sendDeliveredEmail("mock-key", to, "Sam", { orderId, trustpilotBcc: bcc }), { ok: true });
    assertEquals(await sendDeliveredEmail("mock-key", to, "Sam", { orderId }), { ok: true });
    assertEquals(await sendDeliveredEmail("mock-key", to, "Sam", { orderId, trustpilotBcc: "wrong@example.test" }), { ok: true });
    assertEquals(await sendFailedDeliveryEmail("mock-key", to, "Sam", null), { ok: true });

    const [delivery, standard, invalid, failed] = requests;
    assertEquals(delivery.body.to, [to]);
    assertEquals(delivery.body.bcc, [bcc]);
    assertEquals(delivery.headers.get("Idempotency-Key"), `order-delivered/${orderId}`);
    assertEquals(standard.headers.get("Idempotency-Key"), delivery.headers.get("Idempotency-Key"));
    const snippet = String(delivery.body.html).match(/<script type="application\/json\+trustpilot">(.*?)<\/script>/)?.[1];
    assertEquals(JSON.parse(snippet ?? "{}"), {
      recipientEmail: to,
      recipientName: "Sam",
      referenceId: orderId,
    });

    for (const request of [standard, invalid, failed]) {
      assertEquals(Object.hasOwn(request.body, "bcc"), false);
      assertEquals(String(request.body.html).includes("application/json+trustpilot"), false);
    }
  } finally {
    globalThis.fetch = originalFetch;
  }
});
