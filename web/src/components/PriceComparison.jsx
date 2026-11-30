import './PriceComparison.css';

export default function PriceComparison({ price, originalPrice }) {
  if (!originalPrice) return price;
  return (
    <span className="price-comparison">
      <s><span className="price-comparison-label">Was </span>{originalPrice}</s>
      {' '}
      <span><span className="price-comparison-label">Now </span>{price}</span>
    </span>
  );
}
