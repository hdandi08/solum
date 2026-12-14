import { useEffect, useRef, useState } from 'react';
import { PRODUCT_BY_NUMBER } from '../data/products.js';
import { productLeadPhoto } from '../data/productPhotography.js';
import { capture } from '../lib/analytics.js';
import { basketRecommendation } from '../lib/basketRecommendation.js';
import { PRODUCT_OFFERS } from '../lib/productBasket.js';
import { useMetaPromo } from './metaPromo/metaPromoContext.js';
import { formatBasketMoney as money, useProductBasketPreview } from './ProductBasketPreview.jsx';
import './BasketRecommendation.css';

const list = new Intl.ListFormat('en-GB', { style: 'long', type: 'conjunction' });
const itemName = id => PRODUCT_OFFERS[id].name ?? PRODUCT_BY_NUMBER[id].name;

function SuggestionCard({ recommendation, onApply }) {
  const { id, removeIds, extraIds, reason, totalPence, differencePence, unlocksFreeDelivery } = recommendation;
  const offer = PRODUCT_OFFERS[id];
  const name = itemName(id);
  const type = offer.isKit ? 'kit_upgrade' : removeIds.length ? 'bundle_swap' : 'add_on';
  const image = offer.image?.replace('.webp', '@600.webp') ?? (reason ? productLeadPhoto(PRODUCT_BY_NUMBER[id]).src : null);
  const action = offer.isKit ? `Upgrade to ${name}` : removeIds.length ? 'Switch to bundle' : 'Add to basket';
  const priceChange = differencePence < 0 ? `Save ${money(-differencePence)}` : differencePence > 0
    ? `${money(differencePence)} more`
    : 'Same total';
  const replacedNames = list.format(removeIds.map(itemName));
  const swapDetails = offer.isKit
    ? `Replaces ${replacedNames}.`
    : `Combines your ${replacedNames} into one bundle.`;
  const addsBox = offer.isKit && !removeIds.some(source => PRODUCT_OFFERS[source].isKit);
  const included = [...extraIds.map(itemName), ...(addsBox ? ['the SOLUM presentation box'] : [])];
  const contents = list.format(included);
  const section = useRef(null);
  const reported = useRef(false);

  useEffect(() => {
    function reportView() {
      if (reported.current) return;
      reported.current = true;
      capture('basket_recommendation_viewed', { item_id: id, recommendation_type: type });
    }

    if (!section.current) return;
    if (typeof IntersectionObserver === 'undefined') {
      reportView();
      return;
    }
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        reportView();
        observer.disconnect();
      }
    }, { threshold: 0.5 });
    observer.observe(section.current);
    return () => observer.disconnect();
  }, [id, type]);

  return (
    <section className="basket-recommendation" aria-labelledby="basket-recommendation-heading" ref={section}>
      <h2 id="basket-recommendation-heading">Complete your routine</h2>
      <div className="basket-recommendation-details">
        {image && <img src={image} alt="" width="56" height="70" loading="lazy" decoding="async" />}
        <div>
          <h3>{name}</h3>
          {reason ? <p>{reason}</p> : <p>{swapDetails}{contents && ` Adds ${contents}.`}</p>}
          {unlocksFreeDelivery && <p>Free UK delivery with this change.</p>}
        </div>
      </div>
      <div className="basket-recommendation-actions">
        <div><strong>{priceChange}</strong><span>New basket total {money(totalPence)}</span></div>
        <button className="product-basket-continue" type="button"
          aria-label={offer.isKit ? undefined : `${action}, ${name}`}
          onClick={() => onApply(recommendation, type, name)}>
          {action}
        </button>
      </div>
    </section>
  );
}

export default function BasketRecommendation() {
  const { basket, applyBasketRecommendation } = useProductBasketPreview();
  const { promo } = useMetaPromo();
  const [appliedName, setAppliedName] = useState('');
  const status = useRef(null);
  const recommendation = !appliedName && basketRecommendation(basket, promo);

  useEffect(() => {
    if (appliedName) status.current?.focus();
  }, [appliedName]);

  function apply(suggestion, type, name) {
    if (!applyBasketRecommendation(basket, suggestion.nextBasket)) return;
    setAppliedName(name);
    capture('basket_recommendation_accepted', {
      item_id: suggestion.id,
      recommendation_type: type,
      total_change_pence: suggestion.differencePence,
      currency: 'GBP',
    });
  }

  if (appliedName) return <p className="basket-recommendation-status" ref={status} role="status" tabIndex={-1}>{appliedName} added to your basket.</p>;
  if (!recommendation) return null;
  return <SuggestionCard key={recommendation.id} recommendation={recommendation} onApply={apply} />;
}
