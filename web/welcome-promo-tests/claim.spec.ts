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

async function mockWelcome(page: Page, { delivery = 'sent', failFirstVisit = false, requiresRecovery = false, returningBuyer = false } = {}) {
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
    if (body.action === 'visit') {
      if (failFirstVisit) {
        failFirstVisit = false;
        return route.fulfill({ status: 503, json: { error: 'Please try again.' } });
      }
      const offer = sharedQuotes.find(quote => quote.code === body.offer);
      return route.fulfill({ json: {
        ...visit,
        ...(claimed && { claimed: promo }),
        ...(offer && { shared_offer: { code: offer.code, discount_percent: offer.discount_percent, ends_at } }),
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

const invitation = (page: Page) => page.getByRole('dialog', { name: 'Your SOLUM welcome.' });
const welcomeHeading = (page: Page) => page.getByRole('heading', { name: 'Unlock 10% off your first order' });
const skipWelcome = (page: Page) => page.getByRole('link', { name: 'Continue without the offer' });
async function applyWelcome(page: Page) {
  await page.getByLabel('Email address').fill(email);
  await page.getByRole('button', { name: 'Apply 10% and continue' }).click();
}

test('RITUAL opens a welcome email screen and a successful claim reaches the discounted wallet', async ({ page }) => {
  const { claims } = await mockWelcome(page);
  const payments: Record<string, unknown>[] = [];
  await page.route('**/functions/v1/create-first-box-payment-intent', async route => {
    payments.push(route.request().postDataJSON());
    await page.evaluate(() => {
      Reflect.set(window, '__paymentAmount', 7650);
      sessionStorage.setItem('mockStripeAmount', '7650');
    });
    return route.fulfill({ json: {
      client_secret: 'pi_mock123_secret_mock', amount_pence: 7650,
      reservation_expires_at: new Date(Date.now() + 600000).toISOString(),
      reservation_server_now: new Date().toISOString(),
      checkout_flow: 'multi_kit_v1', total_quantity: 1,
      order_items: [{ kit_id: 'ritual', quantity: 1, unit_amount_pence: 7650, line_amount_pence: 7650 }],
      promo: { code, discount_percent: 10, subtotal_pence: 8500, discount_pence: 850 },
    } });
  });

  await page.goto('/');
  await page.getByRole('button', { name: 'Compare kits', exact: true }).click();
  await page.getByRole('link', { name: 'Buy RITUAL', exact: true }).click();
  await expect(page).toHaveURL(/\/welcome\?kit=ritual$/);
  await expect(welcomeHeading(page)).toBeVisible();
  await expect(skipWelcome(page)).toBeVisible();
  await applyWelcome(page);
  await expect(page).toHaveURL(/\/buy\?kit=ritual$/);
  const wallet = page.getByTestId('mock-wallet');
  await expect(page.getByTestId('email')).toHaveValue(email);
  await expect(wallet).toHaveAttribute('data-amount', '7650');
  await wallet.click();
  await expect(page.getByTestId('success-order')).toContainText('£76.50');
  expect(payments).toHaveLength(1);
  expect(payments[0]).toMatchObject({ payment_flow: 'express_wallet', email, promo_code: code, promo_visitor_token: 'claim-browser' });
  expect(claims).toHaveLength(1);
});

test('a returning GROUND buyer can continue to the regular wallet price after a declined email', async ({ page }) => {
  const { claims, payments } = await mockWelcome(page, { returningBuyer: true });
  await page.goto('/');
  await page.getByRole('button', { name: 'Compare kits', exact: true }).click();
  await page.getByRole('link', { name: 'Buy GROUND', exact: true }).click();
  await expect(page).toHaveURL(/\/welcome\?kit=ground$/);
  await expect(page.getByText('£58.50', { exact: true })).toBeVisible();
  await applyWelcome(page);
  await expect(page.getByRole('alert')).toHaveText('This offer is for first orders.');
  await skipWelcome(page).click();
  await expect(page).toHaveURL(/\/buy\?kit=ground$/);
  await expect(page.getByTestId('email')).toHaveValue('');
  const wallet = page.getByTestId('mock-wallet');
  await expect(wallet).toHaveAttribute('data-amount', '6500');
  await wallet.click();
  await expect.poll(() => payments.length).toBe(1);
  expect(claims).toHaveLength(1);
  expect(payments[0]).not.toHaveProperty('promo_code');
});

test('scrolling keeps the next kit action reachable without leaving the guide', async ({ page }) => {
  const viewport = page.viewportSize()!;
  await page.setViewportSize({ ...viewport, height: 540 });
  const { claims } = await mockWelcome(page);
  const actions = page.getByRole('group', { name: 'Quick kit actions' });
  await page.goto('/?offer=WELCOME20');
  await expect(page.locator('.guided-purchase-perks')).toContainText('£52.00');
  await expect(actions).toHaveCount(0);
  const scrollToFooter = () => page.evaluate(() => window.scrollTo({ top: document.body.scrollHeight, behavior: 'instant' }));
  await scrollToFooter();
  await expect(actions.getByRole('button', { name: 'Compare kits' })).toBeInViewport();
  await actions.getByRole('button', { name: 'Compare kits' }).click();
  await expect(page.getByRole('heading', { name: 'Compare the shower kits' })).toBeVisible();
  await expect(actions).toHaveCount(0);
  await scrollToFooter();
  await expect(actions.getByRole('link', { name: 'Buy GROUND' })).toBeInViewport();
  await actions.getByRole('link', { name: 'Buy GROUND' }).click();
  await expect(page.getByTestId('meta-promo-applied')).toContainText('Order total £52.00');
  expect(claims).toHaveLength(0);
});

test('questions use compact press logos and the awards menu opens the complete coverage inside the guide', async ({ page }) => {
  await mockWelcome(page);
  await page.goto('/');
  const fullPress = page.getByRole('complementary', { name: 'In the press' });
  const logos = page.getByRole('group', { name: 'Press coverage' });
  await expect(fullPress).toHaveCount(1);
  await expect(logos).toHaveCount(0);
  await page.getByRole('button', { name: 'Find the right kit' }).click();
  await page.getByRole('button', { name: 'For myself' }).click();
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
  await expect(page).toHaveURL(/\/$/);
});

test('both storefronts share the same awards, contact and ritual content and the guide retains its answers', async ({ page }) => {
  await mockWelcome(page);
  const viewport = page.viewportSize()!;
  if (viewport.width < 500) await page.setViewportSize({ ...viewport, width: 320 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Find the right kit' }).click();
  await page.getByRole('button', { name: 'For myself' }).click();
  const answer = page.locator('.guided-answer-grid button').first();
  await answer.click();
  const menu = page.getByRole('button', { name: 'Open menu' });
  const nav = page.locator('.nav-links, #nav-mobile-menu');
  for (const { label, heading, proof, path } of [
    { label: 'Awards & Press', heading: 'SOLUM RITUAL wins Best Grooming Kit.', proof: 'Grooming Awards 2026', path: '/awards' },
    { label: 'Contact', heading: 'Contact SOLUM.', proof: 'Returns & Refunds', path: '/contact' },
    { label: 'The Ritual', heading: 'The Ritual.', proof: 'The Two-Tier System', path: '/ritual' },
  ]) {
    if (await menu.isVisible()) await menu.click();
    await nav.getByRole('button', { name: label, exact: true }).click();
    await expect(page.getByRole('heading', { name: heading, exact: true })).toBeFocused();
    await expect(page.getByText(proof, { exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(page.viewportSize()!.width);
    await expect(page).toHaveURL(/\/$/);
    await page.getByRole('button', { name: '‹ Back', exact: true }).click();
    await expect(answer).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('button', { name: 'Continue', exact: true })).toBeEnabled();

    const full = await page.context().newPage();
    await full.setViewportSize(page.viewportSize()!);
    await mockWelcome(full);
    await full.goto('/full');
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

test('the survey keeps Continue in view on short screens', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 460 });
  await mockWelcome(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Find the right kit' }).click();
  await page.getByRole('button', { name: 'For myself' }).click();
  const next = page.getByRole('button', { name: 'Continue', exact: true });
  await expect(next).toBeDisabled();
  await expect(next).toBeInViewport({ ratio: 1 });
  await page.locator('.guided-answer-grid button').first().click();
  await expect(next).toBeEnabled();
  await expect(next).toBeInViewport({ ratio: 1 });
});

for (const offer of sharedQuotes) {
  test(`${offer.code} shows the correct kit prices and skips separate email capture`, async ({ page }) => {
    const { claims } = await mockWelcome(page);
    await page.goto(`/?offer=${offer.code}`);
    const hero = page.locator('.guided-purchase-perks');
    await expect(hero).toContainText('Kits from');
    await expect(hero.locator('s')).toContainText('£65');
    await expect(hero).toContainText(offer.groundPrice);
    const featuredKit = page.locator('.guided-hero-photo figcaption');
    await expect(featuredKit.locator('s')).toContainText('£85');
    await expect(featuredKit).toContainText(offer.ritualPrice);
    await page.getByRole('button', { name: 'Compare kits' }).click();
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
    await expect(applied).toContainText(`${offer.discount_percent}% first-order saving applied`);
    await expect(applied).toContainText(`Order total ${offer.ritualPrice}`);
    await expect(page.getByTestId('email')).toHaveValue('');
    await expect(welcomeHeading(page)).toHaveCount(0);
    expect(claims).toHaveLength(0);
  });
}

test('specific kit view qualifies and claiming carries the email into card checkout', async ({ page }) => {
  const { claims } = await mockWelcome(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Compare kits' }).click();
  await page.getByRole('button', { name: 'View RITUAL kit' }).click();
  await page.getByRole('link', { name: 'Buy RITUAL', exact: true }).click();
  await expect(page).toHaveURL(/\/welcome\?kit=ritual$/);
  await expect(invitation(page)).toHaveCount(0);
  await expect(page.getByRole('checkbox')).not.toBeChecked();
  await applyWelcome(page);
  await expect(page.getByTestId('meta-promo-applied').getByText('Order total £76.50', { exact: true })).toBeVisible();
  await expect(page.getByTestId('email')).toHaveValue(email);
  expect(claims).toHaveLength(1);
  expect(claims[0]).toMatchObject({ kit: 'ritual', marketing_consent: false, attribution_checked: true });
  const recorded = await page.evaluate(() => Reflect.get(window, 'testWelcomeEvents')) as [string, Record<string, unknown>][];
  expect(recorded.filter(([event]) => event === 'QualifiedVisit')).toEqual([[
    'QualifiedVisit', expect.objectContaining({ reason: 'guided_kit_view' }),
  ]]);
  expect(recorded.filter(([event]) => event === 'welcome_offer_claimed')).toEqual([[
    'welcome_offer_claimed', { offer: 'first_order_welcome', $insert_id: 'welcome-claim-1' },
  ]]);
});

test('the emailed code can apply at checkout with the existing contact email', async ({ page }) => {
  const { claims } = await mockWelcome(page);
  await page.goto(checkout);
  await page.getByTestId('email').fill(email);
  await page.getByRole('button', { name: 'Have a code?' }).click();
  const dialog = invitation(page);
  await expect(dialog.getByLabel('Email address')).toHaveValue(email);
  await dialog.getByLabel('Welcome code').fill('wrong');
  await dialog.getByRole('button', { name: 'Apply my code' }).click();
  await expect(dialog.getByRole('alert')).toHaveText('Check your code and email address.');
  await dialog.getByLabel('Welcome code').fill(code.toLowerCase());
  await dialog.getByRole('button', { name: 'Apply my code' }).click();
  await expect(dialog).toContainText('10% applied.');
  await dialog.getByRole('button', { name: 'Continue to checkout' }).click();
  await expect(page.getByTestId('meta-promo-applied')).toContainText('Order total £76.50');
  expect(claims.at(-1)).toMatchObject({ email, code: code.toLowerCase(), marketing_consent: false });
});

test('a repeat signup can apply the re-emailed code before choosing how to pay', async ({ page }) => {
  const { claims } = await mockWelcome(page, { requiresRecovery: true });
  await page.goto('/');
  await page.getByRole('button', { name: 'Compare kits' }).click();
  await page.getByRole('link', { name: 'Buy RITUAL', exact: true }).click();
  await applyWelcome(page);
  await expect(page.getByRole('status')).toContainText('Check your inbox');
  await expect(page.getByText(code, { exact: true })).toHaveCount(0);
  await page.getByLabel('Welcome code').fill(code);
  await page.getByRole('button', { name: 'Apply code and continue' }).click();
  await expect(page.getByTestId('meta-promo-applied')).toContainText('Order total £76.50');
  expect(claims).toHaveLength(2);
  expect(claims[1]).toMatchObject({ email, code, marketing_consent: false });
});

test('checkout keeps the discount when email delivery fails', async ({ page }) => {
  await mockWelcome(page, { delivery: 'failed' });
  await page.goto('/welcome?kit=ritual');
  await applyWelcome(page);
  const applied = page.getByTestId('meta-promo-applied');
  await expect(applied.getByText(code, { exact: true })).toBeVisible();
  await expect(applied).toContainText('Order total £76.50');
  await expect(invitation(page)).toHaveCount(0);
});

test('gift shoppers get the RITUAL recommendation and see the weekly reset straight away', async ({ page }) => {
  const { claims } = await mockWelcome(page, { failFirstVisit: true });
  await page.goto('/');
  await page.getByRole('button', { name: 'Find the right kit' }).click();
  await page.getByRole('button', { name: 'As a gift' }).click();
  await expect(page.getByRole('heading', { name: 'Give them a better shower.' })).toBeVisible();
  await expect(page.locator('.guided-recommendation-copy')).toContainText('comes boxed with a step-by-step guide');
  await expect(page.getByRole('heading', { name: 'A spa-style reset at home' })).toBeVisible();
  await expect(page.locator('.guided-benefit').getByText('06 · Argan Body Oil', { exact: true })).toBeVisible();
  await expect(page.getByRole('img', { name: /Inside the SOLUM RITUAL box/ })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Explore kits' })).toBeVisible();
  await page.getByRole('link', { name: 'Buy RITUAL', exact: true }).click();
  await expect(welcomeHeading(page)).toBeVisible();
  await applyWelcome(page);
  await expect(page).toHaveURL(/\/buy\?kit=ritual$/);
  await expect(page.getByTestId('meta-promo-applied')).toContainText('Order total £76.50');
  expect(claims).toHaveLength(1);
});

test('Choose your kit and the full-site kit anchor both expose the welcome offer', async ({ page }) => {
  await mockWelcome(page);
  await page.goto('/');
  const menu = page.getByRole('button', { name: 'Open menu' });
  await page.getByRole('button', { name: 'Find the right kit' }).waitFor();
  if (await menu.isVisible()) await menu.click();
  await page.getByRole('button', { name: 'Choose your kit', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Compare the shower kits' })).toBeVisible();
  await expect(page.getByText('Unlock 10% off your first order before checkout.')).toBeVisible();
  await page.locator('.guided-kits').getByRole('link', { name: 'Buy RITUAL', exact: true }).click();
  await expect(page).toHaveURL(/\/welcome\?kit=ritual$/);
  await page.getByRole('button', { name: 'Back to kits' }).click();
  await expect(page.getByRole('heading', { name: 'Compare the shower kits' })).toBeVisible();

  await page.goto('/#kits');
  const kitList = page.locator('#kits');
  await expect(kitList.locator('.kit-card').first()).toContainText('RITUAL');
  await kitList.getByRole('button', { name: /^Buy RITUAL/ }).click();
  await expect(page).toHaveURL(/\/welcome\?kit=ritual$/);
  await skipWelcome(page).click();
  await expect(page).toHaveURL(/\/buy\?kit=ritual$/);
  await expect(page.getByTestId('meta-promo-applied')).toHaveCount(0);
  await page.getByTestId('first-name').fill('Jamie');
  await page.getByTestId('email').fill(email);
  await page.getByTestId('continue-btn').click();
  await expect(page.getByTestId('delivery-btn')).toBeVisible();
});

test('three guide steps lead to a RITUAL recommendation and an optional welcome offer', async ({ page }) => {
  await mockWelcome(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Find the right kit' }).click();
  await page.getByRole('button', { name: 'For myself' }).click();
  await page.getByRole('button', { name: 'My routine works for me' }).click();
  await page.getByRole('button', { name: 'Feel clean for longer' }).click();
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Step out clean and confident.' })).toBeVisible();
  await expect(page.getByRole('img', { name: /holding SOLUM Organic Argan Body Oil/ })).toBeInViewport();
  await expect(page.locator('.guided-recommendation-copy')).toContainText('organic Moroccan argan oil to help skin hold on to moisture');
  await expect(page.getByText('RITUAL · £85', { exact: true })).toBeInViewport();
  await expect(page.getByText('Unlock 10% off your first order before checkout.')).toBeVisible();
  const recommendationActions = page.locator('.guided-recommendation-next');
  await recommendationActions.getByRole('button', { name: 'Explore kits', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Compare the shower kits', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'GROUND · £65', exact: true })).toBeVisible();
  await page.getByRole('button', { name: '‹ Back', exact: true }).click();
  await page.getByText('What’s in the box', { exact: true }).click();
  await expect(page.locator('.guided-routine').getByText('06 · Argan Body Oil', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Restore', exact: true }).click();
  const restore = page.locator('.guided-benefit');
  await expect(restore).toContainText('RITUAL adds organic argan oil');
  await restore.getByText('06 · Argan Body Oil', { exact: true }).click();
  await expect(restore.getByRole('img', { name: 'Organic Argan Body Oil 50ml' })).toBeVisible();
  await recommendationActions.getByRole('link', { name: 'Buy RITUAL', exact: true }).click();
  await expect(page).toHaveURL(/\/welcome\?kit=ritual$/);
  await expect(welcomeHeading(page)).toBeVisible();
});
