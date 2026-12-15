const { test, expect } = require('@playwright/test');
const { login, goToView } = require('./helpers');

async function api(page, method, path, body) {
  const token = await page.evaluate(() => localStorage.getItem('dt_token'));
  const r = await page.request.fetch('/api' + path, { method, data: body, headers: { Authorization: 'Bearer ' + token } });
  expect(r.ok(), path).toBeTruthy();
  return r.json();
}

test('production overhead entered in the browser is included in the final real cost', async ({ page }) => {
  await login(page);
  const raw = await api(page, 'POST', '/items', { name: 'Readiness overhead raw', openingQty: 20, openingUnitCost: 10 });
  const finished = await api(page, 'POST', '/items', { name: 'Readiness overhead product', itemType: 'finished',
    procurementType: 'make', bom: [{ componentItemId: raw.id, qtyPerUnit: 2 }] });
  await goToView(page, 'production');
  await page.locator('#pNew').click();
  await page.locator('#prItem').selectOption(finished.id);
  await page.locator('#prLabor').fill('5');
  await page.locator('#prOh').fill('30');
  const saved = page.waitForResponse(r => r.url().endsWith('/api/production') && r.request().method() === 'POST');
  await page.locator('#prGo').click();
  const order = await (await saved).json();
  expect(order.overheadCost).toBe(30);
  await page.locator(`[data-complete="${order.id}"]`).click();
  await expect(page.locator('#coOh')).toHaveValue('30');
  await page.locator('#coOh').fill('40');
  const completed = page.waitForResponse(r => r.url().endsWith(`/api/production/${order.id}/complete`));
  await page.locator('#coGo').click();
  const result = await (await completed).json();
  expect(result.cost).toMatchObject({ materialCost: 20, labor: 5, overhead: 40, total: 65, unitCost: 65 });
  const stored = await api(page, 'GET', '/production/' + order.id);
  expect(stored.totalCost).toBe(65);
});

test('production requirements outage prevents a misleading completion dialog', async ({ page }) => {
  await login(page);
  await goToView(page, 'production');
  await page.route('**/api/production/*/requirements', route => route.fulfill({ status: 503,
    contentType: 'application/json', body: '{"error":"Requirements unavailable"}' }));
  await page.locator('#view-production [data-complete]').first().click();
  await expect(page.locator('#coGo')).toHaveCount(0);
  await expect(page.locator('#toast')).toContainText('Requirements unavailable');
});

test('dashboard load failure can be retried and preserves readable error text', async ({ page }) => {
  await page.route('**/api/reports/summary', route => route.fulfill({ status: 503,
    contentType: 'application/json', body: JSON.stringify({ error: 'Panel <bakım> & tekrar' }) }));
  await login(page);
  const host = page.locator('#view-dashboard');
  await expect(host.getByRole('alert')).toContainText('Panel <bakım> & tekrar');
  await page.unroute('**/api/reports/summary');
  await host.getByRole('button', { name: 'Yeniden Dene' }).click();
  await expect(host.locator('#dashRefresh')).toBeVisible();
});

test('owner follows an expired-stock shortage from dashboard to its actionable item', async ({ page }, testInfo) => {
  await login(page);
  const name = 'Readiness expired stock action';
  const item = await api(page, 'POST', '/items', { name, minStock: 2 });
  await api(page, 'POST', '/stock/move', { itemId: item.id, type: 'in', qty: 10, unitCost: 10, expiryDate: '2020-01-01' });
  await page.evaluate('Chart.defaults.animation = false');
  await page.locator('#dashRefresh').click();
  const signal = page.locator('#view-dashboard table tr').filter({ has: page.getByRole('button', { name, exact: true }) });
  await expect(signal).toContainText('Fiziksel: 10');
  await page.screenshot({ path: testInfo.outputPath('owner-dashboard.png'), fullPage: true });
  await signal.getByRole('button', { name, exact: true }).click();
  const row = page.locator('#view-items table tbody tr').filter({ hasText: name });
  await expect(row).toContainText('Stok bitti');
  await expect(row).toContainText('Fiziksel: 10');
  await page.screenshot({ path: testInfo.outputPath('owner-shortage-action.png'), fullPage: true });
});
