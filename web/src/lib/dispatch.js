import { tracked24Enabled } from './deliveryService.js';

// Dispatch-date logic for the one-time checkout.
//
// Rule (updated 2026-07-09, was noon): order before 6 PM UK time on a working
// day -> ships the next working day; at/after 6 PM, or on a weekend -> ships
// the second working day. Dispatch runs Monday to Friday. The delivery date
// is an estimate based on Royal Mail Tracked 24. Mirrors
// supabase/functions/_shared/dispatch.mjs — keep the two in sync.
//
// The cutoff is UK wall time regardless of the visitor's clock, so defaults
// convert to Europe/London. Explicit `now` arguments are treated as UK wall
// time (tests rely on this).
function ukNow() {
  return new Date(new Date().toLocaleString('en-US', { timeZone: 'Europe/London' }));
}

// Royal Mail Christmas and New Year closures for the 2026 festive period.
const festiveClosures = new Set(['2026-12-25', '2026-12-26', '2026-12-28', '2027-01-01']);

function isClosed(date, includeSaturday = false) {
  const day = date.getDay();
  if (day === 0 || (day === 6 && !includeSaturday)) return true;
  const dateKey = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  return festiveClosures.has(dateKey);
}

function addWorkingDays(from, n, includeSaturday = false) {
  const d = new Date(from);
  d.setHours(0, 0, 0, 0);
  let steps = n;
  while (steps > 0) {
    d.setDate(d.getDate() + 1);
    if (!isClosed(d, includeSaturday)) steps -= 1;
  }
  return d;
}

export function getDispatchDate(now = ukNow()) {
  const beforeCutoff = !isClosed(now) && now.getHours() < 18;
  return addWorkingDays(now, beforeCutoff ? 1 : 2);
}

// Royal Mail aims to deliver the next working day, including Saturday.
export function estDeliveryDate(dispatch) {
  return tracked24Enabled ? addWorkingDays(dispatch, 1, true) : addWorkingDays(dispatch, 2);
}

// Next order cutoff (working-day 6 PM UK). Any order placed before this moment
// gets the same dispatch date as an order placed now — which is what makes a
// "order within Xh Ym → ships {day}" countdown honest at every second.
export function nextDispatchCutoff(now = ukNow()) {
  const d = new Date(now);
  if (!isClosed(d) && d.getHours() < 18) {
    d.setHours(18, 0, 0, 0);
    return d;
  }
  do { d.setDate(d.getDate() + 1); } while (isClosed(d));
  d.setHours(18, 0, 0, 0);
  return d;
}
