const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { spawn } = require('node:child_process');
const { createSandbox } = require('./helpers/sandbox');

async function main() {
  const sandbox = createSandbox();
  fs.mkdirSync(path.join(sandbox.dir, 'windows'));
  fs.copyFileSync(path.join(__dirname, '../windows/installer-helper.js'), path.join(sandbox.dir, 'windows/installer-helper.js'));
  fs.copyFileSync(path.join(__dirname, '../package.json'), path.join(sandbox.dir, 'package.json'));
  let failed = 0;
  /** @type {[string, (req: import('node:http').IncomingMessage, res: import('node:http').ServerResponse) => void, number][]} */
  const cases = [
    ['unrelated HTTP 200 is rejected', (_req, res) => res.end('<html>Another application</html>'), 1],
    ['unhealthy JSON is rejected', (_req, res) => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify({ status: 'error' })); }, 1],
    ['a response that never finishes cannot exceed the deadline', (_req, _res) => {}, 1],
    ['a healthy current application is accepted', (_req, res) => {
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ status: 'ok', db: 'connected', pendingMigrations: 0, version: require('../package.json').version }));
    }, 0]
  ];
  try {
    for (const [name, handler, expected] of cases) {
      const server = http.createServer(handler);
      await new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(undefined)));
      const address = server.address();
      assert(address && typeof address === 'object');
      const start = Date.now();
      const proc = spawn(process.execPath, [path.join(sandbox.dir, 'windows/installer-helper.js'), 'wait-health',
        '--port', String(address.port), '--timeout', '1'], {
        cwd: sandbox.dir, env: { ...sandbox.env, NODE_PATH: path.join(__dirname, '../node_modules') }, stdio: 'ignore'
      });
      let timedOut = false;
      try {
        const code = await new Promise((resolve, reject) => {
          const timer = setTimeout(() => { timedOut = true; proc.kill(); }, 4000);
          proc.once('error', error => { clearTimeout(timer); reject(error); });
          proc.once('exit', result => { clearTimeout(timer); resolve(result); });
        });
        assert.equal(timedOut, false, 'helper exceeded its bounded deadline');
        assert.equal(code, expected);
        assert(Date.now() - start < 4000);
        console.log('PASS ' + name);
      } catch (error) { failed++; console.error('FAIL ' + name, error.message); }
      finally {
        server.closeAllConnections();
        await new Promise(resolve => server.close(() => resolve(undefined)));
      }
    }
  } finally { sandbox.cleanup(); }
  assert.equal(failed, 0, `${failed} installer health checks failed`);
}
main().catch(error => { console.error(error); process.exitCode = 1; });
