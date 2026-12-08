import {describe,it,expect} from 'vitest';
import {existsSync} from 'node:fs';
import {PRODUCTS} from './products.js';
import {productPhotography} from './productPhotography.js';

describe('curated original product photography',()=>{
 it('leads with visible tools and an open clay jar instead of their packets',()=>{
  const lead=num=>productPhotography(PRODUCTS.find(p=>p.num===num)).images[0].src;
  expect(lead('02')).toBe('/products/02/detail.webp');
  expect(lead('03')).toBe('/products/03/use-2.webp');
  expect(lead('04')).toBe('/products/04/detail.webp');
  expect(lead('05')).toBe('/products/05/detail.webp');
  expect(lead('08')).toBe('/products/08/detail.webp');
 });
 it('supplies useful copy and real, labelled photographs for every current product',()=>{
  for(const product of PRODUCTS.filter(p=>!p.comingSoon)){
   const photos=productPhotography(product);
   expect(photos.summary).toBeTruthy();expect(photos.usage).toBeTruthy();
   expect(photos.images.length).toBeGreaterThanOrEqual(2);
   expect(new Set(photos.images.map(image=>image.src)).size).toBe(photos.images.length);
   for(const photo of photos.images){expect(photo.alt).toBeTruthy();expect(photo.label).toBeTruthy();expect(existsSync(new URL(`../../public${photo.src}`,import.meta.url))).toBe(true);}
  }
  expect(productPhotography(PRODUCTS.find(p=>p.num==='02')).images.map(image=>image.src)).not.toContain('/products/02/use-2.webp');
 });
});
