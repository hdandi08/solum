import { Link } from 'react-router-dom';
import { productPhotography } from '../data/productPhotography.js';
import { capture } from '../lib/analytics.js';
import { AddProductToBasket } from './ProductBasketPreview.jsx';
import './ProductDiscovery.css';

export default function ProductCards({ products }) {
  return (
    <div className="product-discovery-grid">
      {products.map(product => {
        const { images: [lead], summary } = productPhotography(product);
        return (
          <article className="product-grid-item" key={product.num}>
            <Link className="product-card" to={`/product/${product.slug}`} onClick={() => capture('product_card_clicked', { slug: product.slug })}>
              <div className={`prod-img-wrap product-photo-${product.num}`}>
                <img className="prod-img-base" src={lead.src} alt={lead.alt} width="1200" height="1500" loading="lazy" decoding="async" />
                <span className="prod-badge-num">{product.num}</span>
                <span className="prod-view-label">View product <span aria-hidden="true">↗</span></span>
              </div>
              <div className="prod-info">
                <h3 className="prod-name">{product.name}</h3>
                {product.signatureScent && <p className="prod-scent">{product.signatureScent} · {product.size}</p>}
                <p className="prod-description">{summary}</p>
              </div>
            </Link>
            <AddProductToBasket id={product.num} productName={product.name} />
          </article>
        );
      })}
    </div>
  );
}
