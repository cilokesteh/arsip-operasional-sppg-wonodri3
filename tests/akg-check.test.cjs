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

const { checkAkg } = require('../lib/akgCheck.ts');

test('AKG 8 Des 2026 yang sudah terkoreksi lolos tanpa peringatan', () => {
  assert.deepEqual(
    checkAkg('Besar', { energyKcal: 653.78, proteinG: 27.96, fatG: 20.17, carbsG: 97.42, fiberG: 2.01 }),
    []
  );
});

test('lemak-karbohidrat tertukar (kasus 8 Des 2026) tertangkap', () => {
  const warnings = checkAkg('Besar', { energyKcal: 653.78, proteinG: 27.96, fatG: 97.42, carbsG: 20.17, fiberG: 2.01 });
  assert.equal(warnings.length, 2);
  assert.match(warnings[1], /tertukar/);
});

test('lemak tertulis sama dengan protein (versi portal sebelum koreksi) tertangkap', () => {
  const warnings = checkAkg('Besar', { energyKcal: 653.78, proteinG: 27.96, fatG: 27.96, carbsG: 20.17, fiberG: 2.01 });
  assert.ok(warnings.length >= 1);
  assert.match(warnings[0], /salah ketik/);
});

test('AKG kosong tidak diperiksa di sini', () => {
  assert.deepEqual(checkAkg('Kecil', { energyKcal: 0, proteinG: 0, fatG: 0, carbsG: 0, fiberG: 0 }), []);
});
