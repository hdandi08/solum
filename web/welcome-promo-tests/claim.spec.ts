import { expect, test, type Page } from '@playwright/test';
import { setup } from '../multi-kit-tests/support';

const code = 'WELCOME-ABCDEF1234567890';
const email = 'buyer@example.test';
const checkout = '/buy?kit=ritual';
const ends_at = '9999-12-31T00:00:00Z';
const sharedQuotes = [
  { code: 'WELCOME10', discount_percent: 10, groundPrice: '£58.50', ritualPrice: '£76.50' },
  { code: 'WELCOME15', discount_percent: 15, groundPrice: '£55.25', ritualPrice: '£72.25' },
  { code: 'WELCOME20', discount_percent: 20, groundPrice: '£52.00', ritualPrice: '£68.00' },
];

async function mockWelcome(page: Page, { delivery = 'sent', failFirstVisit = false, requiresRecovery = false, returningBuyer = false, blocked = false, captureDelay = 0, unavailableOffer = null } = {}) {
  const payments = await setup(page);
  const claims: Record<string, unknown>[] = [];
  let claimed = false;
  await page.route('**/awin/resolve', route => route.fulfill({ json: { token: null } }));
  await page.route('**/src/lib/analytics.js', async route => {
    const response = await route.fetch();
    const body = (await response.text()).replace(
      'function capture(event, props = {}) {',
      'function capture(event, props = {}) { (window.testWelcomeEvents ??= []).push([event, props]);',
    );
    await route.fulfill({ response, body });
  });
  await page.route('**/functions/v1/meta-promo', async route => {
    const body = route.request().postDataJSON();
    const promo = { code, email, discount_percent: 10, email_delivery: delivery };
    const visit = { eligible: true, visitor_token: claimed ? 'claim-browser' : 'new-browser', ends_at };
    if (body.action === 'capture') {
      claims.push(body);
      if(body.code!=='WELCOME10')return route.fulfill({status:400,json:{error:'Invalid capture code'}});
      if(captureDelay) await new Promise(resolve=>setTimeout(resolve,captureDelay));
      return route.fulfill({ status: returningBuyer?503:200, json: returningBuyer?{error:'Email save failed'}:{saved:true} });
    }
    if (body.action === 'quote') {
      const offer = sharedQuotes.find(quote => quote.code === body.offer && quote.code !== unavailableOffer);
      return route.fulfill({ json: { shared_offer: offer ? { code: offer.code, discount_percent: offer.discount_percent, ends_at } : null } });
    }
    if (body.action === 'visit') {
      if (failFirstVisit) {
        failFirstVisit = false;
        return route.fulfill({ status: 503, json: { error: 'Please try again.' } });
      }
      const offer = sharedQuotes.find(quote => quote.code === body.offer && quote.code !== unavailableOffer);
      return route.fulfill({ json: {
        ...visit, eligible: !blocked, blocked,
        ...(claimed && { claimed: promo }),
        ...(!blocked && offer && { shared_offer: { code: offer.code, discount_percent: offer.discount_percent, ends_at } }),
      } });
    }
    claims.push(body);
    if (returningBuyer) return route.fulfill({ status: 409, json: { error: 'This offer is for first orders.' } });
    if (body.email !== email || (body.code && body.code.toUpperCase() !== code)) {
      return route.fulfill({ status: 409, json: { error: 'Check your code and email address.' } });
    }
    if (requiresRecovery && !body.code) {
      return route.fulfill({ json: { recovery_required: true, email_delivery: delivery } });
    }
    claimed = true;
    return route.fulfill({ json: {
      ...visit, ...promo, visitor_token: 'claim-browser',
      ...(!body.code && { lead_event_id: 'welcome-claim-1' }),
    } });
  });
  return { claims, payments };
}

const welcomeHeading = (page: Page) => page.getByRole('heading', { name: 'Enjoy 10% off your order' });
async function applyWelcome(page: Page, address = email) {
  await page.getByLabel('Email address').fill(address);
  await page.getByRole('button', { name: 'Apply 10% and continue' }).click();
}

