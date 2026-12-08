/* eslint-disable @typescript-eslint/no-require-imports */
const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const ts = require('typescript');

require.extensions['.ts'] = (module, file) => {
  const { outputText } = ts.transpileModule(readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
    fileName: file,
  });
  module._compile(outputText, file);
};

const { DEFAULT_STOCK_ITEMS_ALL: items, DEFAULT_STOCK_MOVEMENTS: movements } = require('../lib/stock.ts');
const report = () => require('../lib/stock-period-report.ts');

 test('WEEK_OUT uses cooking dates and includes the Monday issue received on Sunday', () => {
  const { getStockPeriodRange, buildDailyStockReports } = report();
  const range = getStockPeriodRange('WEEK_OUT', '2026-11-16');
  assert.deepEqual(range, { start: '2026-11-16', end: '2026-11-22' });
  const days = buildDailyStockReports(items, movements, range);
  assert.deepEqual(days.map(({ date, rows, portions }) => [date, rows.length, portions]), [
    ['2026-11-16', 16, 1553], ['2026-11-17', 18, 1541], ['2026-11-18', 21, 1541],
    ['2026-11-19', 18, 1541], ['2026-11-20', 18, 1541],
  ]);
  assert.ok(days[1].context.some(note => note.includes('1.541 Porsi MBG')));
  assert.ok(days[1].context.every(note => !note.includes('1.553 Porsi MBG')));
  const last = days.at(-1);
  assert.match(last.number, /\/2026\/20261120$/);
  assert.ok(last.rows.some(row => /Maizena/i.test(row.name) && row.qty === 5 && row.uom === 'KG'));
  assert.equal(last.totals.find(total => total.uom === 'L').qty, 64);
  assert.equal(last.totals.find(total => total.uom === 'PAPAN').qty, 80);
  assert.ok(last.context.some(note => note.includes('INFERENSI')));
});

 test('MONTH_OUT covers the whole selected month and no empty dates', () => {
  const { getStockPeriodRange, buildDailyStockReports } = report();
  const range = getStockPeriodRange('MONTH_OUT', '2026-11-20');
  assert.deepEqual(range, { start: '2026-11-01', end: '2026-11-30' });
  const days = buildDailyStockReports(items, movements, range);
  assert.equal(days.length, 21);
  assert.equal(days.reduce((count, day) => count + day.rows.length, 0), 399);
  const { getProductionPortionCount } = require('../lib/data.ts');
  assert.equal(getProductionPortionCount('2026-11-16'), 1553);
  assert.equal(getProductionPortionCount('2026-11-17'), 1541);
  assert.equal(getProductionPortionCount('2026-11-20'), 1541);
  assert.equal(days[0].date, '2026-11-02');
  assert.equal(days.at(-1).date, '2026-11-30');
  assert.deepEqual(buildDailyStockReports(items, movements, getStockPeriodRange('MONTH_OUT', '2028-02-18')), []);
  assert.deepEqual(getStockPeriodRange('MONTH_OUT', '2028-02-18'), { start: '2028-02-01', end: '2028-02-29' });
  assert.deepEqual(getStockPeriodRange('WEEK_OUT', '2026-12-28'), { start: '2026-12-28', end: '2027-01-03' });
  for (const invalid of ['', '2026-02-29', '2026-13-01']) {
    assert.equal(getStockPeriodRange('MONTH_OUT', invalid), null);
  }
});

 test('an ingredient used on different dates keeps its individual OUT amounts', () => {
  const { getStockPeriodRange, buildDailyStockReports } = report();
  const item = { ...items[0], usedStock: 11, initialStock: 99, lastUsageDate: '2026-12-02' };
  const fallback = { ...items[1], usedStock: 2.5, initialStock: 40, lastUsageDate: '2026-12-01' };
  const event = { ...movements[0], itemId: item.id, itemName: item.name };
  const days = buildDailyStockReports([item, fallback], [
    { ...event, id: 'a', date: '2026-11-30', qty: 4, type: 'OUT' },
    { ...event, id: 'b', date: '2026-12-02', qty: 7, type: 'OUT' },
    { ...event, id: 'c', date: '2026-12-01', qty: 99, type: 'IN' },
    { ...event, id: 'd', date: '2026-12-01', qty: 99, type: 'ADJUST' },
  ], getStockPeriodRange('WEEK_OUT', '2026-11-30'));
  assert.deepEqual(days.map(day => [day.date, day.rows.map(row => row.qty)]), [
    ['2026-11-30', [4]], ['2026-12-01', [2.5]], ['2026-12-02', [7]],
  ]);
});

 test('legacy OUT movement notes from Nov 17 onward migrate to the 1,541 actual production count', () => {
  const { DEFAULT_STOCK_MOVEMENTS, loadMovementsFromStorage, ARSIP_STOCK_MOVEMENTS_KEY, LEGACY_ARSIP_STOCK_MOVEMENTS_KEY } = require('../lib/stock.ts');
  const legacy = { ...DEFAULT_STOCK_MOVEMENTS.find(m => m.reference === 'BOM-MSK-20261117'), notes: 'Batch 12: Pemakaian masak 1.553 Porsi MBG tgl 17 Nov 2026' };
  const before = global.localStorage;
  const beforeWindow = global.window;
  let saved = '';
  global.window = {};
  global.localStorage = {
    getItem: key => key === LEGACY_ARSIP_STOCK_MOVEMENTS_KEY ? JSON.stringify([legacy]) : null,
    setItem: (key, value) => { if (key === ARSIP_STOCK_MOVEMENTS_KEY) saved = value; },
  };
  try {
    const movements = loadMovementsFromStorage();
    assert.ok(movements.find(m => m.id === legacy.id).notes.startsWith('Batch 12: Pemakaian masak 1.541 Porsi MBG tgl 17 Nov 2026'));
    assert.ok(JSON.parse(saved).some(m => m.id === legacy.id && m.notes.includes('1.541 Porsi')));
  } finally {
    if (before === undefined) delete global.localStorage;
    else global.localStorage = before;
    if (beforeWindow === undefined) delete global.window;
    else global.window = beforeWindow;
  }
});

