import { tracked24Enabled } from '../lib/deliveryService.js';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import './ChristmasDeliveryNotice.css';

const seasonStart = Date.parse('2026-12-01T00:00:00Z');
const orderCutoff = Date.parse('2026-12-17T18:00:00Z');
const christmasDay = Date.parse('2026-12-25T00:00:00Z');

export default function ChristmasDeliveryNotice({ showAfterCutoff = false, giftHref }) {
  const [now, setNow] = useState(() => typeof window === 'undefined' ? null : Date.now());

  useEffect(() => {
    if (now === null || now < seasonStart || now >= christmasDay) return;
    const nextChange = now < orderCutoff ? orderCutoff : christmasDay;
    const timeout = setTimeout(() => setNow(Date.now()), Math.max(0, nextChange - Date.now()));
    return () => clearTimeout(timeout);
  }, [now]);

  if (!tracked24Enabled || now === null || now < seasonStart || now >= christmasDay) return null;

  if (now >= orderCutoff) {
    return showAfterCutoff && (
      <span className="christmas-delivery-notice">
        The recommended Christmas order cutoff has passed.
      </span>
    );
  }

  return (
    <span className="christmas-delivery-notice">
      <strong>Christmas delivery</strong>
      <span>Order by <time dateTime="2026-12-17T18:00:00Z">6pm Thu 17 Dec</time> for estimated arrival before Christmas.</span>
      {giftHref && <Link to={giftHref}>Shop gifts</Link>}
    </span>
  );
}
