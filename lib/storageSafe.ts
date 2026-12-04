// Penyimpanan localStorage yang tahan kuota penuh (QuotaExceededError).
//
// Akar masalah 4 Des 2026: localStorage HP operator penuh (±5MB/origin)
// sehingga simpan menu gagal dengan:
//   "Failed to execute 'setItem' on 'Storage': Setting the value of
//    'sppg_synced_menus' exceeded the quota."
// Penyebabnya tiga lapis:
//   (1) Kunci stok yatim: setiap bump versi (v1..v25) meninggalkan kunci
//       lama berisi salinan penuh data stok — tak pernah ada yang menghapus.
//   (2) Daftar menu ditulis dua kali (v1 + v2) dengan isi yang sama.
//   (3) handlePublish menulis lokal DULU baru cloud — sekali setItem
//       melempar, seluruh simpan batal dan menu tak sampai ke cloud.
// Perbaikan: bersihkan kunci yatim saat kuota penuh (simpan kunci versi
// tertinggi per prefix), pangkas cache menu ke 120 hari terakhir, dan
// simpan ke cloud DULU baru cache lokal (lihat app/admin/page.tsx).

export const MENU_CACHE_KEY = 'sppg_synced_menus_v2';
export const MENU_CACHE_LEGACY_KEY = 'sppg_synced_menus';
export const MENU_CACHE_MAX_DAYS = 120;
const MENU_CACHE_TIGHT_DAYS = 60;

const STOCK_KEY_RE = /^(sppg_stock_(inventory|movements|opname_draft))_v(\d+)$/;

function isBrowser(): boolean {
  return typeof window !== 'undefined' && typeof localStorage !== 'undefined';
}

export function isQuotaError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { name?: unknown; code?: unknown };
  return e.name === 'QuotaExceededError' || e.code === 22 || e.code === 1014;
}

/** Urutkan terbaru dulu lalu pangkas ke N hari terakhir. */
export function pruneMenusByDate<T extends { date?: string }>(
  list: readonly T[],
  maxDays: number = MENU_CACHE_MAX_DAYS,
): T[] {
  if (!Array.isArray(list) || list.length === 0) return [...list];
  const sorted = [...list].sort((a, b) =>
    String(b.date || '').localeCompare(String(a.date || '')),
  );
  return sorted.slice(0, maxDays);
}

/**
 * Hapus kunci stok yatim: untuk tiap prefix (inventory/movements/
 * opname_draft) hanya kunci versi TERTINGGI yang dipertahankan, sisanya
 * dihapus. Mengembalikan daftar kunci yang dihapus. Tidak pernah melempar.
 */
export function evictStaleSppgKeys(): string[] {
  if (!isBrowser()) return [];
  const removed: string[] = [];
  try {
    const byPrefix = new Map<string, { key: string; version: number }[]>();
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k) continue;
      const m = STOCK_KEY_RE.exec(k);
      if (!m) continue;
      const arr = byPrefix.get(m[1]) ?? [];
      arr.push({ key: k, version: parseInt(m[3], 10) });
      byPrefix.set(m[1], arr);
    }
    for (const arr of byPrefix.values()) {
      if (arr.length <= 1) continue;
      const maxVersion = Math.max(...arr.map((a) => a.version));
      for (const a of arr) {
        if (a.version < maxVersion) {
          try {
            localStorage.removeItem(a.key);
            removed.push(a.key);
          } catch {
            // abaikan — cleanup tidak boleh menggagalkan simpan
          }
        }
      }
    }
  } catch {
    // abaikan — cleanup tidak boleh menggagalkan simpan
  }
  return removed;
}

function writeBothMenuKeys(text: string): boolean {
  try {
    // v1 dulu, v2 kemudian — urutan baca lama (v1 menang) membuat v1
    // selalu yang paling baru bila penulisan terpotong di tengah jalan.
    localStorage.setItem(MENU_CACHE_LEGACY_KEY, text);
    localStorage.setItem(MENU_CACHE_KEY, text);
    return true;
  } catch (err) {
    if (!isQuotaError(err)) return false;
    evictStaleSppgKeys();
    try {
      localStorage.setItem(MENU_CACHE_LEGACY_KEY, text);
      localStorage.setItem(MENU_CACHE_KEY, text);
      return true;
    } catch {
      return false;
    }
  }
}

/**
 * Simpan cache daftar menu (v1 + v2, dipangkas 120 hari terakhir).
 * Bila kuota penuh: bersihkan kunci stok yatim lalu coba lagi; bila
 * masih penuh, pangkas ke 60 hari lalu coba lagi. Mengembalikan false
 * bila tetap gagal — pemanggil harus mengandalkan cloud (otoritas data).
 */
export function saveMenusCache(list: readonly unknown[]): boolean {
  if (!isBrowser()) return false;
  const items = list as { date?: string }[];
  if (
    writeBothMenuKeys(JSON.stringify(pruneMenusByDate(items, MENU_CACHE_MAX_DAYS)))
  ) {
    return true;
  }
  return writeBothMenuKeys(
    JSON.stringify(pruneMenusByDate(items, MENU_CACHE_TIGHT_DAYS)),
  );
}

/**
 * Tulis satu kunci JSON ke localStorage; bila kuota penuh, bersihkan
 * kunci stok yatim lalu coba sekali lagi. Mengembalikan false bila
 * tetap gagal (bukan throw) supaya pemanggil bisa lanjut dengan cloud.
 */
export function saveJsonQuotaSafe(key: string, value: unknown): boolean {
  if (!isBrowser()) return false;
  const text = JSON.stringify(value);
  try {
    localStorage.setItem(key, text);
    return true;
  } catch (err) {
    if (!isQuotaError(err)) return false;
    evictStaleSppgKeys();
    try {
      localStorage.setItem(key, text);
      return true;
    } catch {
      return false;
    }
  }
}
