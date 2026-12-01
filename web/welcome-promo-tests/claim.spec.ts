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

async function mockWelcome(page: Page, delivery = 'sent', failFirstVisit = false, requiresRecovery = false) {
  await setup(page);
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
  return claims;
}

const invitation = (page: Page) => page.getByRole('dialog', { name: 'Your SOLUM welcome.' });
const guideOffer = (page: Page) => page.getByRole('region', { name: 'Your SOLUM welcome' });

for (const offer of sharedQuotes) {
  test(`${offer.code} shows the correct kit prices and skips separate email capture`, async ({ page }) => {
    const claims = await mockWelcome(page);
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
    await expect(guideOffer(page)).toHaveCount(0);
    expect(claims).toHaveLength(0);
  });
}

test('specific kit view qualifies, claiming from the guide records a lead and carries the saving to checkout', async ({ page }) => {
  const claims = await mockWelcome(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Compare kits' }).click();
  await page.getByRole('button', { name: 'View RITUAL kit' }).click();
  await page.getByRole('link', { name: 'Buy RITUAL', exact: true }).click();
  const offer = guideOffer(page);
  await expect(invitation(page)).toHaveCount(0);
  await expect(page).toHaveURL(/\/$/);
  await offer.getByLabel('Email address').fill(email);
  await offer.getByRole('button', { name: 'Claim my welcome offer' }).click();
  await expect(offer).toContainText('We’ve emailed a copy of your code.');
  await offer.getByRole('link', { name: 'Continue to checkout' }).click();
  await expect(page.getByTestId('meta-promo-applied')).toContainText('Order total £76.50');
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
  const claims = await mockWelcome(page);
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

test('a repeat signup can apply the re-emailed code without leaving the guide', async ({ page }) => {
  const claims = await mockWelcome(page, 'sent', false, true);
  await page.goto('/');
  await page.getByRole('button', { name: 'Compare kits' }).click();
  await page.getByRole('link', { name: 'Buy RITUAL', exact: true }).click();
  const offer = guideOffer(page);
  await offer.getByLabel('Email address').fill(email);
  await offer.getByRole('button', { name: 'Claim my welcome offer' }).click();
  await expect(offer.getByRole('status')).toContainText('Check your inbox');
  await expect(offer.getByText(code, { exact: true })).toHaveCount(0);
  await offer.getByLabel('Welcome code').fill(code);
  await offer.getByRole('button', { name: 'Apply my code' }).click();
  await offer.getByRole('link', { name: 'Continue to checkout' }).click();
  await expect(page.getByTestId('meta-promo-applied')).toContainText('Order total £76.50');
  expect(claims).toHaveLength(2);
  expect(claims[1]).toMatchObject({ email, code, marketing_consent: false });
});

test('checkout keeps the discount when email delivery fails', async ({ page }) => {
  await mockWelcome(page, 'failed');
  await page.goto(checkout);
  await page.getByRole('button', { name: 'Claim my welcome offer' }).click();
  const dialog = invitation(page);
  await dialog.getByLabel('Email address').fill(email);
  await dialog.getByRole('button', { name: 'Claim my welcome offer' }).click();
  await expect(dialog.getByText(code, { exact: true })).toBeVisible();
  await expect(dialog).toContainText('Copy the code above to keep it handy.');
  await dialog.getByRole('button', { name: 'Continue to checkout' }).click();
  await expect(page.getByTestId('meta-promo-applied')).toContainText('Order total £76.50');
});

test('gift shoppers go directly to RITUAL first and can claim from the kit list', async ({ page }) => {
  const claims = await mockWelcome(page, 'sent', true);
  await page.goto('/');
  await page.getByRole('button', { name: 'Find the right kit' }).click();
  await page.getByRole('button', { name: 'As a gift' }).click();
  await expect(page.getByRole('heading', { name: 'Find their shower kit' })).toBeVisible();
  await expect(page.getByText('What’s your age range?')).toHaveCount(0);
  await expect(page.getByText(/Give them a guided 10-minute shower/)).toBeVisible();
  const ritual = page.locator('.guided-kits article').first();
  await expect(ritual).toContainText('RITUAL');
  await expect(ritual.getByRole('link', { name: 'Buy RITUAL', exact: true })).toHaveAttribute('href', checkout);
  await expect(page.locator('.guided-kits article').nth(1)).toContainText('GROUND');
  await expect(invitation(page)).toHaveCount(0);
  await ritual.getByRole('link', { name: 'Buy RITUAL', exact: true }).click();
  const offer = guideOffer(page);
  await expect(invitation(page)).toHaveCount(0);
  await offer.getByLabel('Email address').fill(email);
  await offer.getByRole('button', { name: 'Claim my welcome offer' }).click();
  await expect(offer).toContainText('10% applied.');
  expect(claims).toHaveLength(1);
  expect(claims[0]).toMatchObject({ email, kit: 'ritual' });
  await offer.getByRole('link', { name: 'Continue to checkout' }).click();
  await expect(page.getByTestId('meta-promo-applied')).toContainText('Order total £76.50');
});

test('Choose your kit and the full-site kit anchor both expose the welcome offer', async ({ page }) => {
  await mockWelcome(page);
  await page.goto('/');
  const menu = page.getByRole('button', { name: 'Open menu' });
  await page.getByRole('button', { name: 'Find the right kit' }).waitFor();
  if (await menu.isVisible()) await menu.click();
  await page.getByRole('button', { name: 'Choose your kit', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Compare the shower kits' })).toBeVisible();
  await expect(page.getByText('Save 10% on your first order when you choose a kit.')).toBeVisible();
  await page.locator('.guided-kits').getByRole('link', { name: 'Buy RITUAL', exact: true }).click();
  await expect(guideOffer(page)).toBeVisible();
  await page.getByRole('button', { name: /Back/ }).click();
  await expect(page.getByRole('heading', { name: 'Compare the shower kits' })).toBeVisible();

  await page.goto('/#kits');
  const kitList = page.locator('#kits');
  await expect(kitList.locator('.kit-card').first()).toContainText('RITUAL');
  await kitList.getByRole('button', { name: /^Buy RITUAL/ }).click();
  await expect(page).toHaveURL(/\/\?welcome_kit=ritual$/);
  await expect(guideOffer(page)).toBeVisible();
  await guideOffer(page).getByRole('link', { name: 'Continue without the offer' }).click();
  await expect(page).toHaveURL(/\/buy\?kit=ritual$/);
});

test('self shoppers get the RITUAL recommendation after the four steps', async ({ page }) => {
  await mockWelcome(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Find the right kit' }).click();
  await page.getByRole('button', { name: 'For myself' }).click();
  await page.getByRole('button', { name: 'My routine works for me' }).click();
  await page.getByRole('button', { name: 'Feel clean for longer' }).click();
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await page.getByRole('button', { name: 'Prefer not to say' }).click();
  await expect(page.getByRole('heading', { name: 'Step out clean and confident.' })).toBeVisible();
  await expect(page.getByText('Save 10% on your first order when you choose a kit.')).toBeVisible();
  await page.getByRole('button', { name: 'View RITUAL kit' }).click();
  await page.getByRole('link', { name: 'Buy RITUAL', exact: true }).click();
  await expect(guideOffer(page)).toBeVisible();
});
