import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { relayCustomData } from "./payload.ts";

Deno.test("mixed discounted checkout preserves Meta catalog IDs, amounts and quantities", () => {
  const contents = [
    { id: "ground", quantity: 1, item_price: 58.50 },
    { id: "ritual", quantity: 2, item_price: 76.50 },
  ];
  assertEquals(relayCustomData("InitiateCheckout", { contents, value: 211.50 }), {
    currency: "GBP",
    content_type: "product",
    content_ids: ["ground", "ritual"],
    contents,
    num_items: 3,
    value: 211.50,
  });
  assertEquals(relayCustomData("InitiateCheckout", { contents, value: 235 }), null);
});

Deno.test("single-kit checkout still accepts the original payload", () => {
  assertEquals(relayCustomData("InitiateCheckout", { kit_id: "ritual", value: 76.50 }), {
    currency: "GBP", content_type: "product", content_ids: ["ritual"],
    content_name: "RITUAL", num_items: 1, value: 76.50,
  });
});

Deno.test("qualified engagement carries only a recognised reason", () => {
  assertEquals(relayCustomData("QualifiedVisit", { kit_id: "ritual", reason: "creator_50" }), { reason: "creator_50" });
  assertEquals(relayCustomData("QualifiedVisit", { reason: "opened_video" }), null);
  assertEquals(relayCustomData("Purchase", { kit_id: "ritual", value: 85 }), null);
});

Deno.test("mixed bundle checkout preserves its Meta catalogue IDs and discounted merchandise", () => {
  const contents = [
    { id: "ritual", quantity: 1, item_price: 76.50 },
    { id: "starter", quantity: 1, item_price: 40.50 },
    { id: "08", quantity: 1, item_price: 7.20 },
  ];
  const event = relayCustomData("InitiateCheckout", { contents, value: 124.20 });
  if (!event || !('content_ids' in event)) throw Error('Expected a commerce event');
  assertEquals(event.content_ids, ["ritual", "starter", "08"]);
  assertEquals(event.num_items, 3);
  assertEquals(relayCustomData("InitiateCheckout", { contents, value: 128.50 }), null);
  assertEquals(relayCustomData("AddToCart", { contents: [{id:"unknown",quantity:1,item_price:5}],value:5 }), null);
});
