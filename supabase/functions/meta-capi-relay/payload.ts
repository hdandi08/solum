import { basketOfferPricePence } from '../_shared/productBasket.ts';

const KIT_PRICES = new Map([["ground", 65], ["ritual", 85]]);
const COMMERCE_EVENTS = new Set(["AddToCart", "InitiateCheckout", "ViewContent"]);
const QUALIFIED_REASONS = new Set([
  "product_detail", "guided_kit_view", "ritual_50", "creator_50",
  "unboxing_50", "ritual_multi", "offer_reached",
]);

type MetaItem = { id: string; quantity: number; item_price: number };

export function relayCustomData(eventName: string, body: Record<string, unknown>) {
  if (eventName === "QualifiedVisit") {
    return typeof body.reason === "string" && QUALIFIED_REASONS.has(body.reason)
      ? { reason: body.reason }
      : null;
  }
  if (!COMMERCE_EVENTS.has(eventName)) return null;

  if (body.contents !== undefined) {
    if (!Array.isArray(body.contents) || body.contents.length < 1 || body.contents.length > 13) return null;
    const contents: MetaItem[] = [];
    for (const item of body.contents) {
      const id = item?.id;
      const basePence = basketOfferPricePence(id);
      const kit = KIT_PRICES.has(id);
      if (!basePence || !Number.isSafeInteger(item.quantity) || item.quantity < 1 ||
        item.quantity > (kit ? 5 : 10) || !Number.isFinite(item.item_price) ||
        item.item_price <= 0 || item.item_price * 100 > basePence + 0.01 ||
        contents.some(existing => existing.id === id)) return null;
      contents.push({ id, quantity: item.quantity, item_price: item.item_price });
    }
    const numItems = contents.reduce((sum, item) => sum + item.quantity, 0);
    const pence = contents.reduce((sum, item) => sum + item.quantity * Math.round(item.item_price * 100), 0);
    const kitQuantity = contents.reduce((sum, item) => sum + (KIT_PRICES.has(item.id) ? item.quantity : 0), 0);
    if (kitQuantity > 5 || typeof body.value !== "number" || Math.abs(body.value * 100 - pence) > 0.01) return null;
    return {
      currency: "GBP",
      content_type: "product",
      content_ids: contents.map(item => item.id),
      ...(contents.length === 1 && KIT_PRICES.has(contents[0].id) ? { content_name: contents[0].id.toUpperCase() } : {}),
      contents,
      num_items: numItems,
      value: pence / 100,
    };
  }

  // Accept the original single-kit payload during rolling storefront releases.
  if (typeof body.kit_id !== "string" || !KIT_PRICES.has(body.kit_id)) return null;
  const value = typeof body.value === "number" && Number.isFinite(body.value) && body.value > 0
    ? body.value
    : undefined;
  return {
    currency: "GBP",
    content_type: "product",
    content_ids: [body.kit_id],
    content_name: body.kit_id.toUpperCase(),
    ...(eventName === "ViewContent" ? {} : { num_items: 1 }),
    ...(value === undefined ? {} : { value }),
  };
}
