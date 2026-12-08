export interface BeneficiarySite {
  id: string;
  name: string;
  type: 'TK' | 'SD' | 'Posyandu';
  masterCount: number;
}

export interface NutritionItem {
  groupName: string;
  targetCategory: string;
  portionBadge: string;
  energyKcal: number;
  proteinG: number;
  fatG: number;
  carbsG: number;
  fiberG: number;
  color: string;
  bgLight: string;
  borderAccent: string;
  recommendedPct: {
    protein: number;
    fat: number;
    carbs: number;
    fiber: number;
  };
}

export interface ProcessPhoto {
  step: string;
  title: string;
  description: string;
  imageUrl: string;
  timeEstimate: string;
}

export interface DailyMenuRecord {
  date: string; // YYYY-MM-DD
  menuNumber: number;
  title: string;
  uraianPekerjaan?: string;
  menuPhotoUrl?: string; // FOTO SAJIAN MAKANAN UTAMA HARIAN
  status: 'draft' | 'review' | 'published';
  publishedAt?: string;
  components: {
    karbohidrat: string;
    laukHewani: string;
    laukNabati: string;
    sayur: string;
    buah: string;
  };
  nutritionCards: NutritionItem[];
  photos: ProcessPhoto[]; // 5 Tahap Dokumentasi Foto: Persiapan, Pengolahan, Pengemasan, Distribusi, Pencucian Ompreng
  overrides?: {
    siteId: string;
    condition: 'libur' | 'penyesuaian';
    effectiveCount: number;
    reason: string;
  }[];
}

// 13 Titik Layanan Resmi SPPG Wonodri 3 (Periode Awal 01 - 11 Okt 2026: 1.554 Porsi)
export const BENEFICIARIES_OCT_1_11: BeneficiarySite[] = [
  { id: 'sd-it-al-firdaus', name: 'SD IT Al Firdaus', type: 'SD', masterCount: 349 },
  { id: 'sdn-pleburan-03', name: 'SDN Pleburan 03', type: 'SD', masterCount: 341 },
  { id: 'sdn-lamper-lor', name: 'SDN Lamper Lor', type: 'SD', masterCount: 154 },
  { id: 'sdn-pleburan-04', name: 'SDN Pleburan 04', type: 'SD', masterCount: 150 },
  { id: 'sdn-pleburan-01', name: 'SDN Pleburan 01', type: 'SD', masterCount: 120 },
  { id: 'tk-it-sultan-agung', name: 'TK IT Sultan Agung', type: 'TK', masterCount: 100 },
  { id: 'sdn-wonodri', name: 'SDN Wonodri', type: 'SD', masterCount: 91 },
  { id: 'posyandu-erlangga', name: 'Posyandu Erlangga', type: 'Posyandu', masterCount: 74 },
  { id: 'tk-nirwana-burhan', name: 'TK Nirwana Burhan', type: 'TK', masterCount: 61 },
  { id: 'tk-kartika-iii', name: 'TK Kartika III', type: 'TK', masterCount: 43 },
  { id: 'tk-kuntum-mekar', name: 'TK Kuntum Mekar', type: 'TK', masterCount: 31 },
  { id: 'tk-siwi-peni', name: 'TK Siwi Peni', type: 'TK', masterCount: 29 },
  { id: 'tk-hapsari', name: 'TK Hapsari', type: 'TK', masterCount: 11 },
];

