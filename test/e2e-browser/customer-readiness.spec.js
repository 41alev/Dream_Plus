/* global window */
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

test('owner opens the overdue order list directly from the dashboard', async ({ page }) => {
  await login(page, 'mudur', 'Mudur123!');
  const expected = await api(page, 'GET', '/purchasing/orders?attention=overdue');
  const summary = await api(page, 'GET', '/reports/summary');
  expect(expected.total).toBeGreaterThan(0);
  expect(expected.total).toBe(summary.overduePOCount);
  await page.locator('#view-dashboard [data-dash-intent*="overdue"]').click();
  await expect(page.locator('#purchAttention')).toHaveValue('overdue');
  await expect(page.locator('#purchBody [data-open]')).toHaveCount(expected.data.length);
  await page.locator('#purchAttention').selectOption('approval');
  const approval = await api(page, 'GET', '/purchasing/orders?attention=approval');
  expect(approval.total).toBe(summary.pendingApprovalCount);
  await expect(page.locator('#purchBody [data-open]')).toHaveCount(approval.data.length);
});

test('a cancelled purchase order cannot return to the approval queue', async ({ page }) => {
  await login(page);
  const [supplier] = (await api(page, 'GET', '/purchasing/suppliers?pageSize=1')).data;
  const [item] = (await api(page, 'GET', '/items?pageSize=1')).data;
  const order = await api(page, 'POST', '/purchasing/orders', {
    supplierId: supplier.id, items: [{ itemId: item.id, qty: 10, price: 100000 }]
  });
  expect(order.status).toBe('pending_approval');
  await api(page, 'POST', `/purchasing/orders/${order.id}/cancel`, { reason: 'Test siparişinden vazgeçildi' });
  const token = await page.evaluate(() => localStorage.getItem('dt_token'));
  const result = await page.request.post(`/api/purchasing/orders/${order.id}/approve`, {
    headers: { Authorization: 'Bearer ' + token }
  });
  expect(result.status()).toBe(409);
  const detail = await api(page, 'GET', '/purchasing/orders/' + order.id);
  expect(detail.status).toBe('cancelled');
  const queue = await api(page, 'GET', '/purchasing/orders?attention=approval&pageSize=500');
  expect(queue.data.some(row => row.id === order.id)).toBe(false);
});

test('operator can finish the actual quantity when stock is below the original plan', async ({ page }) => {
  await login(page);
  const raw = await api(page, 'POST', '/items', { name: 'Partial production raw', openingQty: 4, openingUnitCost: 10 });
  const product = await api(page, 'POST', '/items', { name: 'Partial production output', itemType: 'finished',
    bom: [{ componentItemId: raw.id, qtyPerUnit: 2 }] });
  const order = await api(page, 'POST', '/production', { itemId: product.id, qty: 4 });
  const warehouses = await api(page, 'GET', '/warehouses');
  const other = warehouses.find(w => w.id !== order.warehouseId);
  const preview = await api(page, 'GET', `/production/requirements-preview?itemId=${product.id}&qty=2&warehouseId=${other.id}`);
  expect(preview[0].available).toBe(0);

  await page.evaluate(async () => {
    const client = window.eval('Api');
    await client.logout();
    client.clearSession();
  });
  await login(page, 'operator', 'Operator123!');
  await goToView(page, 'production');
  await page.locator(`[data-complete="${order.id}"]`).click();
  await expect(page.locator('#coGo')).toBeDisabled();
  await page.locator('#coProd').fill('2');
  await expect(page.locator('#coGo')).toBeEnabled();
  await page.locator('#coScrap').fill('1');
  await expect(page.locator('#coGo')).toBeDisabled();
  await page.locator('#coScrap').fill('0');
  await page.locator('#coGo').click();
  await expect(page.locator('#modalOverlay')).toBeHidden();
  const stored = await api(page, 'GET', '/production/' + order.id);
  expect(stored).toMatchObject({ producedQty: 2, materialCost: 40 });
});

test('first-run customer opens import and can recover a purchasing setup failure', async ({ page }) => {
  await page.route('**/api/reports/summary', async route => {
    const original = await route.fetch();
    await route.fulfill({ response: original, json: { ...await original.json(), statusBreakdown: [],
      categoryValue: [], lowStockList: [], expiringList: [] } });
  });
  await page.route('**/api/reports/trends?*', route => route.fulfill({ json: { periods: [], stockInValue: [], stockOutValue: [] } }));
  await login(page);
  await page.getByRole('button', { name: 'Veri aktarımı', exact: true }).click();
  await expect(page.locator('#view-admin [role="tab"][aria-selected="true"]')).toHaveText('Veri Aktarımı');
  await page.route('**/api/warehouses', route => route.fulfill({ status: 503, json: { error: 'Warehouse unavailable' } }));
  await page.locator('.nav-tab[data-view="purchasing"]').click();
  const error = page.locator('#view-purchasing').getByRole('alert');
  await expect(error).toContainText('Warehouse unavailable');
  await page.unroute('**/api/warehouses');
  await error.getByRole('button', { name: 'Yeniden Dene' }).click();
  await expect(page.locator('#purchAttention')).toBeVisible();
});

test('clearing a saved count removes the quantity without turning it into zero', async ({ page }) => {
  await login(page);
  const count = await api(page, 'POST', '/stock/counts', {});
  const detail = await api(page, 'GET', '/stock/counts/' + count.id);
  const line = detail.lines[0];
  await api(page, 'PUT', `/stock/counts/${count.id}/lines`, { lines: [{ id: line.id, countedQty: 0 }] });
  await goToView(page, 'counts');
  await page.locator(`#view-counts [data-open="${count.id}"]`).click();
  const qty = page.locator(`.cnt-q[data-id="${line.id}"]`);
  await expect(qty).toHaveValue('0');
  await qty.fill('');
  await page.locator('#cntSave').click();
  await expect(page.locator('#modalOverlay')).toBeHidden();
  const saved = await api(page, 'GET', '/stock/counts/' + count.id);
  expect(saved.status).toBe('open');
  expect(saved.lines.find(row => row.id === line.id)).toMatchObject({ countedQty: null, difference: null });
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
