import KitSavings from '../components/KitSavings.jsx';
import Nav from '../components/Nav.jsx';
import SolumFooter from '../components/SolumFooter.jsx';
import ProductCards from '../components/ProductCards.jsx';
import ProductGallery from '../components/ProductGallery.jsx';
import { AddProductToBasket, ProductBundleCard, useProductBasketPreview } from '../components/ProductBasketPreview.jsx';
import PriceComparison from '../components/PriceComparison.jsx';
import { useMetaPromo } from '../components/metaPromo/metaPromoContext.js';
import { KITS } from '../data/kits.js';
import { formatProductNames, PRODUCTS, SHOWER_SIGNATURE_SCENT } from '../data/products.js';
import {DAILY_PRODUCT_NUMBERS,WEEKLY_PRODUCT_NUMBERS,KIT_PHOTOGRAPHY} from '../data/productPhotography.js';
import useStorefrontScroll from '../hooks/useStorefrontScroll.js';
import { kitDisplayPrice } from '../lib/kitOrder.js';
import { PRODUCT_BUNDLES, PRODUCT_OFFERS } from '../lib/productBasket.js';

const select=numbers=>numbers.map(num=>PRODUCTS.find(p=>p.num===num)).filter(p=>p&&!p.comingSoon);
const availableKits = KITS.filter(kit => PRODUCT_OFFERS[kit.id]?.isKit);

export default function ProductsPage(){
 const basketPreview = useProductBasketPreview();
 const { promo } = useMetaPromo();
 useStorefrontScroll();
 return <><Nav/><main className="product-library">
  <header className="product-library-hero">
   <div>
    <p className="product-library-eyebrow">Nine products. One clear routine.</p>
    <h1>Meet the products.<br/>Know every step.</h1>
    <p className="product-library-intro">A closer look at the bottles, textures and tools that make up your daily shower and weekly reset.</p>
    {!basketPreview && <p className="product-library-intro">Numbered to follow. Chosen to work together. Available in our complete kits.</p>}
    <div className="product-library-jumps">
     {basketPreview && <a href="#product-bundles">Bundles and kits ↓</a>}
     <a href="#daily-products">Daily essentials ↓</a>
     <a href="#weekly-products">Weekly reset ↓</a>
    </div>
   </div>
   <ProductGallery images={KIT_PHOTOGRAPHY} label="SOLUM RITUAL Kit"/>
  </header>
  {basketPreview && (
   <section className="product-library-bundles" id="product-bundles" aria-labelledby="product-bundles-title">
    <h2 id="product-bundles-title">Bundles and kits</h2>
    <div className="product-library-bundle-grid">
     {availableKits.map(kit => (
      <article className="product-library-kit" key={kit.id}>
       <img src={kit.image.replace('.webp', '@600.webp')} width="80" height="100" alt={`Inside the SOLUM ${kit.name} presentation box`} loading="lazy" />
       <div>
        {kit.popular && <p className="product-bundle-label">Recommended</p>}
        <h3>{kit.name} · <PriceComparison {...kitDisplayPrice(kit, promo)} /></h3>
        <p>{kit.id === 'ground' ? 'The daily shower and weekly clay reset.' : 'The GROUND routine plus organic argan oil and a clay mixing bowl.'}</p>
        <p>{SHOWER_SIGNATURE_SCENT} in {formatProductNames(['01', '07'])}.</p>
        <p>Presentation box · Free UK delivery</p>
        <KitSavings kit={kit} />
        <AddProductToBasket id={kit.id} showPrice={false} />
       </div>
      </article>
     ))}
     {Object.keys(PRODUCT_BUNDLES).map(id => <ProductBundleCard key={id} id={id} heading="h3" />)}
    </div>
   </section>
  )}
  {[{id:'daily-products',title:'Your daily essentials',copy:'Cleanse, reach and hydrate in the shower you already take.',cadence:'10 minutes · Daily',numbers:DAILY_PRODUCT_NUMBERS},{id:'weekly-products',title:'Your weekly reset',copy:'Clay, exfoliation and a slower finish. Your at-home spa ritual.',cadence:'22 minutes · Weekly',numbers:WEEKLY_PRODUCT_NUMBERS}].map(group=><section className="product-library-group" id={group.id} key={group.id} aria-labelledby={`${group.id}-title`}><header className="product-library-group-header"><div><h2 id={`${group.id}-title`}>{group.title}</h2><p>{group.copy}</p></div><span className="product-library-cadence">{group.cadence}</span></header><ProductCards products={select(group.numbers)}/></section>)}
  <div className="product-library-close"><p>Choose GROUND for the daily shower and clay reset.<br/>RITUAL adds organic argan oil and a mixing bowl.</p><a className="product-library-shop" href={basketPreview ? '#product-bundles' : '/buy'}>{basketPreview ? 'Shop bundles and kits ↑' : 'Choose your kit ↗'}</a></div>
 </main><SolumFooter/></>;
}
