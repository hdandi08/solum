import {PRODUCTS} from '../data/products.js';
import {PRODUCT_PREVIEW_NUMBERS} from '../data/productPhotography.js';
import ProductCards from './ProductCards.jsx';
import {Link,useLocation} from 'react-router-dom';
import {guidedDestination} from '../lib/guidedLanding.js';
const CSS=`
.products-section{background:var(--black);padding:68px 0;border-top:1px solid var(--line);}
.products-header{max-width:1304px;margin:0 auto 28px;padding:0 48px;display:flex;align-items:flex-end;justify-content:space-between;gap:24px}
.p-sec-tag{font-size:12px;letter-spacing:3px;text-transform:uppercase;color:var(--blit);font-weight:600;margin:0 0 12px}
.p-sec-title{font-family:'Bebas Neue',sans-serif;font-size:clamp(38px,4.2vw,54px);letter-spacing:.04em;color:var(--bone);line-height:.95;margin:0}
.p-sec-sub{font-size:17px;color:var(--mist);font-weight:300;line-height:1.5;max-width:30ch;margin:0}
@media(max-width:760px){.products-header{padding:0 24px;flex-direction:column;align-items:flex-start;gap:16px}.products-section{padding:44px 0}.p-sec-sub{max-width:none}}
`;
export default function ProductLineup({ onExplore } = {}){
 const { search }=useLocation();
 const products=PRODUCT_PREVIEW_NUMBERS.map(num=>PRODUCTS.find(product=>product.num===num));
 return <><style>{CSS}</style><section className="products-section" id="products" aria-labelledby="product-preview-title">
  <header className="products-header"><div><p className="p-sec-tag">The products behind the ritual</p><h2 className="p-sec-title" id="product-preview-title">A closer look.</h2></div><p className="p-sec-sub">See the bottles, textures and tools. Know what each one brings to your routine.</p></header>
  <ProductCards products={products}/>
  <div className="product-preview-footer"><p>Daily essentials. A weekly reset. A clear guide for both.</p><Link className="product-library-link" to={onExplore ? '/products' : guidedDestination('/products',search)} reloadDocument={!onExplore} onClick={onExplore}>{onExplore ? 'Explore all 9 products' : 'Shop all 9 products'} <span aria-hidden="true">{onExplore ? '→' : '↗'}</span></Link></div>
 </section></>;
}