// 13 Titik Layanan Resmi SPPG Wonodri 3 (Periode 12 - 18 Okt 2026: 1.556 Porsi)
export const BENEFICIARIES_OCT_12_18: BeneficiarySite[] = [
  { id: 'sd-it-al-firdaus', name: 'SD IT Al Firdaus', type: 'SD', masterCount: 350 },
  { id: 'sdn-pleburan-03', name: 'SDN Pleburan 03', type: 'SD', masterCount: 341 },
  { id: 'sdn-lamper-lor', name: 'SDN Lamper Lor', type: 'SD', masterCount: 154 },
  { id: 'sdn-pleburan-04', name: 'SDN Pleburan 04', type: 'SD', masterCount: 150 },
  { id: 'sdn-pleburan-01', name: 'SDN Pleburan 01', type: 'SD', masterCount: 122 },
  { id: 'tk-it-sultan-agung', name: 'TK IT Sultan Agung', type: 'TK', masterCount: 99 },
  { id: 'sdn-wonodri', name: 'SDN Wonodri', type: 'SD', masterCount: 91 },
  { id: 'posyandu-erlangga', name: 'Posyandu Erlangga', type: 'Posyandu', masterCount: 74 },
  { id: 'tk-nirwana-burhan', name: 'TK Nirwana Burhan', type: 'TK', masterCount: 61 },
  { id: 'tk-kartika-iii', name: 'TK Kartika III', type: 'TK', masterCount: 43 },
  { id: 'tk-kuntum-mekar', name: 'TK Kuntum Mekar', type: 'TK', masterCount: 31 },
  { id: 'tk-siwi-peni', name: 'TK Siwi Peni', type: 'TK', masterCount: 29 },
  { id: 'tk-hapsari', name: 'TK Hapsari', type: 'TK', masterCount: 11 },
];

// 13 Titik Layanan Resmi SPPG Wonodri 3 (Efektif per 19 Okt 2026: 1.553 Porsi — TK Sultan Agung 98, Posyandu 72)
export const BENEFICIARIES_OCT_19_ONWARDS: BeneficiarySite[] = [
  { id: 'sd-it-al-firdaus', name: 'SD IT Al Firdaus', type: 'SD', masterCount: 350 },
  { id: 'sdn-pleburan-03', name: 'SDN Pleburan 03', type: 'SD', masterCount: 341 },
  { id: 'sdn-lamper-lor', name: 'SDN Lamper Lor', type: 'SD', masterCount: 154 },
  { id: 'sdn-pleburan-04', name: 'SDN Pleburan 04', type: 'SD', masterCount: 150 },
  { id: 'sdn-pleburan-01', name: 'SDN Pleburan 01', type: 'SD', masterCount: 122 },
  { id: 'tk-it-sultan-agung', name: 'TK IT Sultan Agung', type: 'TK', masterCount: 98 },
  { id: 'sdn-wonodri', name: 'SDN Wonodri', type: 'SD', masterCount: 91 },
  { id: 'posyandu-erlangga', name: 'Posyandu Erlangga', type: 'Posyandu', masterCount: 72 },
  { id: 'tk-nirwana-burhan', name: 'TK Nirwana Burhan', type: 'TK', masterCount: 61 },
  { id: 'tk-kartika-iii', name: 'TK Kartika III', type: 'TK', masterCount: 43 },
  { id: 'tk-kuntum-mekar', name: 'TK Kuntum Mekar', type: 'TK', masterCount: 31 },
  { id: 'tk-siwi-peni', name: 'TK Siwi Peni', type: 'TK', masterCount: 29 },
  { id: 'tk-hapsari', name: 'TK Hapsari', type: 'TK', masterCount: 11 },
];

// Helper dinamis berdasarkan tanggal laporan (01-11 Okt = 1.554, 12-18 Okt = 1.556, per 19 Okt = 1.553)
export function getBeneficiariesForDate(dateStr?: string): BeneficiarySite[] {
  if (!dateStr) return BENEFICIARIES_OCT_19_ONWARDS;
  if (dateStr < '2026-10-12') {
    return BENEFICIARIES_OCT_1_11;
  }
  if (dateStr < '2026-10-19') {
    return BENEFICIARIES_OCT_12_18;
  }
  return BENEFICIARIES_OCT_19_ONWARDS;
}