test('the ZIP contains distinct one-page A4 PDFs with daily detail and all signers', async () => {
  const { getStockPeriodRange, buildDailyStockReports } = report();
  const { createStockPeriodZip } = require('../lib/stock-period-pdf.ts');
  const { unzipSync } = require('fflate');
  const logo = readFileSync('public/logo.png');
  const days = buildDailyStockReports(items, movements, getStockPeriodRange('MONTH_OUT', '2026-11-01'));
  const entries = unzipSync(await createStockPeriodZip(days, logo));
  assert.deepEqual(Object.keys(entries).map(name => name.endsWith('/') ? name.slice(0, -1) : name), days.map(day => `BA-BK-${day.date}.pdf`));
  for (const day of days) {
    const pdf = Buffer.from(entries[Object.keys(entries).find(name => name.replace(/\/$/, '') === `BA-BK-${day.date}.pdf`)]).toString('latin1');
    assert.match(pdf, /^%PDF-/);
    assert.equal((pdf.match(/\/Type \/Page\b/g) || []).length, 1);
    assert.match(pdf, /\/MediaBox \[0 0 595\.\d+ 841\.\d+\]/);
    assert.match(pdf, /\/Count 1/);
    assert.match(pdf, /stream\n[^]*?endstream/);
    const { mkdtempSync, writeFileSync, rmSync } = require('node:fs');
    const { join } = require('node:path');
    const { tmpdir } = require('node:os');
    const temp = mkdtempSync(join(tmpdir(), 'daily-report-pdf-'));
    try {
      const file = join(temp, `${day.date}.pdf`);
      writeFileSync(file, entries[Object.keys(entries).find(name => name.replace(/\/$/, '') === `BA-BK-${day.date}.pdf`)]);
      const { execFileSync } = require('node:child_process');
      const extracted = execFileSync('pdftotext', [file, '-'], { encoding: 'utf8' });
      assert.ok(extracted.includes(day.number));
      for (const signer of ['Andrie', 'Petugas Timbangan / Security', 'Security SPPG', 'Sintia Mariam, A.Md.Gz', 'Salsabiila Zainima, S.Ak', 'Dicky Yusuf Mulyadi, S.M.']) assert.ok(extracted.includes(signer));
      if (day.date === '2026-11-16') assert.match(extracted, /1[.,]553 porsi/i);
      if (day.date >= '2026-11-17') assert.match(extracted, /1[.,]541 porsi/i);
      if (day.date === '2026-11-20') { assert.match(extracted, /Maizena/i); assert.match(extracted, /INFERENSI/); }
    } finally { rmSync(temp, { recursive: true, force: true }); }
  }
});

