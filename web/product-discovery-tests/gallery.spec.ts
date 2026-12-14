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
 await page.getByRole('button',{name:'Watch Daily Restore Body Lotion film',exact:true}).click();
 await expect(page.locator('.pp-hero video')).toHaveCount(1);await expect(page.locator('.pp-hero video')).not.toHaveAttribute('autoplay','');
 await expect(page.locator('.pp-hero source[type="video/mp4"]')).toHaveAttribute('src',/07_720/);
 await page.locator('.pp-nav-link.prev').click();await expect(page).toHaveURL(/06-argan-oil/);
 await expect(page.locator('.pp-hero video')).toHaveCount(0);await expect(page.locator('.pp-hero .product-gallery-main img')).toHaveAttribute('src','/products/06/still.webp');
});
test('home preview opens all nine products inside the guide', async ({ page }) => {
  await page.goto('/wizard?utm_source=product-preview');
  await expect(page.locator('#products .product-card')).toHaveCount(4);
  const explore = page.getByRole('link', { name: 'Explore all 9 products' });
  await expect(explore).toHaveAttribute('href', '/products');
  await explore.click();

  const products = page.locator('.guided-screen-products');
  await expect(products.getByRole('heading', { name: 'The products and tools' })).toBeFocused();
  await expect(products.locator('.product-card')).toHaveCount(9);
  await expect(page).toHaveURL('/wizard?utm_source=product-preview');
  await expect(products.getByRole('button', { name: 'Shop kits', exact: true })).toBeInViewport();

  await products.locator('.product-card').last().scrollIntoViewIfNeeded();
  const quickActions = page.getByRole('group', { name: 'Quick kit actions' });
  await quickActions.getByRole('button', { name: 'Shop kits', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Choose your shower kit.' })).toBeVisible();
  await page.getByRole('button', { name: '‹ Back', exact: true }).click();
  await expect(products.locator('.product-card')).toHaveCount(9);
  await page.getByRole('button', { name: '‹ Back', exact: true }).click();
  await expect(explore).toBeVisible();
});
test('homepage press logos fit on desktop and can be browsed on mobile', async ({ page }, testInfo) => {
  await page.goto('/wizard');
  const press = page.getByRole('complementary', { name: 'In the press' });
  await press.scrollIntoViewIfNeeded();
  await expect(press).toHaveCSS('background-color', 'rgb(240, 236, 226)');
  const kitPhoto = page.locator('.guided-hero-photo');
  expect((await press.boundingBox())!.y).toBeLessThan((await kitPhoto.boundingBox())!.y);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
  const logos = press.getByRole('list');
  const esquire = logos.getByRole('link', { name: 'Esquire' });
  const last = logos.getByRole('link', { name: 'Men’s Fashion Magazine' });
  await expect(logos.getByRole('link')).toHaveCount(4);
  await expect(logos.getByRole('link', { name: 'Carl Thompson' })).toHaveCount(0);
  await expect(esquire).toHaveAttribute('href', /^https:\/\/www\.esquire\.com\//);
  expect((await esquire.getByRole('img').boundingBox())!.width).toBeGreaterThanOrEqual(116);
  await expect(logos).toHaveCSS('animation-name', 'none');

  const next = press.getByRole('button', { name: 'Next press logos' });
  if (testInfo.project.name === 'desktop') {
    await expect(last).toBeInViewport({ ratio: 1 });
    await expect(next).toBeHidden();
  } else {
    await expect(esquire).toBeInViewport({ ratio: 1 });
    await expect(last).not.toBeInViewport({ ratio: 1 });
    await next.focus();
    await page.keyboard.press('Enter');
    await expect.poll(() => logos.evaluate((element) => element.scrollLeft)).toBeGreaterThan(0);
    const previous = press.getByRole('button', { name: 'Previous press logos' });
    await previous.click();
    await expect.poll(() => logos.evaluate((element) => element.scrollLeft)).toBe(0);
  }
});
test('guided product screen and kit details show actual tools and direct gallery links',async({page})=>{
 await page.goto('/wizard');
 await expect(page.locator('.guided-page')).toBeVisible();
 const menu=page.getByRole('button',{name:'Open menu',exact:true});if(await menu.isVisible())await menu.click();
 await page.getByRole('button',{name:'Products',exact:true}).filter({visible:true}).click();
 await expect(page.getByRole('heading',{name:'The products and tools',exact:true})).toBeVisible();
 await expect(page.locator('.guided-screen-products .product-card')).toHaveCount(9);
 await page.locator('.guided-screen-products .product-card[href="/product/04-scalp-massager"]').click();
 await expect(page.getByRole('heading',{name:'Scalp Massager',exact:true})).toBeVisible();
 await page.getByRole('button',{name:'Back',exact:true}).click();await expect(page.locator('.guided-screen-products .product-card')).toHaveCount(9);
 await page.getByRole('button',{name:'Shop kits',exact:true}).first().click();
 await page.getByRole('button',{name:'View RITUAL kit',exact:true}).click();
 await page.locator('summary').filter({hasText:'02 · Italy Towel Mitt'}).click();
 await expect(page.locator('.guided-product-detail').filter({hasText:'A textured mitt'}).getByRole('img')).toHaveAttribute('src','/products/02/detail.webp');
 await expect(page.getByRole('link',{name:/^Full product details/}).filter({visible:true})).toHaveAttribute('href','/product/02-italy-towel-mitt');
});
test('opening the product library preserves the guided document when the public tracking tag exists',async({page})=>{
 await page.goto('/wizard');await expect(page.locator('.guided-page')).toBeVisible();
 await page.evaluate(()=>{const script=document.createElement('script');script.id='solum-awin-mastertag';document.body.append(script);window.__galleryNavigationMarker='retained';});
 await page.getByRole('link',{name:'Explore all 9 products'}).click();
 await expect(page.getByRole('heading',{name:'The products and tools',exact:true})).toBeVisible();
 expect(await page.evaluate(()=>window.__galleryNavigationMarker)).toBe('retained');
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


test('returning home from the guide hides the Back button, including after refresh', async ({ page }) => {
  await page.goto('/wizard');
  const hero = page.locator('.guided-hero');
  const back = page.getByRole('button', { name: '‹ Back', exact: true });
  await expect(back).toHaveCount(0);

  await hero.getByRole('button', { name: 'Shop kits', exact: true }).click();
  await expect(back).toBeVisible();
  await page.getByRole('link', { name: /^SOLUM Your body\. Done right\.$/i }).click();
  await expect(hero).toBeVisible();
  await expect(back).toHaveCount(0);

  await page.reload();
  await expect(hero).toBeVisible();
  await expect(back).toHaveCount(0);

  await page.goBack();
  await expect(page.getByRole('heading', { name: 'Choose your shower kit.' })).toBeVisible();
  await expect(back).toBeVisible();
});

test('the homepage opens both kits directly and preserves the offer', async ({ page }) => {
  await page.goto('/wizard?utm_source=fb&utm_campaign=shop-test&offer=WELCOME10');
  const hero = page.locator('.guided-hero');
  const primary = hero.getByRole('button', { name: 'Shop kits', exact: true });
  await expect(primary).toBeInViewport({ ratio: 1 });
  await expect(hero.getByRole('heading', { name: 'A deeper clean that lasts. Confidence that shows.', exact: true })).toBeVisible();
  await expect(hero.locator('.guided-purchase-perks')).toContainText('Kits from £65');
  const kitPhoto = hero.getByRole('img', { name: 'Inside the SOLUM RITUAL box with all included products and tools' });
  await expect(kitPhoto).toBeVisible();
  await expect.poll(() => kitPhoto.evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth > 0)).toBe(true);
  const award = hero.getByRole('group', { name: 'Esquire Grooming Awards 2026 winner' });
  await expect(award).toBeInViewport();
  await expect(award.getByText('Best Grooming Kit', { exact: true })).toBeVisible();
  await expect(hero.locator('.guided-hero-photo .award-proof')).toHaveCount(0);
  const seal = hero.locator('.ritual-preview-frame .award-proof img');
  await expect(seal).toBeVisible();
  await expect.poll(() => seal.evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth > 0)).toBe(true);

  await primary.click();
  await expect(page.getByRole('heading', { name: 'Choose your shower kit.' })).toBeFocused();
  const kits = page.locator('.guided-kits');
  const buy = kits.getByRole('link', { name: 'Buy RITUAL', exact: true });
  await expect(buy).toBeInViewport({ ratio: 1 });
  await expect(kits.getByRole('img', { name: 'Inside the SOLUM RITUAL box with all included products and tools' })).toBeInViewport();
  await expect(kits.getByRole('link', { name: 'Buy GROUND', exact: true })).toBeVisible();
  const gallery = page.getByRole('region', { name: 'Creators try the SOLUM routine' });
  const story = page.getByRole('region', { name: 'Step out clean and confident.' });
  expect((await kits.boundingBox())!.y).toBeLessThan((await gallery.boundingBox())!.y);
  expect((await gallery.boundingBox())!.y).toBeLessThan((await story.boundingBox())!.y);
  await expect(story).toContainText('A guided, scalp-to-toe shower routine for men.');
  await expect(story.getByRole('img', { name: 'Man holding SOLUM Organic Argan Body Oil with its dropper' })).toBeVisible();
  const benefits = story.getByRole('region', { name: 'Your daily clean. Your weekly reset.' });
  await expect(benefits).toContainText('Daily · 10 minutes');
  await expect(benefits).toContainText('Weekly · 22 minutes');
  await expect(benefits).toContainText('Both kits include Moroccan Rhassoul clay');
  await expect(benefits).toContainText('cold-pressed argan oil');
  const destination = new URL((await buy.getAttribute('href'))!, page.url());
  expect(destination.pathname).toBe('/buy');
  expect(destination.searchParams.get('kit')).toBe('ritual');
  expect(destination.searchParams.get('utm_campaign')).toBe('shop-test');
  expect(destination.searchParams.get('offer')).toBe('WELCOME10');

  const menu = page.getByRole('button', { name: 'Open menu' });
  if (await menu.isVisible()) await menu.click();
  await page.locator('.nav-links, #nav-mobile-menu').getByRole('button', { name: 'Why SOLUM', exact: true }).click();
  const why = page.locator('.guided-screen-why');
  await expect(why.getByRole('heading', { level: 1, name: 'Step out clean and confident.' })).toBeFocused();
  await expect(why).toContainText('A guided, scalp-to-toe shower routine for men.');
  const contents = why.getByRole('region', { name: 'What’s in each kit' });
  await expect(contents).toContainText('plus cold-pressed organic argan oil');
  await contents.getByText('Explore every product and tool', { exact: true }).click();
  await contents.getByText('01 · Skin Protect Body Wash', { exact: true }).click();
  await expect(contents.getByRole('link', { name: 'Full product details ↗' })).toBeVisible();
  await why.getByRole('button', { name: 'Shop kits', exact: true }).click();
  await expect(kits.getByRole('heading', { name: 'Choose your shower kit.' })).toBeFocused();
  await expect(kits.getByRole('link', { name: 'Buy RITUAL', exact: true })).toHaveAttribute('href', /offer=WELCOME10/);
});

test('creator videos show previews while loading and request only selected clips', async ({ page }) => {
  const requested: string[] = [];
  page.on('request', request => {
    const path = new URL(request.url()).pathname;
    if (path.startsWith('/video/creators/') && path.endsWith('.mp4')) requested.push(path);
  });
  let releaseFirstClip!: () => void;
  const firstClipReady = new Promise<void>(resolve => { releaseFirstClip = resolve; });
  await page.route('**/video/creators/carl-thompson.mp4', async route => {
    await firstClipReady;
    await route.continue();
  });

  await page.goto('/wizard');
  await page.locator('.guided-hero').getByRole('button', { name: 'Shop kits', exact: true }).click();
  const gallery = page.getByRole('region', { name: 'Creators try the SOLUM routine' });
  const rail = gallery.getByRole('list', { name: 'Creator videos' });
  await expect(rail.getByRole('listitem')).toHaveCount(5);
  await expect(rail.getByText(/Angelos/)).toHaveCount(0);
  await expect(rail.locator('video[src]')).toHaveCount(0);
  const posters = rail.locator('img.guided-creators-poster');
  await expect(posters).toHaveCount(5);
  await expect.poll(() => posters.evaluateAll(images => images.every(image =>
    (image as HTMLImageElement).complete && (image as HTMLImageElement).naturalWidth > 0
  ))).toBe(true);
  await gallery.getByRole('button', { name: 'Next creator videos' }).click();
  await expect.poll(() => rail.evaluate(list => list.scrollLeft)).toBeGreaterThan(0);
  expect(requested).toEqual([]);

  const first = rail.getByLabel(/Carl Thompson/).first();
  try {
    await rail.getByRole('button', { name: /Play Carl Thompson/ }).click();
    await expect(first).toHaveAttribute('src', '/video/creators/carl-thompson.mp4');
    await expect(rail.getByRole('status')).toHaveText('Loading video…');
    await expect(posters.first()).toBeVisible();
  } finally {
    releaseFirstClip();
  }
  await expect.poll(() => first.evaluate(video => (video as HTMLVideoElement).currentTime)).toBeGreaterThan(0);
  await expect(posters.first()).toBeHidden();
  await rail.getByRole('button', { name: /Play Fabullier · After the routine/ }).click();
  const last = rail.getByLabel('Fabullier · After the routine', { exact: true });
  await expect(last).toHaveAttribute('src', '/video/creators/fabullier-after-shower.mp4');
  await expect.poll(() => last.evaluate(video => (video as HTMLVideoElement).currentTime)).toBeGreaterThan(0);
  await expect(rail.locator('video[src]')).toHaveCount(1);
  await expect(posters.first()).toBeVisible();
  await expect(posters.last()).toBeHidden();
  expect(new Set(requested)).toEqual(new Set([
    '/video/creators/carl-thompson.mp4',
    '/video/creators/fabullier-after-shower.mp4',
  ]));
});

test('Instagram visitors can use the checkout form and still open their browser', async ({ browser, baseURL }) => {
  const context = await browser.newContext({
    baseURL,
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Instagram 335.0',
  });
  try {
    await context.route('**/*', route => new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort());
    const checkout = await context.newPage();
    await checkout.goto('/buy?kit=ritual');
    const form = checkout.getByTestId('details-form');
    await expect(form).toBeVisible();
    await expect(form.getByTestId('email')).toBeEditable();
    const open = checkout.getByRole('button', { name: /Open in your browser/ });
    await expect(open).toBeVisible();
    expect(await open.evaluate(element => Boolean(document.querySelector('[data-testid="details-form"]')?.compareDocumentPosition(element) & Node.DOCUMENT_POSITION_FOLLOWING))).toBe(true);
    await open.click();
    await expect(checkout.getByRole('dialog')).toContainText('Open in Safari');
  } finally {
    await context.close();
  }
});

test('the homepage selects one responsive ritual preview only after the shopper presses play', async ({ page }) => {
  const filmRequests: string[] = [];
  await page.route('**/video/preview/*.mp4', (route) => {
    filmRequests.push(route.request().url());
    return route.abort();
  });
  const mobile = page.viewportSize()!.width <= 600;
  const format = mobile ? 'mobile' : 'desktop';

  await page.goto('/wizard?utm_source=film-test');
  const hero = page.locator('.guided-hero');
  await expect(hero.getByText('Cedarwood + Vetiver', { exact: true })).toBeVisible();
  await expect(hero.getByRole('link', { name: /Watch the routine/ })).toHaveCount(0);

  const preview = page.getByRole('region', { name: 'A preview of your ritual' });
  const play = preview.getByRole('button', { name: 'See the routine · 30 sec' });
  await expect(preview.getByRole('heading')).toBeInViewport();
  await expect(play).toBeInViewport();
  const poster = preview.locator('picture img');
  await expect.poll(() => poster.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0 && img.currentSrc)).toMatch(new RegExp(`ritual-preview-v4-${format}\\.webp$`));
  await expect(preview.locator('video')).toHaveAttribute('preload', 'none');
  await expect(preview.locator('video')).not.toHaveAttribute('src', /.+/);
  expect(filmRequests).toEqual([]);

  await play.click();
  await expect(preview.getByRole('button', { name: 'Try video again' })).toBeVisible();
  expect(filmRequests).toEqual([expect.stringMatching(new RegExp(`solum-routine-v4-${format}\\.mp4$`))]);
  await preview.getByText('Read the product benefits', { exact: true }).click();
  await expect(preview.getByText('Cold-pressed organic argan. Soft, comfortable skin after rinsing.')).toBeVisible();
});