// Jumlah porsi produksi aktual pada suatu tanggal = total kuota yang berlaku
// pada tanggal itu (riwayat bertanggal, termasuk seed riwayat lama). Periode
// 17 Nov–2 Des 2026 Posyandu real 60 vs roster 72 (total 1.541) dan 3 Des
// Posyandu 62 (total 1.543) — data real, TIDAK BOLEH dihapus (keputusan Tuan
// 4 & 7 Des 2026); keduanya tercatat sebagai entri KUOTA_HISTORY_SEED, bukan
// potongan terpisah, supaya tabel distribusi dan porsi produksi selalu sama.
// Perubahan kuota hari ini tidak mengubah porsi hari-hari sebelumnya.
export function getProductionPortionCount(dateStr?: string, history: KuotaHistoryEntry[] = []): number {
  return getEffectiveBeneficiariesForDate(dateStr, history)
    .reduce((sum, site) => sum + site.masterCount, 0);
}

const SHORT_MONTHS_ID = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
function shortDateLabel(dateStr: string): string {
  const [, month, day] = dateStr.split('-');
  return `${Number(day)} ${SHORT_MONTHS_ID[Number(month) - 1]}`;
}

// Ringkasan jadwal porsi untuk tampilan (footer tabel & kop BA Mutasi).
// Segmen mengikuti tanggal akhir periode yang ditampilkan: 1.553 s.d. 16 Nov,
// 1.541 mulai 17 Nov, lalu satu segmen per perubahan kuota yang tanggal
// berlakunya sudah tercapai periode ini (mis. 1.538 mulai 4 Des).
export function getPortionScheduleText(endDate: string, history: KuotaHistoryEntry[] = []): string {
  const parts = [`${getProductionPortionCount('2026-11-16', history).toLocaleString('id-ID')} s.d. 16 Nov`];
  if (!endDate || endDate < PRODUCTION_PORTION_ADJUSTMENT_FROM) return parts.join('; ');
  parts.push(`${getProductionPortionCount(PRODUCTION_PORTION_ADJUSTMENT_FROM, history).toLocaleString('id-ID')} mulai 17 Nov`);
  const seen = new Set<string>();
  for (const entry of mergeKuotaHistory(KUOTA_HISTORY_SEED, history)) {
    if (entry.effectiveFrom <= PRODUCTION_PORTION_ADJUSTMENT_FROM) continue;
    if (entry.effectiveFrom > endDate) continue;
    if (seen.has(entry.effectiveFrom)) continue;
    seen.add(entry.effectiveFrom);
    parts.push(`${getProductionPortionCount(entry.effectiveFrom, history).toLocaleString('id-ID')} mulai ${shortDateLabel(entry.effectiveFrom)}`);
  }
  return parts.join('; ');
}

// ===== MASTER KUOTA — bisa diedit dari halaman Operator (Alur 4) =====
// ATURAN TUAN: perubahan kuota berlaku MULAI HARI PERUBAHAN dibuat.
// Distribusi hari-hari sebelumnya TIDAK ikut berubah — tiap tanggal memakai
// kuota yang berlaku pada tanggal itu. Karena itu kuota disimpan sebagai
// riwayat bertanggal (history), BUKAN satu nilai master yang menimpa semua
// tanggal. Periode arsip lama (s/d 18 Okt 2026) tetap terkunci ke baseline-nya.
export const KUOTA_OVERRIDE_KEY = 'sppg_master_kuota_overrides_v1'; // format lama (satu nilai), hanya dibaca untuk migrasi
export const KUOTA_HISTORY_KEY = 'sppg_master_kuota_history_v2';
export const KUOTA_OVERRIDE_SINCE = '2026-10-19';

// Realisasi produksi berubah mulai 17 Nov 2026 (Posyandu 60, total 1.541).
// Tanggal ini juga gerbang koreksi catatan mutasi lama di laporan stok.
export const PRODUCTION_PORTION_ADJUSTMENT_FROM = '2026-11-17';
export const POSYANDU_SITE_ID = 'posyandu-erlangga';

export interface KuotaHistoryEntry {
  effectiveFrom: string; // YYYY-MM-DD (WIB) — kuota ini berlaku mulai tanggal ini
  overrides: Record<string, number>;
}