test('WEEK_IN uses receiving dates and mirrors the OUT week shape', () => {
  const { getStockPeriodRange, buildDailyStockReports } = report();
  const range = getStockPeriodRange('WEEK_IN', '2026-11-16');
  assert.deepEqual(range, { start: '2026-11-16', end: '2026-11-22' });
  const days = buildDailyStockReports(items, movements, range, 'IN');
  assert.deepEqual(days.map(({ date, rows, portions }) => [date, rows.length, portions]), [
    ['2026-11-16', 18, 1553], ['2026-11-17', 21, 1541], ['2026-11-18', 18, 1541],
    ['2026-11-19', 18, 1541], ['2026-11-22', 20, 1541],
  ]);
  assert.equal(days.reduce((count, day) => count + day.rows.length, 0), 95);
  assert.match(days[0].number, /^BA-BM\/SPPG-SMG3\/BGN\/2026\/20261116$/);
  assert.ok(days[1].context.some(note => note.includes('Penerimaan bahan baku masuk')));
  assert.ok(days[1].context.some(note => note.includes('GRN-20261117-01')));
});

test('MONTH_IN covers the whole selected month with receiving dates only', () => {
  const { getStockPeriodRange, buildDailyStockReports } = report();
  const range = getStockPeriodRange('MONTH_IN', '2026-11-20');
  assert.deepEqual(range, { start: '2026-11-01', end: '2026-11-30' });
  const days = buildDailyStockReports(items, movements, range, 'IN');
  assert.equal(days.length, 22);
  assert.equal(days.reduce((count, day) => count + day.rows.length, 0), 416);
  assert.equal(days[0].date, '2026-11-01');
  assert.equal(days.at(-1).date, '2026-11-30');
  const batch20 = days.at(-3);
  assert.equal(batch20.rows.length, 17);
  assert.ok(batch20.rows.some(row => row.name === 'BERAS' && row.qty === 85 && row.uom === 'KG'));
  assert.ok(batch20.rows.some(row => row.name === 'DAUN SALAM' && row.qty === 30 && row.uom === 'LEMBAR'));
  assert.equal(batch20.totals.find(total => total.uom === 'LEMBAR').qty, 30);
  const batch21 = days.at(-2);
  assert.equal(batch21.rows.length, 19);
  assert.ok(batch21.rows.some(row => row.name === 'BERAS' && row.qty === 100 && row.uom === 'KG'));
  assert.ok(batch21.rows.some(row => row.name === 'SEREH' && row.qty === 20 && row.uom === 'BATANG'));
  assert.ok(batch21.rows.some(row => row.name === 'TELUR AYAM' && row.qty === 115 && row.uom === 'KG'));
  assert.equal(batch21.totals.find(total => total.uom === 'KRAT').qty, 6);
  const batch22 = days.at(-1);
  assert.equal(batch22.rows.length, 17);
  assert.ok(batch22.rows.some(row => row.name === 'TELUR AYAM' && row.qty === 3 && row.uom === 'KG'));
  assert.ok(batch22.rows.some(row => row.name === 'TAHU KUNING' && row.qty === 1536 && row.uom === 'PCS'));
  assert.ok(batch22.rows.some(row => row.name === 'AYAM FILLET DADA' && row.qty === 61 && row.uom === 'KG'));
  assert.deepEqual(getStockPeriodRange('MONTH_IN', '2028-02-18'), { start: '2028-02-01', end: '2028-02-29' });
  assert.deepEqual(getStockPeriodRange('WEEK_IN', '2026-12-28'), { start: '2026-12-28', end: '2027-01-03' });
});

