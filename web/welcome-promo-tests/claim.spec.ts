import { expect, test, type Page } from '@playwright/test';
import { setup } from '../multi-kit-tests/support';

const code = 'WELCOME-ABCDEF1234567890';
const email = 'buyer@example.test';
const checkout = '/buy?kit=ritual';
const ends_at = '9999-12-31T00:00:00Z';

async function mockWelcome(page: Page, delivery = 'sent') {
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
      return route.fulfill({ json: { ...visit, ...(claimed && { claimed: promo }) } });
    }
    claims.push(body);
    if (body.email !== email || (body.code && body.code.toUpperCase() !== code)) {
      return route.fulfill({ status: 409, json: { error: 'Check your code and email address.' } });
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

test('specific kit view qualifies, claiming from the guide records a lead and carries the saving to checkout', async ({ page }) => {
  const claims = await mockWelcome(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Compare kits' }).click();
  await page.getByRole('button', { name: 'View RITUAL kit' }).click();
  await page.getByRole('button', { name: 'Claim 10% off your first order' }).click();
  const dialog = invitation(page);
  await dialog.getByLabel('Email address').fill(email);
  await dialog.getByRole('button', { name: 'Claim my welcome offer' }).click();
  await expect(dialog).toContainText('We’ve emailed a copy of your code.');
  await dialog.getByRole('button', { name: 'Continue shopping' }).click();
  await page.getByRole('link', { name: /^Shop RITUAL/ }).click();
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