// Riwayat kuota yang sudah terjadi sebelum format history ada. Cloud KV hanya
// menyimpan nilai terakhir, jadi perubahan lama dicatat di sini supaya
// tanggal-tanggal itu tetap menampilkan data real saat itu:
// - 17 Nov 2026: Posyandu 72 (roster) -> 60 real, total 1.541 (keputusan
//   Tuan 4 Des 2026: data real, jangan dihapus).
// - 3 Des 2026: Posyandu 62, total 1.543 (dikonfirmasi Tuan 7 Des 2026;
//   hari itu SDN Pleburan 03 libur sehingga total distribusi 1.202).
// - 4 Des 2026: Posyandu 62 -> 57 (dikonfirmasi Tuan, total 1.538).
// - 7 Des 2026: Posyandu 57 -> 58 (total 1.539).
// - 8 Des 2026: SD IT Al Firdaus 350 -> 265 HANYA hari itu (total 1.454);
//   9 Des balik 350 (total 1.539) — dikonfirmasi Tuan 8 Des 2026.
export const KUOTA_HISTORY_SEED: KuotaHistoryEntry[] = [
  { effectiveFrom: '2026-11-17', overrides: { [POSYANDU_SITE_ID]: 60 } },
  { effectiveFrom: '2026-12-03', overrides: { [POSYANDU_SITE_ID]: 62 } },
  { effectiveFrom: '2026-12-04', overrides: { [POSYANDU_SITE_ID]: 57 } },
  { effectiveFrom: '2026-12-07', overrides: { [POSYANDU_SITE_ID]: 58 } },
  { effectiveFrom: '2026-12-08', overrides: { [POSYANDU_SITE_ID]: 58, 'sd-it-al-firdaus': 265 } },
  { effectiveFrom: '2026-12-09', overrides: { [POSYANDU_SITE_ID]: 58 } },
];

export function todayWib(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

function wibDateOf(isoTimestamp: string): string {
  const d = new Date(isoTimestamp);
  if (Number.isNaN(d.getTime())) return todayWib();
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(d);
}

function sanitizeOverrides(raw: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const n = Number(v);
    if (Number.isFinite(n) && Number.isInteger(n) && n >= 0 && n <= 9999) out[k] = n;
  }
  return out;
}

function sanitizeHistory(raw: unknown): KuotaHistoryEntry[] {
  if (!Array.isArray(raw)) return [];
  const out: KuotaHistoryEntry[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const effectiveFrom = (item as { effectiveFrom?: unknown }).effectiveFrom;
    if (typeof effectiveFrom !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(effectiveFrom)) continue;
    out.push({
      effectiveFrom,
      overrides: sanitizeOverrides((item as { overrides?: unknown }).overrides),
    });
  }
  return out;
}

// Gabung beberapa sumber riwayat; entri bertanggal sama dimenangkan sumber
// yang disebut paling akhir. Hasil terurut naik per tanggal berlaku.
export function mergeKuotaHistory(...lists: KuotaHistoryEntry[][]): KuotaHistoryEntry[] {
  const byDate = new Map<string, KuotaHistoryEntry>();
  for (const list of lists) {
    for (const entry of list) byDate.set(entry.effectiveFrom, entry);
  }
  return [...byDate.values()].sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom));
}

// Kuota yang berlaku pada suatu tanggal: entri terakhir yang tanggal
// berlakunya <= tanggal itu. Tanpa tanggal = entri paling akhir (terkini).
// Tanggal sebelum entri pertama = {} (baseline murni, tidak ikut berubah).
export function resolveKuotaOverrides(
  history: KuotaHistoryEntry[] = [],
  dateStr?: string,
): Record<string, number> {
  let current: Record<string, number> = {};
  let currentFrom = '';
  for (const entry of history) {
    if (dateStr && entry.effectiveFrom > dateStr) continue;
    if (entry.effectiveFrom >= currentFrom) {
      current = entry.overrides;
      currentFrom = entry.effectiveFrom;
    }
  }
  return current;
}

