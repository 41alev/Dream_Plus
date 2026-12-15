const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
assert(process.env.BASE && process.env.DATA_DIR && fs.existsSync(path.join(process.env.DATA_DIR, '.test-owner')),
  'Run node test/run-all.js customer-readiness');
const db = require('../server/db');
let token;
async function api(method, route, body) {
  const r = await fetch(process.env.BASE + '/api' + route, { method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  return { status: r.status, data: r.status === 204 ? null : await r.json() };
}
async function ok(method, route, body) {
  const r = await api(method, route, body);
  assert(r.status >= 200 && r.status < 300, `${route}: ${r.status} ${JSON.stringify(r.data)}`);
  return r.data;
}
async function reversalCollision(kind) {
  let invoice;
  if (kind === 'sales') {
    const customer = db.prepare('SELECT id FROM customers LIMIT 1').get();
    invoice = await ok('POST', '/sales/invoices', { customerId: customer.id, amount: 100 });
  } else {
    const supplier = db.prepare('SELECT id FROM suppliers WHERE is_approved=1 LIMIT 1').get();
    const item = db.prepare('SELECT id FROM items WHERE is_active=1 AND deleted_at IS NULL LIMIT 1').get();
    const warehouse = db.prepare('SELECT id FROM warehouses WHERE is_active=1 LIMIT 1').get();
    const po = await ok('POST', '/purchasing/orders', { supplierId: supplier.id, warehouseId: warehouse.id, items: [{ itemId: item.id, qty: 10, price: 10 }] });
    const detail = await ok('GET', '/purchasing/orders/' + po.id);
    await ok('POST', `/purchasing/orders/${po.id}/receipts`, { lines: [{ poItemId: detail.items[0].id, qty: 10 }] });
    invoice = await ok('POST', '/purchasing/invoices', { invoiceNo: 'READINESS-REVERSAL', poId: po.id, amount: 100 });
    await ok('POST', `/purchasing/invoices/${invoice.id}/approve`, {});
  }
  const base = `/${kind}/invoices/${invoice.id}/payments`;
  const a = await ok('POST', base, { amount: 20 });
  const b = await ok('POST', base, { amount: 30 });
  const input = { reason: 'Yanlış banka hareketi düzeltmesi', requestKey: kind + '-readiness-reversal' };
  await ok('POST', `${base}/${a.paymentId}/reverse`, input);
  assert.equal((await ok('POST', `${base}/${a.paymentId}/reverse`, input)).duplicate, true);
  const table = kind === 'sales' ? 'customer' : 'supplier';
  const before = db.prepare(`SELECT * FROM ${table}_invoice_payment_reversals ORDER BY id`).all();
  const conflict = await api('POST', `${base}/${b.paymentId}/reverse`, input);
  assert.equal(conflict.status, 409, 'a key belonging to a different payment must not report success');
  assert.deepEqual(db.prepare(`SELECT * FROM ${table}_invoice_payment_reversals ORDER BY id`).all(), before);
  const fresh = await ok('POST', `${base}/${b.paymentId}/reverse`, { ...input, requestKey: input.requestKey + '-other' });
  assert(fresh.reversalId);
}
async function countCost() {
  const item = await ok('POST', '/items', { name: 'Readiness count valuation', openingQty: 10, openingUnitCost: 10 });
  const inbound = await ok('POST', '/stock/move', { itemId: item.id, type: 'in', qty: 10, unitCost: 30 });
  assert.equal(db.prepare('SELECT avg_cost FROM items WHERE id=?').get(item.id).avg_cost, 20);
  const count = await ok('POST', '/stock/counts', {});
  const line = db.prepare('SELECT id FROM stock_count_lines WHERE count_id=? AND lot_id=?').get(count.id, inbound.lotId);
  await ok('PUT', `/stock/counts/${count.id}/lines`, { lines: [{ id: line.id, countedQty: 0 }] });
  await ok('POST', `/stock/counts/${count.id}/approve`, {});
  assert.deepEqual(db.prepare('SELECT qty_cache,avg_cost FROM items WHERE id=?').get(item.id), { qty_cache: 10, avg_cost: 10 });
  assert.equal((await api('POST', `/stock/counts/${count.id}/approve`, {})).status, 409);
}
async function invalidStock() {
  const item = db.prepare('SELECT id FROM items LIMIT 1').get();
  const lot = db.prepare('SELECT * FROM stock_lots WHERE qty>0 LIMIT 1').get();
  const stock = require('../server/services/stock');
  const before = db.prepare('SELECT * FROM stock_lots WHERE id=?').get(lot.id);
  for (const qty of [-1, NaN, Infinity]) {
    assert.throws(() => db.txImmediate(() => stock.adjustLot({ lotId: lot.id, newQty: qty, reason: 'Invalid input' })));
    assert.deepEqual(db.prepare('SELECT * FROM stock_lots WHERE id=?').get(lot.id), before);
  }
  assert.throws(() => db.txImmediate(() => stock.receiveLot({ itemId: item.id, warehouseId: lot.warehouse_id, qty: Infinity })));
}
async function executiveSignals() {
  const item = await ok('POST', '/items', { name: 'Readiness expired physical stock', minStock: 2, openingQty: 10, openingUnitCost: 10 });
  db.prepare("UPDATE stock_lots SET expiry_date='2020-01-01' WHERE item_id=?").run(item.id);
  const summary = await ok('GET', '/reports/summary');
  const risk = summary.lowStockList.find(row => row.id === item.id);
  assert(risk, 'expired physical stock must not conceal a shortage on the executive dashboard');
  assert.equal(risk.qty, 0);
  assert.equal(risk.physicalQty, 10);
  const filtered = await ok('GET', '/items?lowStock=true&pageSize=300');
  assert(filtered.data.some(row => row.id === item.id), 'dashboard drill-down must include the same shortage');
  await ok('POST', '/notifications/scan', {});
  const alert = db.prepare("SELECT severity,body FROM notifications WHERE rule_type='low_stock' AND ref_id=?").get(item.id);
  assert.equal(alert?.severity, 'critical');
  assert.match(alert.body, /Mevcut 0 /);
}
async function purchaseCurrencySignal() {
  const before = await ok('GET', '/reports/summary');
  const supplier = db.prepare('SELECT id FROM suppliers WHERE is_approved=1 LIMIT 1').get();
  const item = db.prepare('SELECT id FROM items WHERE is_active=1 AND deleted_at IS NULL LIMIT 1').get();
  const po = await ok('POST', '/purchasing/orders', { supplierId: supplier.id, currency: 'USD',
    items: [{ itemId: item.id, qty: 2, price: 100, currency: 'TRY' }] });
  db.prepare("UPDATE purchase_orders SET status='approved',approval_status='approved' WHERE id=?").run(po.id);
  const after = await ok('GET', '/reports/summary');
  assert.equal(after.pendingPOTotalTRY - before.pendingPOTotalTRY, 200, 'TRY line must not be multiplied by the USD header rate');
  db.prepare('UPDATE po_items SET fx_rate=NULL WHERE po_id=?').run(po.id);
  const unknown = await ok('GET', '/reports/summary');
  assert.equal(unknown.pendingPOUnpricedLineCount, before.pendingPOUnpricedLineCount + 1,
    'a missing historical rate must be visible as an incomplete total');
}
async function futureExpiryPlanning() {
  const { today, addDays } = require('../server/lib/dates');
  const customer = db.prepare('SELECT id FROM customers LIMIT 1').get();
  const item = await ok('POST', '/items', { name: 'Readiness dated inventory', procurementType: 'buy' });
  await ok('POST', '/stock/move', { itemId: item.id, type: 'in', qty: 5, unitCost: 1, expiryDate: addDays(today(), 5) });
  await ok('POST', '/stock/move', { itemId: item.id, type: 'in', qty: 5, unitCost: 1, expiryDate: addDays(today(), 30) });
  await ok('POST', '/sales/orders', { customerId: customer.id, promisedDate: addDays(today(), 20),
    lines: [{ itemId: item.id, qty: 8, price: 1 }] });
  const first = await ok('POST', '/planning/mrp/run', { horizonDays: 60 });
  assert.equal(first.suggestions.find(s => s.itemId === item.id)?.suggestedQty, 3,
    'stock expiring before demand is not usable supply');
  await ok('POST', '/sales/orders', { customerId: customer.id, promisedDate: addDays(today(), 2),
    lines: [{ itemId: item.id, qty: 5, price: 1 }] });
  const second = await ok('POST', '/planning/mrp/run', { horizonDays: 60 });
  const suggestions = second.suggestions.filter(s => s.itemId === item.id);
  assert.equal(suggestions.length, 1);
  assert.equal(suggestions[0].suggestedQty, 3,
    'FEFO stock consumed for earlier demand must not be lost again when its expiry passes');
}
async function paginationBoundaries() {
  for (const query of ['page=1.5', 'pageSize=2.5', 'page=Infinity', 'page=9007199254740991', 'pageSize=oops']) {
    const result = await api('GET', '/stock/counts?' + query);
    assert.equal(result.status, 422, query + ' must be rejected as invalid input, not become a database error');
  }
  const result = await ok('GET', '/stock/counts?page=1&pageSize=2');
  assert.equal(result.page, 1);
  assert.equal(result.pageSize, 2);
}
async function main() {
  token = (await ok('POST', '/auth/login', { username: 'admin', password: 'Admin123!' })).token;
  let failed = 0;
  /** @type {[string, () => Promise<void>][]} */
  const cases = [
    ['customer reversal key collision', () => reversalCollision('sales')],
    ['supplier reversal key collision', () => reversalCollision('purchasing')],
    ['count correction updates valuation', countCost],
    ['stock service rejects invalid quantities atomically', invalidStock],
    ['executive shortage signals use usable stock', executiveSignals],
    ['executive purchase commitment uses line FX', purchaseCurrencySignal],
    ['MRP checks expiry at demand date and retains earlier FEFO consumption', futureExpiryPlanning],
    ['pagination rejects invalid boundaries', paginationBoundaries]
  ];
  for (const [name, run] of cases) {
    try { await run(); console.log('PASS ' + name); }
    catch (error) { failed++; console.error('FAIL ' + name, error.message); }
  }
  assert.equal(failed, 0, `${failed} customer readiness checks failed`);
}
main().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => db.close());
