import { test, expect } from '@playwright/test';

test('voice notes can be previewed, discarded and sent from a phone', async ({
  browser,
  browserName,
}) => {
  test.skip(browserName !== 'chromium', 'Uses the Chromium test microphone.');
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    baseURL: 'http://localhost:3000',
  });
  try {
    const page = await context.newPage();
    await page.addInitScript(() => {
      navigator.mediaDevices.getUserMedia = async () => {
        const audio = new AudioContext();
        const source = audio.createOscillator();
        const destination = audio.createMediaStreamDestination();
        source.connect(destination);
        source.start();
        return destination.stream;
      };
    });
    await page.goto('/demo?view=messages');
    await page
      .getByRole('navigation', { name: 'Conversations' })
      .getByRole('button')
      .first()
      .click();
    for (const action of ['Discard', 'Send voice note']) {
      await page.getByRole('button', { name: 'Record voice note' }).click();
      const stop = page.getByRole('button', { name: /Stop recording/ });
      await expect(stop).toContainText(/2[0-9]s/);
      await stop.click();
      await expect(page.getByLabel('Preview voice note')).toBeVisible();
      await page.getByRole('button', { name: action }).click();
      await expect(page.getByLabel('Preview voice note')).toHaveCount(0);
    }
    await expect(page.getByRole('log').locator('audio')).toHaveCount(1);
  } finally {
    await context.close();
  }
});