test('an ingredient received on different dates keeps its individual IN amounts and OUT events stay out', () => {
  const { getStockPeriodRange, buildDailyStockReports } = report();
  const item = { ...items[0], usedStock: 11, initialStock: 99, lastUsageDate: '2026-12-02', lastRestockDate: '2026-12-02' };
  const fallback = { ...items[1], usedStock: 2.5, initialStock: 40, lastUsageDate: '2026-12-01', lastRestockDate: '2026-12-01' };
  const event = { ...movements[0], itemId: item.id, itemName: item.name };
  const days = buildDailyStockReports([item, fallback], [
    { ...event, id: 'a', date: '2026-11-30', qty: 4, type: 'IN' },
    { ...event, id: 'b', date: '2026-12-02', qty: 7, type: 'IN' },
    { ...event, id: 'c', date: '2026-12-01', qty: 99, type: 'OUT' },
    { ...event, id: 'd', date: '2026-12-01', qty: 99, type: 'ADJUST' },
  ], getStockPeriodRange('WEEK_IN', '2026-11-30'), 'IN');
  assert.deepEqual(days.map(day => [day.date, day.rows.map(row => row.qty)]), [
    ['2026-11-30', [4]], ['2026-12-01', [40]], ['2026-12-02', [7]],
  ]);
});

test('the IN ZIP contains distinct one-page A4 PDFs with receiving detail and all signers', async () => {
  const { getStockPeriodRange, buildDailyStockReports } = report();
  const { createStockPeriodZip } = require('../lib/stock-period-pdf.ts');
  const { unzipSync } = require('fflate');
  const logo = readFileSync('public/logo.png');
  const days = buildDailyStockReports(items, movements, getStockPeriodRange('MONTH_IN', '2026-11-01'), 'IN');
  const entries = unzipSync(await createStockPeriodZip(days, logo, 'IN'));
  assert.deepEqual(Object.keys(entries).map(name => name.endsWith('/') ? name.slice(0, -1) : name), days.map(day => `BA-BM-${day.date}.pdf`));
  for (const day of days) {
    const pdf = Buffer.from(entries[Object.keys(entries).find(name => name.replace(/\/$/, '') === `BA-BM-${day.date}.pdf`)]).toString('latin1');
    assert.match(pdf, /^%PDF-/);
    assert.equal((pdf.match(/\/Type \/Page\b/g) || []).length, 1);
    assert.match(pdf, /\/MediaBox \[0 0 595\.\d+ 841\.\d+\]/);
    assert.match(pdf, /\/Count 1/);
    assert.match(pdf, /stream\n[^]*?endstream/);
    const { mkdtempSync, writeFileSync, rmSync } = require('node:fs');
    const { join } = require('node:path');
    const { tmpdir } = require('node:os');
    const temp = mkdtempSync(join(tmpdir(), 'daily-report-pdf-'));
    try {
      const file = join(temp, `${day.date}.pdf`);
      writeFileSync(file, entries[Object.keys(entries).find(name => name.replace(/\/$/, '') === `BA-BM-${day.date}.pdf`)]);
      const { execFileSync } = require('node:child_process');
      const extracted = execFileSync('pdftotext', [file, '-'], { encoding: 'utf8' });
      assert.ok(extracted.includes(day.number));
      assert.match(extracted, /PENERIMAAN/i);
      assert.match(extracted, /JUMLAH MASUK/i);
      for (const signer of ['Andrie', 'Petugas Timbangan / Security', 'Security SPPG', 'Sintia Mariam, A.Md.Gz', 'Salsabiila Zainima, S.Ak', 'Dicky Yusuf Mulyadi, S.M.']) assert.ok(extracted.includes(signer));
      if (day.date === '2026-11-16') assert.match(extracted, /1[.,]553/i);
      if (day.date >= '2026-11-17') assert.match(extracted, /1[.,]541/i);
      if (day.date === '2026-11-26') { assert.match(extracted, /DAUN SALAM/i); assert.match(extracted, /30/); }
    } finally { rmSync(temp, { recursive: true, force: true }); }
  }
});