for (const returningBuyer of [false, true]) {
  test(`email capture ${returningBuyer ? 'failure for existing customer' : 'success'} never blocks discounted checkout`, async ({ page }) => {
    const { claims } = await mockWelcome(page, { returningBuyer });
    await page.goto('/wizard');
    await page.getByRole('button', { name: 'Shop kits', exact: true }).click();
    await page.getByRole('link', { name: 'Buy RITUAL', exact: true }).click();
    await expect(welcomeHeading(page)).toBeVisible();
    await applyWelcome(page);
    await expect(page).toHaveURL(/\/buy\?kit=ritual$/);
    await expect(page.getByTestId('meta-promo-applied')).toContainText('Order total £76.50');
    await expect(page.getByTestId('meta-promo-applied')).toContainText('WELCOME10');
    await expect(page.getByTestId('email')).toHaveValue(email);
    await expect.poll(()=>claims.length).toBe(1);
    expect(claims[0]).toMatchObject({ action: 'capture', email, marketing_consent: false, code:'WELCOME10' });
    await expect(page.getByRole('alert')).toHaveCount(0);
  });
}

test('a slow email save does not delay the code or checkout', async ({ page }) => {
  await mockWelcome(page,{ captureDelay: 4000 });
  await page.goto('/welcome?kit=ground');
  await expect(welcomeHeading(page)).toBeVisible();
  await applyWelcome(page);
  await expect(page.getByTestId('meta-promo-applied')).toContainText('Order total £58.50',{timeout:2000});
  await expect(page.getByTestId('email')).toHaveValue(email);
});

test('another email in the same browser can still claim after removing the offer', async ({ page }) => {
  const {claims}=await mockWelcome(page,{returningBuyer:true});
  await page.goto('/welcome?kit=ritual');
  await applyWelcome(page);
  await page.getByRole('button',{name:'Remove offer'}).click();
  await page.goto('/welcome?kit=ground');
  await expect(welcomeHeading(page)).toBeVisible();
  await applyWelcome(page,'another@example.test');
  await expect(page.getByTestId('meta-promo-applied')).toContainText('£58.50');
  await expect(page.getByTestId('email')).toHaveValue('another@example.test');
  await expect.poll(()=>claims.length).toBe(2);
});

test('affiliate visitors cannot get a discount by submitting an email',async({page})=>{
  const {claims}=await mockWelcome(page,{blocked:true});
  await page.goto('/welcome?kit=ritual&aff_id=partner');
  await expect(page).toHaveURL(/\/buy\?/);
  await expect(page.getByTestId('meta-promo-applied')).toHaveCount(0);
  expect(claims).toHaveLength(0);
});

test('scrolling keeps the next kit action reachable without leaving the guide', async ({ page }) => {
  const viewport = page.viewportSize()!;
  await page.setViewportSize({ ...viewport, height: 540 });
  const { claims } = await mockWelcome(page);
  const actions = page.getByRole('group', { name: 'Quick kit actions' });
  await page.goto('/wizard?offer=WELCOME20');
  await expect(page.locator('.guided-purchase-perks')).toContainText('£52.00');
  await expect(page.locator('.guided-hero').getByRole('button', { name: 'Shop kits' })).toBeInViewport({ ratio: 1 });
  await expect(actions).toHaveCount(0);
  const scrollToFooter = () => page.evaluate(() => window.scrollTo({ top: document.body.scrollHeight, behavior: 'instant' }));
  await scrollToFooter();
  await expect(actions.getByRole('button', { name: 'Shop kits' })).toBeInViewport();
  await actions.getByRole('button', { name: 'Shop kits' }).click();
  await expect(page.getByRole('heading', { name: 'Choose your shower kit.' })).toBeVisible();
  await expect(actions).toHaveCount(0);
  await scrollToFooter();
  await expect(actions.getByRole('link', { name: 'Buy GROUND' })).toBeInViewport();
  await actions.getByRole('link', { name: 'Buy GROUND' }).click();
  await expect(page.getByTestId('meta-promo-applied')).toContainText('Order total £52.00');
  expect(claims).toHaveLength(0);
});

