import {test,expect} from '@playwright/test';
test.beforeEach(async({page})=>{
 await page.route('**/*',route=>new URL(route.request().url()).hostname==='127.0.0.1'?route.continue():route.abort());
});
test('library shows all nine original product photos and direct detail links',async({page})=>{
 await page.goto('/products');await expect(page.getByRole('heading',{name:'Meet the products. Know every step.'})).toBeVisible();
 await expect(page.locator('.product-card')).toHaveCount(9);
 await expect(page.locator('.product-card[href="/product/02-italy-towel-mitt"] img')).toHaveAttribute('src','/products/02/detail.webp');
 await expect(page.locator('.product-card[href="/product/08-cleansing-cloth"] img')).toHaveAttribute('src','/products/08/detail.webp');
 for(const image of await page.locator('.product-card img').all()){await image.scrollIntoViewIfNeeded();await expect.poll(()=>image.evaluate((img:HTMLImageElement)=>img.complete&&img.naturalWidth>0)).toBe(true);}
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await page.evaluate(()=>scrollTo(0,0));await expect(page.getByRole('heading',{name:'Meet the products. Know every step.'})).toBeVisible();await expect.poll(()=>page.locator('.product-library-hero .product-gallery-main img').evaluate((img:HTMLImageElement)=>img.complete&&img.naturalWidth>0)).toBe(true);await page.screenshot({path:`/tmp/solum-products-${page.viewportSize()!.width}.png`,fullPage:true});
});
test('actual mitt leads, photo switching and native zoom are keyboard accessible',async({page})=>{
 await page.goto('/product/02-italy-towel-mitt');const hero=page.locator('.pp-hero');
 await expect(hero.locator('.product-gallery-main img')).toHaveAttribute('src','/products/02/detail.webp');
 await hero.getByRole('button',{name:'View photo: Packaging',exact:true}).click();
 await expect(hero.locator('.product-gallery-main img')).toHaveAttribute('src','/products/02/still.webp');
 const enlarge=hero.getByRole('link',{name:'Enlarge Italy Towel Mitt photo: Packaging'});await enlarge.focus();await page.keyboard.press('Enter');
 const dialog=page.getByRole('dialog',{name:'Italy Towel Mitt enlarged photograph'});await expect(dialog).toBeVisible();
 await expect(dialog.getByRole('button',{name:'Close enlarged photograph'})).toBeFocused();
 await page.keyboard.press('ArrowRight');await expect(dialog.locator('img')).toHaveAttribute('src','/products/02/detail.webp');
 await page.keyboard.press('Escape');await expect(dialog).not.toBeVisible();await expect(hero.locator('.product-gallery-enlarge')).toBeFocused();
 expect(await page.evaluate(()=>getComputedStyle(document.body).overflow)).not.toBe('hidden');
 await expect.poll(()=>hero.locator('.product-gallery-main img').evaluate((img:HTMLImageElement)=>img.complete&&img.naturalWidth>0)).toBe(true);
 await page.screenshot({path:`/tmp/solum-product-detail-${page.viewportSize()!.width}.png`,fullPage:false});
});
test('films are optional and changing products resets the photo gallery',async({page})=>{
 await page.goto('/product/07-body-lotion');await expect(page.locator('.pp-hero video')).toHaveCount(0);
 await page.getByRole('button',{name:'Watch Body Lotion film',exact:true}).click();
 await expect(page.locator('.pp-hero video')).toHaveCount(1);await expect(page.locator('.pp-hero video')).not.toHaveAttribute('autoplay','');
 await expect(page.locator('.pp-hero source[type="video/mp4"]')).toHaveAttribute('src',/07_720/);
 await page.locator('.pp-nav-link.prev').click();await expect(page).toHaveURL(/06-argan-oil/);
 await expect(page.locator('.pp-hero video')).toHaveCount(0);await expect(page.locator('.pp-hero .product-gallery-main img')).toHaveAttribute('src','/products/06/still.webp');
});
test('home preview stays compact and links to the complete library',async({page})=>{
 await page.goto('/');await expect(page.locator('#products .product-card')).toHaveCount(4);
 await page.getByRole('link',{name:'Explore all 9 products'}).click();await expect(page).toHaveURL(/\/products\/?$/);
 await expect(page.locator('.product-card')).toHaveCount(9);
});
test('product names, original images and links remain available without JavaScript',async({browser})=>{
 const context=await browser.newContext({javaScriptEnabled:false});const page=await context.newPage();
 try{
  await page.goto('http://127.0.0.1:4198/products/');await expect(page.locator('.product-card')).toHaveCount(9);
  await page.locator('.product-card[href="/product/02-italy-towel-mitt"]').click();await expect(page.getByRole('heading',{name:'Italy Towel Mitt',exact:true})).toBeVisible();
  await expect(page.locator('.product-gallery-thumbnails img')).toHaveCount(3);
  await expect(page.locator('.product-gallery-main img')).toHaveAttribute('src','/products/02/detail.webp');
 }finally{await context.close();}
});
