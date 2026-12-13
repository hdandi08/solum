// Decides whether a visitor is "qualified" (a convertible browser) and why.
// Strong signals fire immediately; otherwise require sustained engagement.
export function evaluateQualified({ productDetailViewed = false, guidedKitViewed = false, offerReached = false, ritualVideoPct = 0, creatorVideoEngaged = false, unboxingVideoPct = 0, scrollPct = 0, dwellMs = 0, ritualVideosEngaged = 0 } = {}) {
  if (productDetailViewed) return 'product_detail';
  if (guidedKitViewed) return 'guided_kit_view';
  if (ritualVideoPct >= 50) return 'ritual_50';
  if (creatorVideoEngaged) return 'creator_50';
  if (unboxingVideoPct >= 50) return 'unboxing_50';
  if (ritualVideosEngaged >= 3) return 'ritual_multi';
  if (offerReached && dwellMs >= 20000) return 'offer_reached';  // reached the kits AND spent >=20s — genuine consideration, not a fast scroll-through
  return null;
}
