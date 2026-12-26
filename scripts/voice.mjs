import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

const browser = await chromium.launch({ channel: 'chrome', headless: true,
  args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
try {
  for (const width of [1366, 390]) {
    const page = await browser.newPage({
      baseURL: process.env.SMOKE_URL || 'http://localhost:3000',
      viewport: { width, height: 830 },
    });
    page.setDefaultTimeout(12000);
    const button = name => page.getByRole('button', { name, exact: true });
    const input = page.getByLabel('Message Genie');
    // Exercise success and failure without requiring a real key or spending credits.
    await page.route('**/api/guest', async route => {
      const response = await route.fetch();
      await route.fulfill({ response, json: { ...await response.json(), transcription: true } });
    });
    await page.route('**/api/session', async route => {
      const response = await route.fetch();
      if (!response.ok()) return route.fulfill({ response });
      return route.fulfill({ response, json: { ...await response.json(), transcription: true } });
    });
    let uploads = 0;
    await page.route('**/api/transcribe', async route => {
      assert.ok(route.request().postDataBuffer()?.length);
      uploads++;
      if (uploads === 1) await route.fulfill({ json: { text: 'Show me vegetarian dishes' } });
      else await route.fulfill({ status: 503, json: { error: 'Gemini has reached its limit.' } });
    });
    await page.goto('/');
    await page.waitForFunction(() => [...document.querySelectorAll('button')].some(
      b => b.textContent.includes('Browse nearby dishes') && !b.disabled));
    await button('Dictate order').click();
    await button('Stop listening').waitFor();
    await page.waitForTimeout(450);
    await button('Stop listening').click();
    await page.waitForFunction(() => document.querySelector('.composer input').value === 'Show me vegetarian dishes');
    assert.ok(await input.isEditable());
    assert.equal(await page.locator('.matches').count(), 0);
    await button('Dictate order').click();
    await button('Stop listening').waitFor();
    await page.waitForTimeout(450);
    await button('Stop listening').click();
    await page.getByRole('alert').filter({ hasText: 'Gemini has reached its limit.' }).waitFor();
    assert.equal(await input.inputValue(), 'Show me vegetarian dishes');
    await input.fill('pizza');
    await page.locator('.composer [role=alert]').waitFor({ state: 'hidden' });
    await page.reload();
    await page.getByText(/Gemini voice/).waitFor();
    await button('Dictate order').click();
    await button('Stop listening').waitFor();
    await button('Browse nearby dishes').click();
    await page.locator('.matches button').first().waitFor();
    assert.equal(uploads, 2);
    console.log('Voice and browse passed at width', width);
    await page.close();
  }
} finally {
  await browser.close();
}
