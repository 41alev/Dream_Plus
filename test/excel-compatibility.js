const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ExcelJS = require('exceljs');
const { createSandbox } = require('./helpers/sandbox');

async function main() {
  const sandbox = createSandbox();
  try {
    // Exercise the CommonJS archiver API used by ExcelJS, not just in-memory XLSX.
    const file = path.join(sandbox.dir, 'Türkçe maliyet.xlsx');
    const writer = new ExcelJS.stream.xlsx.WorkbookWriter({ filename: file, useStyles: true, useSharedStrings: true });
    const sheet = writer.addWorksheet('Üretim & Maliyet');
    sheet.addRow(['Ürün', 'Miktar', 'Birim fiyat']).commit();
    sheet.addRow(['İğne — ölçüm', 2, 10.25]).commit();
    await writer.commit();
    const read = new ExcelJS.Workbook();
    await read.xlsx.readFile(file);
    const values = read.worksheets[0].getRow(2).values;
    assert(Array.isArray(values));
    assert.deepEqual(values.slice(1), ['İğne — ölçüm', 2, 10.25]);
    console.log('PASS streaming XLSX export and readback preserve Turkish text and numbers');

    const excelRoot = path.dirname(require.resolve('exceljs/package.json'));
    const unzip = require(require.resolve('unzipper', { paths: [excelRoot] }));
    const JSZip = require(require.resolve('jszip', { paths: [excelRoot] }));
    const zip = new JSZip();
    zip.file('../extract-evil/escaped.txt', 'Synthetic regression marker', { createFolders: false });
    zip.file('safe.txt', 'Valid entry');
    const buffer = await zip.generateAsync({ type: 'nodebuffer' });
    const archive = await unzip.Open.buffer(buffer);
    await archive.extract({ path: path.join(sandbox.dir, 'extract') });
    assert.equal(fs.existsSync(path.join(sandbox.dir, 'extract-evil/escaped.txt')), false);
    assert.equal(fs.readFileSync(path.join(sandbox.dir, 'extract/safe.txt'), 'utf8'), 'Valid entry');
    console.log('PASS archive sibling-prefix traversal cannot write outside the extraction directory');

    const archiverRoot = path.dirname(require.resolve('archiver', { paths: [excelRoot] }));
    const utilsRoot = path.dirname(require.resolve('archiver-utils', { paths: [archiverRoot] }));
    const glob = require(require.resolve('glob', { paths: [utilsRoot] }));
    const braceRoot = path.join(sandbox.dir, '{bir,iki}');
    fs.mkdirSync(braceRoot);
    fs.writeFileSync(path.join(braceRoot, 'skip.log'), 'Synthetic excluded file');
    fs.writeFileSync(path.join(braceRoot, 'keep.txt'), 'Kept file');
    assert.deepEqual(glob.globSync('**/*', { cwd: braceRoot, root: braceRoot, ignore: ['/skip.log'], nodir: true }), ['keep.txt']);
    console.log('PASS absolute ignore still works when the directory contains braces');
  } finally { sandbox.cleanup(); }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
