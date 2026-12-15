const assert = require('node:assert/strict');
const { spawn, execFileSync } = require('node:child_process');
const path = require('node:path');
const { createSandbox } = require('./helpers/sandbox');

async function main() {
  const sandbox = createSandbox();
  const proc = spawn(process.execPath, ['-e', `
    const NativeDate = Date;
    const clock = NativeDate.parse('2027-01-01T21:30:00Z');
    global.Date = class extends NativeDate {
      constructor(...args) { super(...(args.length ? args : [clock])); }
      static now() { return clock; }
    };
    require('./server/index.js');
  `], { cwd: path.join(__dirname, '..'), env: { ...sandbox.env, TZ: 'Europe/Istanbul' }, stdio: ['ignore', 'pipe', 'pipe', 'ipc'] });
  let output = '';
  proc.stdout.on('data', d => { output += d; });
  proc.stderr.on('data', d => { output += d; });
  try {
    const port = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Test server startup timed out: ' + output.slice(-500))), 20000);
      proc.once('error', error => { clearTimeout(timer); reject(error); });
      proc.once('exit', code => { clearTimeout(timer); reject(new Error('Test server exited: ' + code + output.slice(-500))); });
      proc.on('message', m => {
        if (m && typeof m === 'object' && 'type' in m && m.type === 'listening' && 'port' in m) {
          clearTimeout(timer); resolve(m.port);
        }
      });
    });
    let token;
    async function api(method, route, body) {
      const r = await fetch(`http://127.0.0.1:${port}/api` + route, { method,
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
      const data = await r.json();
      assert(r.ok, `${route}: ${r.status} ${JSON.stringify(data)}`);
      return data;
    }
    token = (await api('POST', '/auth/login', { username: 'admin', password: 'Admin123!' })).token;
    const customer = await api('POST', '/sales/customers', { name: 'Midnight date customer', paymentTermsDays: 5 });
    const supplier = await api('POST', '/purchasing/suppliers', { name: 'Midnight supplier' });
    const item = await api('POST', '/items', { name: 'Midnight item', openingQty: 10 });
    let failures = 0;
    const check = (name, actual, expected) => {
      try { assert.equal(actual, expected); console.log('PASS ' + name); }
      catch (error) { failures++; console.error('FAIL ' + name, error.message); }
    };
    const order = await api('POST', '/sales/orders', { customerId: customer.id, lines: [{ itemId: item.id, qty: 1, price: 10 }] });
    check('sales order uses local day after midnight', (await api('GET', '/sales/orders/' + order.id)).date, '2027-01-02');
    const po = await api('POST', '/purchasing/orders', { supplierId: supplier.id, items: [{ itemId: item.id, qty: 1, price: 10 }] });
    check('purchase order uses local day after midnight', (await api('GET', '/purchasing/orders/' + po.id)).date, '2027-01-02');
    const shipment = await api('POST', '/sales/shipments', { customerId: customer.id, destination: 'Test', items: [{ itemId: item.id, qty: 1 }] });
    check('shipment uses local day after midnight', (await api('GET', '/sales/shipments/' + shipment.id)).date, '2027-01-02');
    const invoice = await api('POST', '/sales/invoices', { customerId: customer.id, amount: 10 });
    const detail = await api('GET', '/sales/invoices/' + invoice.id);
    check('invoice uses local day after midnight', detail.invoiceDate, '2027-01-02');
    check('invoice due day follows local calendar', detail.dueDate, '2027-01-07');
    const calendar = JSON.parse(execFileSync(process.execPath, ['-e', `
      const {addDays}=require('./server/lib/dates');
      console.log(JSON.stringify([addDays('2026-11-01',1),addDays('2026-03-09',-1)]));
    `], { cwd: path.join(__dirname, '..'), env: { ...sandbox.env, TZ: 'America/New_York' }, encoding: 'utf8' }));
    check('fall calendar day is not repeated by DST', calendar[0], '2026-11-02');
    check('spring calendar subtraction preserves the date', calendar[1], '2026-03-08');
    assert.equal(failures, 0, `${failures} business date checks failed`);
  } finally {
    if (proc.exitCode === null && proc.signalCode === null) {
      await new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('Test server did not stop; temporary data retained')), 15000);
        proc.once('exit', () => { clearTimeout(timer); resolve(undefined); });
        proc.kill();
      });
    }
    sandbox.cleanup();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
