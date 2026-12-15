const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const root = path.resolve(__dirname, '../..');
const files = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], { cwd: root, encoding: 'utf8' })
  .trim().split(/\r?\n/).filter(file => /^(server|frontend-react|public\/js|test|scripts|windows)\//.test(file) && /\.(js|jsx|cjs|ps1|cmd|ts)$/.test(file));
const records = [...new Set(files)].sort().map(file => {
  const content = fs.readFileSync(path.join(root, file));
  return { file, lines: content.toString('utf8').split('\n').length,
    sha256: crypto.createHash('sha256').update(content).digest('hex') };
});
const result = { version: require('../../package.json').version,
  baselineCommit: execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim(),
  meaning: 'Source inventory and final content identity; not proof of a manual review of every line.',
  fileCount: records.length, lineCount: records.reduce((sum, file) => sum + file.lines, 0), files: records };
const target = path.join(root, '.ai-team/evidence/inventory-2026-12-15.json');
fs.mkdirSync(path.dirname(target), { recursive: true });
fs.writeFileSync(target, JSON.stringify(result, null, 2) + '\n');
console.log(JSON.stringify({ fileCount: result.fileCount, lineCount: result.lineCount, evidence: target }));
