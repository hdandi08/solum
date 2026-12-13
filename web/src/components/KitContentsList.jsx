import { PRODUCT_BY_NUMBER } from '../data/products.js';
import './KitContentsList.css';

export default function KitContentsList({ kit }) {
  return (
    <details className="kit-contents-list" onClick={event => event.stopPropagation()}>
      <summary>See all {kit.productNums.length} products</summary>
      <ul>
        {kit.productNums.map(num => (
          <li key={num}><span>{num}</span> {PRODUCT_BY_NUMBER[num].name}</li>
        ))}
      </ul>
    </details>
  );
}
