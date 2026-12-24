import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

const browser = await chromium.launch({ channel: 'chrome', headless: true });
const baseURL = process.env.SMOKE_URL || 'http://127.0.0.1:3187';
try {
  for (const width of [1366, 390]) {
    const page = await browser.newPage({ baseURL, viewport: { width, height: 830 } });
    page.setDefaultTimeout(12000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const button = name => page.getByRole('button', { name });
    await page.goto('/');
    await button(/Something spicy/).click();
    await button(/Yes, confirm/).waitFor();
    if (width < 780) await button('Open cart').click();
    await page.getByText('Total', { exact: true }).waitFor();
    if (width < 780) await button('Close cart').click();
    await button(/Yes, confirm/).click();
    await page.getByText(/Order placed!/).waitFor();
    await page.getByRole('status').filter({ hasText: /Order #/ }).waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    await page.reload();
    await page.getByRole('status').filter({ hasText: /Order #/ }).waitFor();
    await button(/Order my usual/).click();
    await button(/Yes, confirm/).waitFor();
    await button('No thanks').click();
    await page.getByText(/Nothing ordered/).waitFor();
    await button(/Clear chat/).click();
    await button('Account').click();
    await button('Create a new account').click();
    const email = 'genie-' + crypto.randomUUID() + '@example.invalid';
    const password = crypto.randomUUID();
    await page.getByLabel('Email').fill(email);
    await page.getByLabel('Password').fill(password);
    await button('Create account').click();
    await page.getByRole('dialog').waitFor({ state: 'hidden' });
    await button('Account').click();
    await button(/Sign out/).click();
    await page.getByRole('dialog').waitFor({ state: 'hidden' });
    await button('Account').click();
    await page.getByLabel('Email').fill(email);
    await page.getByLabel('Password').fill(password);
    await button('Sign in').click();
    await page.getByRole('dialog').waitFor({ state: 'hidden' });
    await button('Browse nearby dishes').click();
    await page.locator('.matches button').first().click();
    await button(/Yes, confirm/).waitFor();
    assert.deepEqual(errors, []);
    console.log('Passed production browser checks at width', width);
    await page.close();
  }
} finally {
  await browser.close();
}