test('Desember: batch 28 (masuk 08 Des -> masak 09 Des) memulai suite bulan Desember', () => {
  const { getStockPeriodRange, buildDailyStockReports } = report();
  const out = buildDailyStockReports(items, movements, getStockPeriodRange('MONTH_OUT', '2026-12-09'));
  assert.equal(out.length, 7);
  assert.equal(out.reduce((count, day) => count + day.rows.length, 0), 128);
  assert.equal(out[0].date, '2026-12-01');
  const lastOut = out.at(-1);
  assert.equal(lastOut.date, '2026-12-09');
  assert.equal(lastOut.rows.length, 22);
  assert.equal(lastOut.portions, 1538);
  for (const [uom, qty] of [['KG', 315.1], ['L', 18], ['LEMBAR', 30], ['BATANG', 20], ['PAPAN', 15], ['PCS', 1576]]) {
    assert.equal(lastOut.totals.find((total) => total.uom === uom).qty, qty, `OUT total ${uom}`);
  }
  assert.ok(lastOut.rows.some((row) => row.name === 'BUMBU RENDANG INSTANT' && row.qty === 1 && row.uom === 'KG'));
  assert.ok(lastOut.rows.some((row) => row.name.startsWith('TELUR AYAM') && row.qty === 110 && row.uom === 'KG'));
  assert.ok(lastOut.rows.some((row) => row.name === 'PISANG' && row.qty === 1576 && row.uom === 'PCS'));

  const inn = buildDailyStockReports(items, movements, getStockPeriodRange('MONTH_IN', '2026-12-09'), 'IN');
  assert.equal(inn.length, 6);
  assert.equal(inn.reduce((count, day) => count + day.rows.length, 0), 111);
  const lastIn = inn.at(-1);
  assert.equal(lastIn.date, '2026-12-08');
  assert.equal(lastIn.rows.length, 22);
  assert.equal(lastIn.totals.find((total) => total.uom === 'PAPAN').qty, 15);
});

