import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {StaticRouter} from 'react-router-dom';
import {describe,it,expect,vi} from 'vitest';
import ProductLineup from './ProductLineup.jsx';
import ProductsPage from '../pages/ProductsPage.jsx';
import ProductGallery from './ProductGallery.jsx';
import {ProductBasketProvider} from './ProductBasketPreview.jsx';
import {PRODUCTS} from '../data/products.js';
const render=element=>{
 vi.stubGlobal('React',React);
 try{return renderToStaticMarkup(<StaticRouter location="/products">{element}</StaticRouter>);}finally{vi.unstubAllGlobals();}
};
describe('visible product discovery',()=>{
 it('offers four image-led previews with a real link to all nine products',()=>{
  const html=render(<ProductLineup/>);
  expect(html.match(/class="product-card"/g)).toHaveLength(4);
  expect(html).toContain('href="/products"');expect(html).toContain('Shop all 9 products');
  expect(html).toContain('/products/03/use-2.webp');expect(html).toContain('/products/05/detail.webp');
 });
 it('renders every current product and original image without clicks or browser JavaScript',()=>{
  const html=render(<ProductBasketProvider><ProductsPage/></ProductBasketProvider>);
  for(const p of PRODUCTS.filter(p=>!p.comingSoon))expect(html).toContain(`href="/product/${p.slug}"`);
  expect(html).toContain('Your daily essentials');expect(html).toContain('Your weekly reset');
  expect(html).toContain('Antibacterial silver-ion finish');
  expect(html).toContain('Antibacterial fabric made from 70% bamboo and 30% cotton');
  const dailyIndex = html.indexOf('id="daily-products"');
  const weeklyIndex = html.indexOf('id="weekly-products"');
  const bundlesIndex = html.indexOf('id="product-bundles"');
  expect(dailyIndex).toBeGreaterThan(-1);
  expect(dailyIndex).toBeLessThan(weeklyIndex);
  expect(weeklyIndex).toBeLessThan(bundlesIndex);
  expect(html).toContain('/products/02/detail.webp');expect(html).toContain('/products/08/detail.webp');
  expect(html).not.toContain('/product/09-turkish-kese-mitt');
 });
 it('includes every gallery image URL in initial HTML with labelled thumbnail controls',()=>{
  const html=render(<ProductGallery product={PRODUCTS.find(p=>p.num==='02')}/>);
  expect(html).toContain('/products/02/detail.webp');expect(html).toContain('/products/02/still.webp');
  expect(html).toContain('View photo: The mitt');expect(html).toContain('View photo: Packaging');
  expect(html).toContain('Enlarge');expect(html).not.toContain('data:image');
 });
});