export function loadKuotaHistory(): KuotaHistoryEntry[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(KUOTA_HISTORY_KEY);
    if (raw) return sanitizeHistory(JSON.parse(raw));
    // Migrasi format lama (satu nilai tanpa tanggal): nilai itu dianggap
    // berlaku mulai hari ini, supaya tidak menimpa tanggal sebelumnya.
    const legacy = window.localStorage.getItem(KUOTA_OVERRIDE_KEY);
    if (legacy) {
      const overrides = sanitizeOverrides(JSON.parse(legacy));
      if (Object.keys(overrides).length > 0) {
        const migrated = [{ effectiveFrom: todayWib(), overrides }];
        saveKuotaHistory(migrated);
        return migrated;
      }
    }
    return [];
  } catch {
    return [];
  }
}

export function saveKuotaHistory(history: KuotaHistoryEntry[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(KUOTA_HISTORY_KEY, JSON.stringify(history));
  } catch {
    // storage penuh / mode privat — abaikan
  }
}

const KUOTA_CLOUD_URL = 'https://sppg-sync-worker.cilokesteh.workers.dev/api/kuota';

// Cloud KV hanya menyimpan nilai kuota TERKINI + waktu simpan terakhir.
// Tanggal berlaku nilai itu diambil dari updatedAt (WIB); riwayat tanggal
// sebelumnya berasal dari seed + riwayat lokal perangkat ini.
// Return null kalau gagal (jaringan / server) supaya pemanggil fallback ke lokal.
export async function fetchKuotaFromCloud(): Promise<{
  overrides: Record<string, number>;
  updatedAt: string;
} | null> {
  try {
    const res = await fetch(KUOTA_CLOUD_URL, { method: 'GET', cache: 'no-store' });
    if (!res.ok) return null;
    const data: unknown = await res.json();
    if (!data || typeof data !== 'object') return null;
    const overrides = sanitizeOverrides((data as { overrides?: unknown }).overrides);
    const updatedAtRaw = (data as { updatedAt?: unknown }).updatedAt;
    const updatedAt = typeof updatedAtRaw === 'string' ? updatedAtRaw : new Date().toISOString();
    return { overrides, updatedAt };
  } catch {
    return null;
  }
}

export async function saveKuotaOverridesToCloud(overrides: Record<string, number>): Promise<boolean> {
  try {
    const res = await fetch(KUOTA_CLOUD_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ overrides }),
    });
    if (!res.ok) return false;
    const data: unknown = await res.json();
    return (data as { success?: boolean })?.success === true;
  } catch {
    return false;
  }
}

// Muat riwayat kuota efektif: seed riwayat lama + riwayat lokal + nilai
// terkini dari cloud (bertanggal updatedAt). Hasil gabungan disimpan ke
// lokal supaya perangkat ini ikut mencatat tiap perubahan yang terlihat.
export async function loadEffectiveKuotaHistory(): Promise<KuotaHistoryEntry[]> {
  const local = loadKuotaHistory();
  const cloud = await fetchKuotaFromCloud();
  if (!cloud) return mergeKuotaHistory(KUOTA_HISTORY_SEED, local);
  const cloudEntry: KuotaHistoryEntry = {
    effectiveFrom: wibDateOf(cloud.updatedAt),
    overrides: cloud.overrides,
  };
  const merged = mergeKuotaHistory(KUOTA_HISTORY_SEED, local, [cloudEntry]);
  saveKuotaHistory(merged);
  return merged;
}

// Simpan perubahan kuota: berlaku mulai HARI INI, entri tanggal sebelumnya
// tidak disentuh. Nilai terkini juga didorong ke cloud. Return riwayat
// gabungan terbaru untuk state UI.
export async function saveKuotaChange(
  overridesToday: Record<string, number>,
): Promise<{ history: KuotaHistoryEntry[]; cloudOk: boolean }> {
  const merged = mergeKuotaHistory(KUOTA_HISTORY_SEED, loadKuotaHistory(), [
    { effectiveFrom: todayWib(), overrides: overridesToday },
  ]);
  saveKuotaHistory(merged);
  const cloudOk = await saveKuotaOverridesToCloud(overridesToday);
  return { history: merged, cloudOk };
}

