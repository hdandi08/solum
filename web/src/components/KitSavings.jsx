import { kitWorth } from '../data/kits.js';
import { formatBasketMoney } from './ProductBasketPreview.jsx';

export default function KitSavings({ kit }) {
  const individualPrice = kitWorth(kit);
  const savings = individualPrice - kit.firstBoxPrice;
  if (savings <= 0) return null;

  return <p className="kit-savings">
    <strong>Save {formatBasketMoney(savings * 100)}</strong> versus {formatBasketMoney(individualPrice * 100)} bought individually.
  </p>;
}