test('porsi mengikuti riwayat kuota bertanggal tanpa menghapus riwayat -12', () => {
  const { getProductionPortionCount, getPortionScheduleText } = require('../lib/data.ts');
  const history = [{ effectiveFrom: '2026-12-04', overrides: { 'posyandu-erlangga': 57 } }];
  // Riwayat tetap: 17 Nov-2 Des = 1.541 (Posyandu 60), 3 Des = 1.543
  // (Posyandu 62, dikonfirmasi Tuan 7 Des 2026), dengan atau tanpa riwayat.
  assert.equal(getProductionPortionCount('2026-11-17'), 1541);
  assert.equal(getProductionPortionCount('2026-11-20', history), 1541);
  assert.equal(getProductionPortionCount('2026-12-02', history), 1541);
  assert.equal(getProductionPortionCount('2026-12-03', history), 1543);
  assert.equal(getProductionPortionCount('2026-12-03'), 1543);
  // Mulai 4 Des ikut kuota hasil edit: 1.538, bukan dobel potong.
  assert.equal(getProductionPortionCount('2026-12-04', history), 1538);
  assert.equal(getProductionPortionCount('2026-12-04'), 1538);
  assert.equal(getProductionPortionCount(undefined, history), 1538);
  // Ringkasan jadwal: segmen mengikuti tanggal berlaku kuota.
  assert.equal(getPortionScheduleText('2026-12-03', history), '1.553 s.d. 16 Nov; 1.541 mulai 17 Nov; 1.543 mulai 3 Des');
  assert.equal(getPortionScheduleText('2026-12-04', history), '1.553 s.d. 16 Nov; 1.541 mulai 17 Nov; 1.543 mulai 3 Des; 1.538 mulai 4 Des');
  // Distribusi 3 Des: Posyandu 62 (bukan roster 72); SDN Pleburan 03 libur
  // hari itu, jadi total distribusi 1.202 (kasus nyata 7 Des 2026).
  const { getEffectiveBeneficiariesForDate } = require('../lib/data.ts');
  const dist3Des = getEffectiveBeneficiariesForDate('2026-12-03', history);
  assert.equal(dist3Des.find((s) => s.id === 'posyandu-erlangga').masterCount, 62);
  assert.equal(
    dist3Des.reduce((sum, s) => sum + (s.id === 'sdn-pleburan-03' ? 0 : s.masterCount), 0),
    1202,
  );
  // Laporan harian tanggal 4 Des memakai porsi tanggal itu + catatan dinamis.
  const { getStockPeriodRange, buildDailyStockReports } = report();
  const item = { ...items[0], usedStock: 5, initialStock: 5, lastUsageDate: '2026-12-04', notes: 'Pemakaian masak 1.553 Porsi MBG tgl 04 Des 2026' };
  const event = { ...movements[0], itemId: item.id, itemName: item.name };
  const days = buildDailyStockReports([item], [
    { ...event, id: 'z', date: '2026-12-04', qty: 5, type: 'OUT', notes: 'Pemakaian masak 1.553 Porsi MBG tgl 04 Des 2026' },
  ], getStockPeriodRange('WEEK_OUT', '2026-12-04'), 'OUT', history);
  assert.equal(days.length, 1);
  assert.equal(days[0].portions, 1538);
  assert.ok(days[0].context.some(note => note.includes('1.538 Porsi')));
  assert.ok(days[0].context.every(note => !note.includes('1.553 Porsi')));
});

test('perubahan kuota hari ini tidak mengubah distribusi hari sebelumnya', () => {
  const {
    getProductionPortionCount,
    getPortionScheduleText,
    getEffectiveBeneficiariesForDate,
    resolveKuotaOverrides,
    mergeKuotaHistory,
    KUOTA_HISTORY_SEED,
  } = require('../lib/data.ts');
  // Kasus nyata 7 Des 2026: Posyandu diubah 57 -> 58 untuk hari itu saja.
  const history = mergeKuotaHistory(KUOTA_HISTORY_SEED, [
    { effectiveFrom: '2026-12-07', overrides: { 'posyandu-erlangga': 58 } },
  ]);
  // Hari sebelumnya tetap data real saat itu.
  assert.equal(getProductionPortionCount('2026-12-04', history), 1538);
  assert.equal(getProductionPortionCount('2026-12-05', history), 1538);
  assert.equal(getProductionPortionCount('2026-12-06', history), 1538);
  assert.equal(getProductionPortionCount('2026-11-20', history), 1541);
  // Hari perubahan dan sesudahnya memakai kuota baru.
  assert.equal(getProductionPortionCount('2026-12-07', history), 1539);
  assert.equal(getProductionPortionCount(undefined, history), 1539);
  // Distribusi per lembaga mengikuti tanggalnya.
  const posyanduOn = (date) => getEffectiveBeneficiariesForDate(date, history)
    .find((s) => s.id === 'posyandu-erlangga').masterCount;
  assert.equal(posyanduOn('2026-12-03'), 62);
  assert.equal(posyanduOn('2026-12-05'), 57);
  assert.equal(posyanduOn('2026-12-07'), 58);
  assert.equal(resolveKuotaOverrides(history, '2026-12-01')['posyandu-erlangga'], 60);
  // Ringkasan jadwal menampilkan semua segmen perubahan.
  assert.equal(
    getPortionScheduleText('2026-12-07', history),
    '1.553 s.d. 16 Nov; 1.541 mulai 17 Nov; 1.543 mulai 3 Des; 1.538 mulai 4 Des; 1.539 mulai 7 Des',
  );
});