// Baseline efektif: baseline per tanggal + kuota yang berlaku pada tanggal itu.
// Seed riwayat lama selalu ikut di bawah riwayat yang diberikan pemanggil,
// supaya tanggal lampau tetap menampilkan data real saat itu walau pemanggil
// hanya membawa riwayat sebagian.
export function getEffectiveBeneficiariesForDate(
  dateStr?: string,
  history: KuotaHistoryEntry[] = [],
): BeneficiarySite[] {
  const base = getBeneficiariesForDate(dateStr);
  if (dateStr && dateStr < KUOTA_OVERRIDE_SINCE) return base;
  const overrides = resolveKuotaOverrides(mergeKuotaHistory(KUOTA_HISTORY_SEED, history), dateStr);
  if (Object.keys(overrides).length === 0) return base;
  return base.map((site) => {
    const v = overrides[site.id];
    return v === undefined ? site : { ...site, masterCount: v };
  });
}

// Default export untuk backward-compatibility
export const INITIAL_BENEFICIARIES: BeneficiarySite[] = BENEFICIARIES_OCT_19_ONWARDS;

// Standar Acuan Gizi Nasional BGN untuk 5 Kategori Porsi
export const STANDARD_AKG_REFERENCE: NutritionItem[] = [
  {
    groupName: 'Besar',
    targetCategory: 'SD Kelas 4–6 / SMP / SMA / Guru / Tendik',
    portionBadge: 'Porsi Remaja & Dewasa',
    energyKcal: 572.4,
    proteinG: 15.5,
    fatG: 14.5,
    carbsG: 83.9,
    fiberG: 2.4,
    color: '#2563eb',
    bgLight: '#eff6ff',
    borderAccent: '#3b82f6',
    recommendedPct: { protein: 25, fat: 23, carbs: 65, fiber: 20 },
  },
  {
    groupName: 'Kecil',
    targetCategory: 'PAUD / TK / SD Kelas 1–3',
    portionBadge: 'Porsi Anak Usia Dini',
    energyKcal: 462.9,
    proteinG: 13.6,
    fatG: 14.4,
    carbsG: 81.7,
    fiberG: 2.4,
    color: '#059669',
    bgLight: '#ecfdf5',
    borderAccent: '#10b981',
    recommendedPct: { protein: 22, fat: 24, carbs: 60, fiber: 18 },
  },
  {
    groupName: 'Balita',
    targetCategory: 'Anak Usia 6 – 60 Bulan (MPASI & Tambahan)',
    portionBadge: 'Porsi Lunak & Nutrisi Mikro',
    energyKcal: 426.9,
    proteinG: 13.0,
    fatG: 14.3,
    carbsG: 51.7,
    fiberG: 2.0,
    color: '#d97706',
    bgLight: '#fffbeb',
    borderAccent: '#f59e0b',
    recommendedPct: { protein: 20, fat: 25, carbs: 45, fiber: 15 },
  },
  {
    groupName: 'Busui',
    targetCategory: 'Ibu Menyusui (Masa Laktasi)',
    portionBadge: 'Padat Energi & Cairan',
    energyKcal: 572.4,
    proteinG: 15.5,
    fatG: 14.5,
    carbsG: 83.9,
    fiberG: 2.4,
    color: '#e11d48',
    bgLight: '#fff1f2',
    borderAccent: '#f43f5e',
    recommendedPct: { protein: 26, fat: 22, carbs: 64, fiber: 22 },
  },
  {
    groupName: 'Bumil',
    targetCategory: 'Ibu Hamil (Trimester 1, 2, & 3)',
    portionBadge: 'Asam Folat & Zat Besi Tinggi',
    energyKcal: 572.4,
    proteinG: 15.5,
    fatG: 14.5,
    carbsG: 83.9,
    fiberG: 2.4,
    color: '#7c3aed',
    bgLight: '#f5f3ff',
    borderAccent: '#8b5cf6',
    recommendedPct: { protein: 26, fat: 22, carbs: 64, fiber: 22 },
  },
];

// Database Menu Awal Bersih
export const INITIAL_MENU_HISTORY: DailyMenuRecord[] = [];
