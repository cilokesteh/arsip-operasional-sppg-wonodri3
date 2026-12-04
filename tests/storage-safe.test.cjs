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

const storageSafe = () => require('../lib/storageSafe.ts');

/** localStorage tiruan dengan batas kuota (byte) ala Chrome ±5MB. */
function makeQuotaStorage(limitBytes) {
  const store = new Map();
  const byteLen = (s) => Buffer.byteLength(s, 'utf8');
  const usedBytes = () => {
    let n = 0;
    for (const [k, v] of store) n += byteLen(k) + byteLen(v);
    return n;
  };
  const storage = {
    get length() {
      return store.size;
    },
    key(i) {
      return [...store.keys()][i] ?? null;
    },
    getItem(k) {
      return store.has(k) ? store.get(k) : null;
    },
    setItem(k, v) {
      const value = String(v);
      const old = store.has(k) ? byteLen(k) + byteLen(store.get(k)) : 0;
      if (usedBytes() - old + byteLen(k) + byteLen(value) > limitBytes) {
        const err = new Error(
          `Failed to execute 'setItem' on 'Storage': Setting the value of '${k}' exceeded the quota.`,
        );
        err.name = 'QuotaExceededError';
        err.code = 22;
        throw err;
      }
      store.set(k, value);
    },
    removeItem(k) {
      store.delete(k);
    },
    clear() {
      store.clear();
    },
    _usedBytes: usedBytes,
    _dump() {
      return [...store.keys()];
    },
  };
  return storage;
}

function installMock(limitBytes) {
  const mock = makeQuotaStorage(limitBytes);
  globalThis.window = {};
  globalThis.localStorage = mock;
  return mock;
}

function menuList(n, startYear = 2026) {
  const list = [];
  for (let i = 0; i < n; i++) {
    const d = new Date(Date.UTC(startYear, 0, 1) + i * 86400000);
    list.push({ date: d.toISOString().slice(0, 10), title: `Menu ${i}` });
  }
  return list;
}

test('evictStaleSppgKeys menghapus versi stok lama, mempertahankan versi tertinggi', () => {
  const mock = installMock(5 * 1024 * 1024);
  const { evictStaleSppgKeys } = storageSafe();
  mock.setItem('sppg_stock_inventory_v22', '{"a":1}');
  mock.setItem('sppg_stock_inventory_v23', '{"a":2}');
  mock.setItem('sppg_stock_inventory_v24', '{"a":3}');
  mock.setItem('sppg_stock_movements_v23', '[]');
  mock.setItem('sppg_stock_movements_v25', '[]');
  mock.setItem('sppg_stock_opname_draft_v24', '{}');
  mock.setItem('sppg_synced_menus_v2', '[]');
  mock.setItem('lainnya', 'tetap');

  const removed = evictStaleSppgKeys();
  assert.deepEqual(removed.sort(), [
    'sppg_stock_inventory_v22',
    'sppg_stock_inventory_v23',
    'sppg_stock_movements_v23',
  ]);
  assert.equal(mock.getItem('sppg_stock_inventory_v24'), '{"a":3}');
  assert.equal(mock.getItem('sppg_stock_movements_v25'), '[]');
  assert.equal(mock.getItem('sppg_stock_opname_draft_v24'), '{}');
  assert.equal(mock.getItem('lainnya'), 'tetap');
});

test('pruneMenusByDate mengurutkan terbaru dulu dan memangkas ke N hari', () => {
  installMock(5 * 1024 * 1024);
  const { pruneMenusByDate } = storageSafe();
  const list = menuList(150);
  const pruned = pruneMenusByDate(list, 120);
  assert.equal(pruned.length, 120);
  assert.equal(pruned[0].date, '2026-05-30');
  assert.equal(pruned[119].date, '2026-01-31');
});

test('saveMenusCache menulis v1+v2 dan memangkas ke 120 hari', () => {
  const mock = installMock(5 * 1024 * 1024);
  const { saveMenusCache } = storageSafe();
  assert.equal(saveMenusCache(menuList(150)), true);
  const v1 = JSON.parse(mock.getItem('sppg_synced_menus'));
  const v2 = JSON.parse(mock.getItem('sppg_synced_menus_v2'));
  assert.equal(v1.length, 120);
  assert.equal(v2.length, 120);
  assert.equal(v1[0].date, v2[0].date);
});

test('saveMenusCache pulih dari kuota penuh dengan membersihkan kunci yatim', () => {
  const mock = installMock(1024); // kuota 1KB — kecil agar mudah penuh
  const { saveMenusCache } = storageSafe();
  // Isi kuota dengan kunci stok yatim versi lama.
  mock.setItem('sppg_stock_inventory_v22', 'x'.repeat(400));
  mock.setItem('sppg_stock_inventory_v23', 'x'.repeat(400));
  mock.setItem('sppg_stock_inventory_v24', 'x'.repeat(100));

  // Daftar menu kecil (2 hari) — tulis pertama gagal kuota, lalu evict
  // menghapus v22+v23, tulis ulang berhasil.
  const ok = saveMenusCache([
    { date: '2026-12-03', title: 'A' },
    { date: '2026-12-04', title: 'B' },
  ]);
  assert.equal(ok, true);
  assert.equal(mock.getItem('sppg_stock_inventory_v22'), null);
  assert.equal(mock.getItem('sppg_stock_inventory_v23'), null);
  assert.equal(mock.getItem('sppg_stock_inventory_v24'), 'x'.repeat(100));
  assert.equal(JSON.parse(mock.getItem('sppg_synced_menus_v2')).length, 2);
});

test('saveMenusCache mengembalikan false bila kuota tetap penuh walau sudah dipangkas', () => {
  installMock(50); // kuota 50 byte — bahkan 1 record pun tak muat
  const { saveMenusCache } = storageSafe();
  assert.equal(
    saveMenusCache([{ date: '2026-12-04', title: 'Menu yang sangat panjang sekali' }]),
    false,
  );
});

test('saveJsonQuotaSafe mencoba lagi setelah evict dan mengembalikan boolean', () => {
  const mock = installMock(1024);
  const { saveJsonQuotaSafe } = storageSafe();
  mock.setItem('sppg_stock_movements_v24', 'y'.repeat(600));
  mock.setItem('sppg_stock_movements_v25', 'y'.repeat(350));
  assert.equal(saveJsonQuotaSafe('sppg_stock_inventory_v24', { ok: true }), true);
  assert.equal(mock.getItem('sppg_stock_movements_v24'), null);
  assert.equal(mock.getItem('sppg_stock_movements_v25'), 'y'.repeat(350));
  assert.deepEqual(JSON.parse(mock.getItem('sppg_stock_inventory_v24')), { ok: true });
});

test('isQuotaError hanya true untuk galat kuota', () => {
  installMock(5 * 1024 * 1024);
  const { isQuotaError } = storageSafe();
  const q = new Error('quota');
  q.name = 'QuotaExceededError';
  assert.equal(isQuotaError(q), true);
  assert.equal(isQuotaError({ code: 22 }), true);
  assert.equal(isQuotaError(new Error('lain')), false);
  assert.equal(isQuotaError(null), false);
});