test('kit selection uses compact press logos and the awards menu opens the complete coverage inside the guide', async ({ page }) => {
  await mockWelcome(page);
  await page.goto('/wizard');
  const fullPress = page.getByRole('complementary', { name: 'In the press' });
  const logos = page.getByRole('group', { name: 'Press coverage' });
  await expect(fullPress).toHaveCount(1);
  await expect(logos).toHaveCount(0);
  await page.getByRole('button', { name: 'Shop kits' }).click();
  await expect(fullPress).toHaveCount(0);
  await expect(logos.getByRole('img', { name: 'Esquire' })).toBeVisible();
  await expect(logos.getByRole('img', { name: 'T3' })).toBeVisible();
  await expect(logos.getByRole('img')).toHaveCount(2);

  const menu = page.getByRole('button', { name: 'Open menu' });
  if (await menu.isVisible()) await menu.click();
  await page.getByRole('button', { name: 'Awards & Press', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'SOLUM RITUAL wins Best Grooming Kit.' })).toBeFocused();
  await expect(page.getByRole('link', { name: /Read the official Esquire award announcement/ })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Best Grooming Kit', exact: true })).toBeVisible();
  await expect(page).toHaveURL(/\/wizard$/);
});

test('both storefronts share the same awards, contact and ritual content and the storefront returns to the kits', async ({ page }) => {
  await mockWelcome(page);
  const viewport = page.viewportSize()!;
  if (viewport.width < 500) await page.setViewportSize({ ...viewport, width: 320 });
  await page.goto('/wizard');
  await page.getByRole('button', { name: 'Shop kits' }).click();
  const kits = page.getByRole('heading', { name: 'Choose your shower kit.' });
  await expect(kits).toBeFocused();
  const menu = page.getByRole('button', { name: 'Open menu' });
  const nav = page.locator('.nav-links, #nav-mobile-menu');
  for (const { label, heading, proof, path } of [
    { label: 'Awards & Press', heading: 'SOLUM RITUAL wins Best Grooming Kit.', proof: 'Grooming Awards 2026', path: '/awards' },
    { label: 'Contact', heading: 'Contact SOLUM.', proof: 'Returns & Refunds', path: '/contact' },
    { label: 'Shower routine', heading: 'The Ritual.', proof: 'The Two-Tier System', path: '/ritual' },
  ]) {
    if (await menu.isVisible()) await menu.click();
    await nav.getByRole('button', { name: label, exact: true }).click();
    await expect(page.getByRole('heading', { name: heading, exact: true })).toBeFocused();
    await expect(page.getByText(proof, { exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(page.viewportSize()!.width);
    await expect(page).toHaveURL(/\/wizard$/);
    await page.getByRole('button', { name: '‹ Back', exact: true }).click();
    await expect(kits).toBeFocused();

    const full = await page.context().newPage();
    await full.setViewportSize(page.viewportSize()!);
    await mockWelcome(full);
    await full.goto('/');
    await full.getByRole('link', { name: 'Shop the kits', exact: true }).waitFor();
    const fullMenu = full.getByRole('button', { name: 'Open menu' });
    if (await fullMenu.isVisible()) await fullMenu.click();
    await full.locator('.nav-links, #nav-mobile-menu').getByRole('link', { name: label, exact: true }).click();
    await expect(full).toHaveURL(new RegExp(path + '$'));
    await expect(full.getByRole('heading', { name: heading, exact: true })).toBeVisible();
    await expect(full.getByText(proof, { exact: true })).toBeVisible();
    await full.close();
  }
});

test('short screens can open both kits straight from the homepage', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 460 });
  await mockWelcome(page);
  await page.goto('/wizard');
  await page.locator('.guided-hero').getByRole('button', { name: 'Shop kits', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Choose your shower kit.' })).toBeFocused();
  await expect(page.getByRole('link', { name: 'Buy RITUAL', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Buy GROUND', exact: true })).toBeVisible();
});

for (const offer of sharedQuotes) {
  test(`${offer.code} shows the correct kit prices and skips separate email capture`, async ({ page }) => {
    const { claims } = await mockWelcome(page);
    await page.goto(`/wizard?offer=${offer.code}`);
    const hero = page.locator('.guided-purchase-perks');
    await expect(hero).toContainText('Kits from');
    await expect(hero.locator('s')).toContainText('£65');
    await expect(hero).toContainText(offer.groundPrice);
    await page.getByRole('button', { name: 'Shop kits' }).click();
    const ritual = page.locator('.guided-kits article').first();
    const ground = page.locator('.guided-kits article').last();
    await expect(ritual.locator('h2')).toContainText(offer.ritualPrice);
    await expect(ritual.locator('h2 s')).toContainText('£85');
    await expect(ground.locator('h2')).toContainText(offer.groundPrice);
    await expect(ground.locator('h2 s')).toContainText('£65');
    await ritual.getByRole('link', { name: 'Buy RITUAL', exact: true }).click();
    const selection = page.getByTestId('kit-confirm');
    await expect(selection.locator('s')).toContainText('£85');
    await expect(selection).toContainText(offer.ritualPrice);
    const applied = page.getByTestId('meta-promo-applied');
    await expect(applied).toContainText(`${offer.discount_percent}% saving applied`);
    await expect(applied).toContainText(`Order total ${offer.ritualPrice}`);
    await expect(page.getByTestId('email')).toHaveValue('');
    await expect(welcomeHeading(page)).toHaveCount(0);
    expect(claims).toHaveLength(0);
  });
}


test('claimed public offer reaches express checkout at the net price without an email-bound private code',async({page})=>{
  const {claims}=await mockWelcome(page,{returningBuyer:true});
  const payments: Record<string,unknown>[]=[];
  await page.route('**/functions/v1/create-first-box-payment-intent',async route=>{
    payments.push(route.request().postDataJSON());
    await page.evaluate(()=>{Reflect.set(window,'__paymentAmount',7650);sessionStorage.setItem('mockStripeAmount','7650');});
    await route.fulfill({json:{client_secret:'pi_mock123_secret_mock',amount_pence:7650,
      reservation_expires_at:new Date(Date.now()+600000).toISOString(),reservation_server_now:new Date().toISOString(),
      checkout_flow:'multi_kit_v1',total_quantity:1,
      order_items:[{kit_id:'ritual',quantity:1,unit_amount_pence:7650,line_amount_pence:7650}],
      promo:{code:'WELCOME10',discount_percent:10,subtotal_pence:8500,discount_pence:850}}});
  });
  await page.goto('/welcome?kit=ritual');
  await applyWelcome(page,'other-contact@example.test');
  const wallet=page.getByTestId('mock-wallet');
  await expect(wallet).toHaveAttribute('data-amount','7650');
  await wallet.click();
  await expect(page.getByTestId('success-order')).toContainText('£76.50');
  expect(payments).toHaveLength(1);
  expect(payments[0]).toMatchObject({payment_flow:'express_wallet',promo_code:'WELCOME10'});
  expect(payments[0]).not.toHaveProperty('promo_visitor_token');
  expect(claims[0]).toMatchObject({email:'other-contact@example.test',action:'capture'});
});

test('linked offer reaches card payment in one form while the wallet is still loading', async ({ page }) => {
  const { claims } = await mockWelcome(page);
  const payments: Record<string, unknown>[] = [];
  await page.route('**/*@stripe_react-stripe-js.js*', route => route.fulfill({
    contentType: 'application/javascript',
    body: `import React from '/node_modules/.vite/deps/react.js';
      export const Elements = ({ children }) => children;
      export const ExpressCheckoutElement = () => null;
      export const PaymentElement = ({onReady}) => { React.useEffect(onReady, []); return null; };
      export const useStripe = () => null;
      export const useElements = () => null;`,
  }));
  await page.route('**/functions/v1/create-first-box-payment-intent', async route => {
    payments.push(route.request().postDataJSON());
    await route.fulfill({ json: {
      client_secret: 'pi_mock123_secret_fixture', amount_pence: 5850,
      checkout_flow: 'multi_kit_v1', total_quantity: 1,
      order_items: [{ kit_id: 'ground', quantity: 1, unit_amount_pence: 5850, line_amount_pence: 5850 }],
      promo: { code: 'WELCOME10', discount_percent: 10, subtotal_pence: 6500, discount_pence: 650 },
    } });
  });
  await page.goto('/wizard?offer=WELCOME10');
  await page.getByRole('button', { name: 'Shop kits', exact: true }).click();
  await page.getByRole('link', { name: 'Buy GROUND', exact: true }).click();
  await expect(page.getByTestId('meta-promo-applied')).toContainText('Order total £58.50');
  await page.getByRole('button', { name: 'Pay by card', exact: true }).click();
  const form = page.getByRole('form', { name: 'Contact & delivery' });
  await expect(form).toBeFocused();
  await expect(form.getByTestId('email')).toHaveValue('');
  await form.getByTestId('first-name').fill('Test');
  await form.getByTestId('continue-btn').click();
  await expect(form.getByRole('alert')).toContainText('Please enter a valid email');
  await form.getByTestId('email').fill('buyer@example.test');
  await form.getByTestId('line1').fill('10 Test Street');
  await form.getByTestId('city').fill('London');
  await form.getByTestId('postcode').fill('SW1A 1AA');
  await form.getByTestId('continue-btn').click();
  await expect(page.getByTestId('pay-btn')).toHaveText('Pay £58.50 Now →');
  expect(payments).toHaveLength(1);
  expect(payments[0]).toMatchObject({ kit_id: 'ground', promo_code: 'WELCOME10' });
  expect(payments[0]).not.toHaveProperty('promo_visitor_token');
  expect(claims).toHaveLength(0);
  const events = await page.evaluate(() => Reflect.get(window, 'testWelcomeEvents') ?? []);
  expect(events).toEqual(expect.arrayContaining([
    ['checkout_offer_checked', expect.objectContaining({ result: 'applied', discount_percent: 10 })],
    ['checkout_form_started', expect.objectContaining({ method: 'standard' })],
    ['checkout_validation_failed', expect.objectContaining({ reason: 'email_invalid' })],
    ['checkout_payment_ready', expect.objectContaining({ ref: 'pi_mock123', method: 'standard' })],
  ]));
});

test('expired cached private claims do not reappear as usable discounts',async({page})=>{
  await mockWelcome(page);
  await page.addInitScript(()=>localStorage.setItem('solum_first_order_welcome',JSON.stringify({
    visitor_token:'old-browser',eligible:true,ends_at:'9999-12-31T00:00:00Z',
    claimed:{code:'WELCOME-ABCDEF1234567890',email:'old@example.test',discount_percent:10},
  })));
  await page.goto('/buy?kit=ritual');
  await expect(page.getByRole('button',{name:'Add discount code'})).toBeVisible();
  await expect(page.getByTestId('meta-promo-applied')).toHaveCount(0);
});

test('a shopper can apply WELCOME10 directly without a registered email', async ({ page }) => {
  const { claims } = await mockWelcome(page);
  await page.goto(checkout);
  await page.getByRole('button', { name: 'Add discount code' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByLabel('Email address')).toHaveCount(0);
  await dialog.getByLabel('Discount code').fill(' welcome10 ');
  await dialog.getByRole('button', { name: 'Apply my code' }).click();
  await expect(dialog.getByRole('heading', { name: '10% applied.' })).toBeVisible();
  await dialog.getByRole('button', { name: 'Continue to checkout' }).click();
  await expect(page.getByTestId('meta-promo-applied')).toContainText('Order total £76.50');
  await expect(page.getByTestId('email')).toHaveValue('');
  expect(claims).toHaveLength(0);
  await page.reload();
  await expect(page.getByTestId('meta-promo-applied')).toContainText('Order total £76.50');
});

test('checkout rejects an unknown discount and still accepts a personal code with its email', async ({ page }) => {
  const { claims } = await mockWelcome(page);
  await page.goto(checkout);
  await page.getByRole('button', { name: 'Add discount code' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Discount code').fill('UNKNOWN123');
  await dialog.getByRole('button', { name: 'Apply my code' }).click();
  await expect(dialog.getByRole('alert')).toContainText('We couldn’t apply that discount code.');
  await expect(page.getByTestId('meta-promo-applied')).toHaveCount(0);
  await dialog.getByLabel('Discount code').fill(code);
  await dialog.getByLabel('Email address').fill(email);
  await dialog.getByRole('button', { name: 'Apply my code' }).click();
  await expect(dialog.getByRole('heading', { name: '10% applied.' })).toBeVisible();
  expect(claims).toHaveLength(1);
  expect(claims[0]).toMatchObject({ action: 'claim', email, code });
});

test('a shopper can add a code after a linked offer fails or is removed', async ({ page }) => {
  await mockWelcome(page, { unavailableOffer: 'WELCOME10' });
  await page.goto(`${checkout}&offer=WELCOME10&utm_source=meta`);
  await expect(page.getByText('This offer is unavailable.', { exact: false })).toBeVisible();

  const addCode = page.getByRole('button', { name: 'Add discount code' });
  const dialog = page.getByRole('dialog');
  await addCode.click();
  await dialog.getByLabel('Discount code').fill('WELCOME15');
  await dialog.getByRole('button', { name: 'Apply my code' }).click();
  await expect(dialog.getByRole('heading', { name: '15% applied.' })).toBeVisible();
  await dialog.getByRole('button', { name: 'Continue to checkout' }).click();
  await expect(page).toHaveURL(/\/buy\?kit=ritual&utm_source=meta$/);
  await expect(page.getByTestId('meta-promo-applied')).toContainText('Order total £72.25');

  await page.getByRole('button', { name: 'Remove offer' }).click();
  await expect(page.getByTestId('meta-promo-applied')).toHaveCount(0);
  await addCode.click();
  await dialog.getByLabel('Discount code').fill('WELCOME15');
  await dialog.getByRole('button', { name: 'Apply my code' }).click();
  await expect(dialog.getByRole('heading', { name: '15% applied.' })).toBeVisible();
  await expect(page.getByTestId('meta-promo-applied')).toContainText('Order total £72.25');
});


test('a paid landing gets the discount even when the attribution service is blocked', async ({ page }) => {
  await mockWelcome(page);
  let resolveCalls = 0;
  await page.route('**/awin/resolve', route => {
    resolveCalls += 1;
    return route.abort('blockedbyclient');
  });
  await page.goto('/wizard?utm_source=ig&utm_medium=paid&offer=WELCOME10');
  await expect(page.locator('.guided-purchase-perks')).toContainText('£58.50');
  expect(resolveCalls).toBe(0);
  await page.getByRole('button', { name: 'Shop kits', exact: true }).click();
  await page.getByRole('link', { name: 'Buy RITUAL', exact: true }).click();
  await expect(page.getByTestId('meta-promo-applied')).toContainText('Order total £76.50');
});

test('checkout retries a temporary quote failure for an attached offer', async ({ page }) => {
  await mockWelcome(page);
  let failedOnce = false;
  await page.route('**/functions/v1/meta-promo', route => {
    if (!failedOnce && route.request().postDataJSON()?.offer === 'WELCOME15') {
      failedOnce = true;
      return route.fulfill({ status: 503, json: { error: 'Please try again.' } });
    }
    return route.fallback();
  });
  await page.goto(`${checkout}&offer=WELCOME15`);
  await expect(page.getByTestId('meta-promo-applied')).toContainText('Order total £72.25');
  expect(failedOnce).toBe(true);
  await expect(page.getByText('This offer is unavailable.', { exact: true })).toHaveCount(0);
});

test('an offer verification outage keeps regular-price checkout off until the shopper chooses', async ({ page }) => {
  await mockWelcome(page);
  let unavailable = true;
  await page.route('**/functions/v1/meta-promo', route => unavailable
    ? route.fulfill({ status: 503, json: { error: 'Please try again.' } })
    : route.fallback());
  await page.goto(`${checkout}&offer=WELCOME10`);
  const retry = page.getByRole('button', { name: 'Try offer again' });
  await expect(retry).toBeVisible();
  await expect(page.getByTestId('continue-btn')).toBeDisabled();
  await expect(page.getByTestId('mock-wallet')).toHaveCount(0);
  await expect(page.getByText('This offer is unavailable.', { exact: true })).toHaveCount(0);

  unavailable = false;
  await retry.click();
  await expect(page.getByTestId('meta-promo-applied')).toContainText('Order total £76.50');
  await expect(page.getByTestId('continue-btn')).toBeEnabled();

  await page.getByRole('button', { name: 'Remove offer' }).click();
  await expect(page).toHaveURL(/kit=ritual$/);
  await expect(page.getByTestId('kit-confirm')).toContainText('£85');
  await expect(page.getByTestId('continue-btn')).toBeEnabled();
});


test('a confirmed landing offer stays applied when the checkout recheck is temporarily unavailable', async ({ page }) => {
  await mockWelcome(page);
  let failCheckoutQuote = false;
  await page.route('**/functions/v1/meta-promo', route => {
    const request = route.request().postDataJSON();
    return request.action === 'quote' && request.offer === 'WELCOME10' && failCheckoutQuote
      ? route.fulfill({ status: 503, json: { error: 'Please try again.' } })
      : route.fallback();
  });
  await page.goto('/wizard?offer=WELCOME10');
  await expect(page.locator('.guided-purchase-perks')).toContainText('£58.50');
  await page.getByRole('button', { name: 'Shop kits', exact: true }).click();
  failCheckoutQuote = true;
  const recheck = page.waitForResponse(response => response.url().endsWith('/functions/v1/meta-promo') &&
    response.status() === 503 && response.request().postDataJSON().action === 'quote');
  await page.getByRole('link', { name: 'Buy RITUAL', exact: true }).click();
  await recheck;
  await expect(page.getByTestId('meta-promo-applied')).toContainText('Order total £76.50');
});

test('the top strip lets a shopper replace an unavailable link with WELCOME10', async ({ page }) => {
  const { claims } = await mockWelcome(page, { unavailableOffer: 'WELCOME15' });
  await page.goto('/?offer=WELCOME15&utm_source=meta');
  const strip = page.getByRole('region', { name: 'Storefront offers' });
  await expect(strip).toContainText('Offer unavailable');
  const button = strip.getByRole('button', { name: 'Apply WELCOME10' });
  await expect(button).toBeEnabled();
  const bounds = await strip.boundingBox();
  const nav = await page.locator('nav').first().boundingBox();
  expect(bounds?.y).toBe(0);
  expect(nav?.y).toBeGreaterThanOrEqual(bounds?.height ?? 0);
  await button.click();
  await expect(strip).toContainText('10% product discount applied');
  await expect(page).toHaveURL(/utm_source=meta/);
  expect(new URL(page.url()).searchParams.has('offer')).toBe(false);
  expect(claims).toHaveLength(0);
  await page.goto(checkout);
  await expect(page.getByTestId('meta-promo-applied')).toContainText('Order total £76.50');
});

test('the top strip keeps a valid linked offer in place', async ({ page }) => {
  await mockWelcome(page);
  await page.goto('/?offer=WELCOME15');
  const strip = page.getByRole('region', { name: 'Storefront offers' });
  await expect(strip).toContainText('15% product discount applied');
  await expect(strip.getByRole('button', { name: 'Apply WELCOME10' })).toHaveCount(0);
});
