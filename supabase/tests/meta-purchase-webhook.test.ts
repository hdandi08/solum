import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { BASKET_FLOW, quoteProductBasket } from "../functions/_shared/productBasket.ts";

Deno.env.set("SUPABASE_URL", "https://gvfptmjluxpngfjendbi.supabase.co");
Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", "mock-only");
Deno.env.set("STRIPE_SECRET_KEY", "sk_live_mock_only");
Deno.env.set("STRIPE_WEBHOOK_SECRET", "whsec_mock_only");
Deno.env.set("META_CAPI_ACCESS_TOKEN", "mock-only");
Deno.env.delete("POSTHOG_PROJECT_KEY");
Deno.env.delete("TIKTOK_EVENTS_ACCESS_TOKEN");

let transport: typeof fetch = () => Promise.reject(Error("Unexpected network request"));
globalThis.fetch = (...args) => transport(...args);
let handler: (request: Request) => Promise<Response>;
const serve = Deno.serve;
Deno.serve = ((run: typeof handler) => {
  handler = run;
}) as typeof Deno.serve;
await import("../functions/stripe-webhook/index.ts");
Deno.serve = serve;

async function deliver(paymentId: string) {
  const timestamp = Math.floor(Date.now() / 1000);
  const body = JSON.stringify({
    id: "evt_mock",
    type: "payment_intent.succeeded",
    data: { object: { id: paymentId, livemode: true, metadata: { checkout_flow: BASKET_FLOW } } },
  });
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode("whsec_mock_only"),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${timestamp}.${body}`));
  const hex = Array.from(new Uint8Array(signature), byte => byte.toString(16).padStart(2, "0")).join("");
  return handler(new Request("http://localhost", {
    method: "POST",
    headers: { "stripe-signature": `t=${timestamp},v1=${hex}` },
    body,
  }));
}

Deno.test("Meta receives a stable hashed external ID with the original browser ID when present", async () => {
  const customerId = "11111111-1111-4111-8111-111111111111";
  const attemptId = "22222222-2222-4222-8222-222222222222";
  const orderId = "33333333-3333-4333-8333-333333333333";
  const quote = quoteProductBasket([{ id: "starter", quantity: 1 }]);
  const browserId = "fb.1.1760000000000.123456789";
  const clickId = "fb.1.1760000000000.mock-click";
  const received: Array<{ event_name: string; event_id: string; user_data: Record<string, unknown> }> = [];

  for (const [paymentId, fbp] of [["pi_with_browser_id", browserId], ["pi_without_browser_id", ""]]) {
    const attempt = {
      id: attemptId,
      order_id: orderId,
      payment_id: paymentId,
      quote,
      state: "paid",
      buyer: { email: "customer@example.test" },
    };
    transport = async (input, init) => {
      const request = new Request(input, init);
      const url = new URL(request.url);
      if (url.hostname === "api.stripe.com") {
        assertEquals(url.pathname, `/v1/payment_intents/${paymentId}`);
        return Response.json({
          id: paymentId, livemode: true, currency: "gbp", status: "succeeded",
          amount: quote.amount_pence, amount_received: quote.amount_pence,
          metadata: { checkout_flow: BASKET_FLOW, basket_checkout_id: attemptId, fbp, fbc: clickId },
        });
      }
      if (url.hostname === "graph.facebook.com") {
        const { data } = await request.json();
        received.push(...data);
        return Response.json({ events_received: 1 });
      }
      if (url.pathname.endsWith("/product_basket_checkouts") || url.pathname.endsWith("/rpc/settle_product_basket")) {
        return Response.json(attempt);
      }
      if (url.pathname.endsWith("/events")) return Response.json({ id: "claim" });
      if (url.pathname.endsWith("/orders")) {
        const selected = url.searchParams.get("select")?.split(",").map(value => value.trim()) ?? [];
        return Response.json({
          id: orderId, status: "paid", shipping_address: {}, amount_pence: quote.amount_pence,
          ...(selected.includes("customer_id") && { customer_id: customerId }),
          customer_confirmation_email_sent_at: "2026-12-14T12:00:00Z",
          admin_notification_email_sent_at: "2026-12-14T12:00:00Z",
        });
      }
      throw Error(`Unexpected mocked request to ${url.hostname}${url.pathname}`);
    };

    assertEquals((await deliver(paymentId)).status, 200);
  }

  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`solum:customer:${customerId}`));
  const externalId = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
  assertEquals(received.map(({ event_name, event_id, user_data }) => ({ event_name, event_id, user_data })), [
    {
      event_name: "Purchase", event_id: "pi_with_browser_id",
      user_data: { fbp: browserId, fbc: clickId, external_id: [externalId] },
    },
    {
      event_name: "Purchase", event_id: "pi_without_browser_id",
      user_data: { fbc: clickId, external_id: [externalId] },
    },
  ]);
});
