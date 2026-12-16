const { test, expect } = require('@playwright/test');
const { login } = require('./helpers');

async function navigateMobile(page, view) {
  await page.locator('#mobileMenuToggle').click();
  await page.locator(`.nav-tab[data-view="${view}"]`).click();
  await expect(page.locator(`#view-${view}.active .topbar`)).toBeVisible();
}

async function api(page, method, path, data) {
  const token = await page.evaluate(() => localStorage.getItem('dt_token'));
  const response = await page.request.fetch('/api' + path, { method, data, headers: { Authorization: 'Bearer ' + token } });
  expect(response.ok(), path).toBeTruthy();
  return response.json();
}

test('operator scans a product, puts stock on hold, transfers part and records a count on mobile', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await login(page, 'operator', 'Operator123!');
  const [source, target] = await api(page, 'GET', '/warehouses');
  const barcode = '2900000000156';
  const item = await api(page, 'POST', '/items', { name: 'Operatör deneme ürünü', barcode, warehouseId: source.id, requiresIncomingInspection: true });
  await navigateMobile(page, 'items');
  await page.locator('#itScan').click();
  await page.locator('#scanInput').fill(barcode);
  const lookup = '**/api/items/barcode/' + barcode;
  await page.route(lookup, route => route.fulfill({ status: 503, json: { error: 'Barkod servisi geçici olarak kapalı' } }));
  await page.locator('#scanInput').press('Enter');
  await expect(page.getByRole('alert').filter({ hasText: 'Barkod servisi geçici olarak kapalı' })).toBeVisible();
  await expect(page.locator('#scanInput')).toHaveValue(barcode);
  await page.unroute(lookup);
  await page.locator('#scanInput').press('Enter');
  await expect(page.getByRole('heading', { name: item.name })).toBeVisible();
  await page.locator('#cardStockIn').click();
  await page.locator('#sQty').fill('5');
  await page.locator('#sLot').fill('OP-MOBIL-LOT');
  await expect(page.locator('#sQuar')).toBeChecked();
  await page.locator('#sGo').click();
  await expect(page.getByRole('dialog')).toBeHidden();
  const { data: [lot] } = await api(page, 'GET', `/stock/lots?itemId=${item.id}`);
  expect(lot).toMatchObject({ warehouseId: source.id, qty: 5, status: 'quarantine' });
  await navigateMobile(page, 'lots');
  await page.locator('#lqS').fill('OP-MOBIL-LOT');
  await page.locator(`[data-transfer="${lot.id}"]`).click();
  await expect(page.locator('#tWh')).toHaveValue('');
  await expect(page.locator('#tQty')).toHaveValue('');
  await page.locator('#tWh').selectOption(String(target.id));
  await page.locator('#tQty').fill('6');
  await page.locator('#tGo').click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.locator('#tQty').fill('2');
  await page.locator('#tGo').click();
  await expect(page.getByRole('dialog')).toBeHidden();
  const transferred = await api(page, 'GET', `/stock/lots?itemId=${item.id}`);
  expect(transferred.data).toEqual(expect.arrayContaining([
    expect.objectContaining({ warehouseId: source.id, qty: 3, status: 'quarantine' }),
    expect.objectContaining({ warehouseId: target.id, qty: 2, status: 'quarantine' })
  ]));
  await page.locator(`[data-trace="${lot.id}"]`).click();
  await expect(page.getByRole('dialog')).toContainText('OP-MOBIL-LOT');
  await page.keyboard.press('Escape');
  await navigateMobile(page, 'counts');
  await page.getByRole('button', { name: 'Yeni Sayım' }).click();
  await page.locator('#nWh').selectOption(String(source.id));
  const created = page.waitForResponse(response => response.url().endsWith('/api/stock/counts') && response.request().method() === 'POST');
  await page.locator('#nGo').click();
  const { id } = await (await created).json();
  await page.locator('#cntSearch').fill('OP-MOBIL-LOT');
  const row = page.locator('#cntBody tr').filter({ hasText: 'OP-MOBIL-LOT' });
  await expect(row).toBeVisible();
  expect(await page.locator('#cntBody').evaluate(el => el.closest('.table-wrap').scrollWidth - el.closest('.table-wrap').clientWidth)).toBeLessThanOrEqual(1);
  await expect(page.locator('#cntBody tr:visible')).toHaveCount(1);
  await row.locator('.cnt-q').fill('2');
  await row.locator('.cnt-r').fill('Fiziksel sayım');
  await page.locator('#cntSearch').fill('eşleşme yok');
  await expect(row).toBeHidden();
  await page.locator('#cntSave').click();
  await expect(page.getByRole('dialog')).toBeHidden();
  const count = await api(page, 'GET', '/stock/counts/' + id);
  expect(count.lines.find(line => line.lotNo === 'OP-MOBIL-LOT')).toMatchObject({ countedQty: 2, reason: 'Fiziksel sayım' });
});

test('operator lot filter treats the expiry date itself as usable', async ({ page }) => {
  await login(page, 'operator', 'Operator123!');
  const [warehouse] = await api(page, 'GET', '/warehouses');
  const item = await api(page, 'POST', '/items', { name: 'Son kullanma kontrol ürünü', warehouseId: warehouse.id });
  const today = await page.evaluate('UI.today()');
  for (const [lotNo, expiryDate] of [['OP-EXP-TODAY', today], ['OP-EXP-PAST', '2020-01-01']]) {
    await api(page, 'POST', '/stock/move', { itemId: item.id, type: 'in', qty: 1, lotNo, expiryDate });
  }
  await page.locator('.nav-tab[data-view="lots"]').click();
  await page.locator('#lqS').fill('OP-EXP-');
  const row = page.getByRole('row').filter({ hasText: 'OP-EXP-TODAY' });
  await expect(row.locator('.badge.warn')).toContainText('0 gün');
  await page.locator('#lExp').selectOption('-1');
  await expect(page.getByRole('row').filter({ hasText: 'OP-EXP-PAST' })).toBeVisible();
  await expect(row).toHaveCount(0);
});
