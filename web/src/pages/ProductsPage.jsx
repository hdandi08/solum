import Nav from '../components/Nav.jsx';
import SolumFooter from '../components/SolumFooter.jsx';
import ProductCards from '../components/ProductCards.jsx';
import ProductGallery from '../components/ProductGallery.jsx';
import {PRODUCTS} from '../data/products.js';
import {DAILY_PRODUCT_NUMBERS,WEEKLY_PRODUCT_NUMBERS,KIT_PHOTOGRAPHY} from '../data/productPhotography.js';
const select=numbers=>numbers.map(num=>PRODUCTS.find(p=>p.num===num)).filter(p=>p&&!p.comingSoon);
export default function ProductsPage(){
 return <><Nav/><main className="product-library">
  <header className="product-library-hero">
   <div><p className="product-library-eyebrow">Nine products. One clear routine.</p><h1>Meet the products.<br/>Know every step.</h1><p className="product-library-intro">A closer look at the bottles, textures and tools that make up your daily shower and weekly reset.</p><p className="product-library-intro">Numbered to follow. Chosen to work together. Available in our complete kits.</p><div className="product-library-jumps"><a href="#daily-products">Daily essentials ↓</a><a href="#weekly-products">Weekly reset ↓</a></div></div>
   <ProductGallery images={KIT_PHOTOGRAPHY} label="SOLUM RITUAL Kit"/>
  </header>
  {[{id:'daily-products',title:'Your daily essentials',copy:'Cleanse, reach and hydrate in the shower you already take.',cadence:'10 minutes · Daily',numbers:DAILY_PRODUCT_NUMBERS},{id:'weekly-products',title:'Your weekly reset',copy:'Clay, exfoliation and a slower finish. Your at-home spa ritual.',cadence:'22 minutes · Weekly',numbers:WEEKLY_PRODUCT_NUMBERS}].map(group=><section className="product-library-group" id={group.id} key={group.id} aria-labelledby={`${group.id}-title`}><header className="product-library-group-header"><div><h2 id={`${group.id}-title`}>{group.title}</h2><p>{group.copy}</p></div><span className="product-library-cadence">{group.cadence}</span></header><ProductCards products={select(group.numbers)}/></section>)}
  <div className="product-library-close"><p>Choose GROUND for the daily shower and clay reset.<br/>RITUAL adds organic argan oil and a mixing bowl.</p><a className="product-library-shop" href="/buy">Choose your kit ↗</a></div>
 </main><SolumFooter/></>;
}
