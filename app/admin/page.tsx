'use client';

import React, { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import { TopNav, BottomTabs } from '@/components/SiteNav';
import { PageHeader } from '@/components/Design';
import Image from 'next/image';
import {
  CheckCircle2,
  Camera,
  Save,
  Check,
  Flame,
  Trash2,
  Lock,
  LogOut,
  KeyRound,
  ShieldAlert,
  Loader2,
  CloudUpload,
  Utensils,
  FileText,
  Printer,
  Users,
  Calendar,
  Edit,
  RotateCcw,
  X,
} from 'lucide-react';
import { uploadToGoogleDrive } from '@/lib/driveUpload';
import { DailyMenuRecord, getBeneficiariesForDate, getEffectiveBeneficiariesForDate, loadKuotaHistory, loadEffectiveKuotaHistory, mergeKuotaHistory, KUOTA_HISTORY_SEED, resolveKuotaOverrides, saveKuotaChange, todayWib, KUOTA_OVERRIDE_SINCE, type KuotaHistoryEntry } from '@/lib/data';
import { fetchMenusFromCloud, saveSingleMenuToCloud, deleteMenuFromCloud } from '@/lib/cloudSync';
import { saveMenusCache, saveJsonQuotaSafe, evictStaleSppgKeys } from '@/lib/storageSafe';
import { verifyPin, hasValidSession, clearSession } from '@/lib/auth';
import { checkAkg } from '@/lib/akgCheck';

interface AKGInputRaw {
  groupName: string;
  targetCategory: string;
  energyKcal: string;
  proteinG: string;
  fatG: string;
  carbsG: string;
  fiberG: string;
}

// Tanggal hari ini (WIB) — dipakai sebagai tanggal default form & reset,
// supaya panel selalu dibuka pada periode berjalan (tombol Edit Kuota terlihat).
// JANGAN hardcode tanggal di sini: tanggal default yang lama (1 Okt 2026)
// membuat tombol Edit Kuota hilang karena periode lama terkunci (kasus 23 Nov 2026).
const getTodayWIB = () => {
  const now = new Date(Date.now() + 7 * 60 * 60 * 1000);
  return now.toISOString().slice(0, 10);
};

export default function AdminPage() {
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(false);
  const [inputPasscode, setInputPasscode] = useState<string>('');
  const [loginError, setLoginError] = useState<string>('');

  const [activeTab, setActiveTab] = useState<'input' | 'list'>('input');
  const [savedMenuList, setSavedMenuList] = useState<DailyMenuRecord[]>([]);

  // 1. Data Menu Harian
  const [menuDate, setMenuDate] = useState(getTodayWIB);
  const [namaMenu, setNamaMenu] = useState('');
  const [components, setComponents] = useState({
    karbohidrat: '',
    laukHewani: '',
    laukNabati: '',
    sayur: '',
    buah: '',
  });

  // State Foto Porsi Makanan Utama (Tampil di Web Publik)
  const [menuPhotoUrl, setMenuPhotoUrl] = useState<string | null>(null);
  const [menuPhotoUploading, setMenuPhotoUploading] = useState<boolean>(false);

  // 2. INPUT AKG MASTER HANYA 2 KELOMPOK (BESAR & KECIL)
  const [akgBesar, setAkgBesar] = useState<Omit<AKGInputRaw, 'groupName' | 'targetCategory'>>({
    energyKcal: '',
    proteinG: '',
    fatG: '',
    carbsG: '',
    fiberG: '',
  });

  const [akgKecil, setAkgKecil] = useState<Omit<AKGInputRaw, 'groupName' | 'targetCategory'>>({
    energyKcal: '',
    proteinG: '',
    fatG: '',
    carbsG: '',
    fiberG: '',
  });

  // 3. State 5 FOTO DOKUMENTASI LENGKAP:
  // (1) Persiapan, (2) Pengolahan, (3) Pengemasan, (4) Distribusi, (5) Pencucian Ompreng
  const [prepPhotoUrl, setPrepPhotoUrl] = useState<string | null>(null);
  const [prepUploading, setPrepUploading] = useState<boolean>(false);

  const [cookPhotoUrl, setCookPhotoUrl] = useState<string | null>(null);
  const [cookUploading, setCookUploading] = useState<boolean>(false);

  const [packPhotoUrl, setPackPhotoUrl] = useState<string | null>(null);
  const [packUploading, setPackUploading] = useState<boolean>(false);

  const [distPhotoUrl, setDistPhotoUrl] = useState<string | null>(null);
  const [distUploading, setDistUploading] = useState<boolean>(false);

  const [washPhotoUrl, setWashPhotoUrl] = useState<string | null>(null);
  const [washUploading, setWashUploading] = useState<boolean>(false);

  // 4. Data Alokasi Penerima Manfaat
  const [beneficiaryOverrides, setBeneficiaryOverrides] = useState<Record<string, { condition: 'aktif' | 'libur'; effectiveCount: number; reason: string }>>({});

  // Master Kuota — bisa diedit dari Alur 4. Perubahan berlaku MULAI HARI
  // perubahan dibuat; distribusi tanggal sebelumnya tidak ikut berubah
  // (riwayat kuota bertanggal). Periode arsip lama terkunci ke baseline-nya.
  const [kuotaHistory, setKuotaHistory] = useState<KuotaHistoryEntry[]>([]);
  const [isEditingKuota, setIsEditingKuota] = useState(false);
  const [kuotaDraft, setKuotaDraft] = useState<Record<string, number>>({});
  const effectiveSites = useMemo(
    () => getEffectiveBeneficiariesForDate(menuDate, kuotaHistory),
    [menuDate, kuotaHistory],
  );
  const totalMasterKuota = useMemo(
    () => effectiveSites.reduce((a, s) => a + s.masterCount, 0),
    [effectiveSites],
  );
  // Kuota hasil edit yang berlaku pada tanggal yang sedang dilihat / hari ini.
  const viewedKuotaOverrides = useMemo(
    () => resolveKuotaOverrides(kuotaHistory, menuDate),
    [kuotaHistory, menuDate],
  );
  const currentKuotaOverrides = useMemo(
    () => resolveKuotaOverrides(kuotaHistory, todayWib()),
    [kuotaHistory],
  );
  const isKuotaEdited = menuDate >= KUOTA_OVERRIDE_SINCE && Object.keys(viewedKuotaOverrides).length > 0;
  const isKuotaEditablePeriod = menuDate >= KUOTA_OVERRIDE_SINCE;

  // 5. Uraian Kegiatan Operasional Dapur
  const [uraianKegiatan, setUraianKegiatan] = useState(
    `Uraian Kegiatan

1. Sterilisasi Area Dapur dan Penerapan Higienitas Operasional
   Melaksanakan sterilisasi area dapur serta memastikan penerapan standar kebersihan dan higienitas selama proses operasional berlangsung.

2. Sortasi dan Pemeriksaan Bahan Baku Segar
   Melakukan sortasi dan pemeriksaan kualitas bahan baku segar, meliputi sayuran, lauk hewani, dan lauk nabati sebelum proses pengolahan.

3. Proses Pengolahan Masakan
   Melaksanakan proses pengolahan makanan dengan memastikan suhu masakan terukur dan mencapai suhu di atas 85°C.

4. Food Plating Sesuai Standar Gramasi
   Melakukan penataan dan pembagian makanan (food plating) sesuai dengan standar gramasi dan ketentuan gizi yang telah ditetapkan oleh BGN.

5. Penyegelan dan Serah Terima Distribusi
   Melakukan penyegelan wadah/box serta proses serah terima makanan kepada armada distribusi untuk selanjutnya didistribusikan ke penerima manfaat.

Kesimpulan:
Secara keseluruhan, kegiatan operasional SPPG Wonodri 3 berjalan dengan lancar dan sesuai dengan tahapan operasional yang telah ditetapkan.`
  );

  const [publishSuccess, setPublishSuccess] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitToast, setSubmitToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [editingAlert, setEditingAlert] = useState<string | null>(null);

  const loadSavedMenus = () => {
    // Bersihkan kunci stok yatim (v1..vN-1) yang menumpuk sejak 20+ bump
    // versi — inilah yang memenuhi localStorage HP sampai simpan menu
    // gagal dengan quota exceeded (4 Des 2026).
    evictStaleSppgKeys();
    // 1. Baca localStorage DULU (sinkron) supaya UI langsung terisi
    let localMerged: DailyMenuRecord[] = [];
    try {
      const storedV1 = localStorage.getItem('sppg_synced_menus');
      const storedV2 = localStorage.getItem('sppg_synced_menus_v2');
      const listV1 = storedV1 ? JSON.parse(storedV1) : [];
      const listV2 = storedV2 ? JSON.parse(storedV2) : [];
      const byDate = new Map<string, DailyMenuRecord>();
      (Array.isArray(listV2) ? listV2 : []).forEach((m: DailyMenuRecord) => { if (m?.date) byDate.set(m.date, m); });
      (Array.isArray(listV1) ? listV1 : []).forEach((m: DailyMenuRecord) => { if (m?.date) byDate.set(m.date, m); });
      localMerged = Array.from(byDate.values()).sort(
        (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()
      );
    } catch {
      // fallback
    }

    if (localMerged.length > 0) {
      setSavedMenuList(localMerged);
    }

    // 2. Tarik dari Cloudflare KV (otoritas tertinggi) — CLOUD MENANG
    fetchMenusFromCloud().then((cloudList) => {
      if (!cloudList || cloudList.length === 0) return;

      setSavedMenuList((prev) => {
        const byDate = new Map<string, DailyMenuRecord>();

        /* CLOUD MENANG untuk tanggal yang ada di cloud.
           Tanggal yang hanya ada di lokal (belum berhasil push) dipertahankan. */
        prev.forEach((localItem) => byDate.set(localItem.date, localItem));
        cloudList.forEach((c) => {
          if (!c?.date) return;
          const localItem = byDate.get(c.date);
          if (!localItem) {
            byDate.set(c.date, c);
          } else {
            byDate.set(c.date, {
              ...localItem,
              ...c,
              photos: c.photos && c.photos.length > 0 ? c.photos : localItem.photos,
              menuPhotoUrl:
                c.menuPhotoUrl && c.menuPhotoUrl.trim() !== '' ? c.menuPhotoUrl : localItem.menuPhotoUrl,
            });
          }
        });

        const merged = Array.from(byDate.values()).sort(
          (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()
        );

        // Simpan ke localStorage HANYA kalau hasil cloud benar-benar lebih lengkap,
        // supaya data lokal usang tidak pernah menimpa hasil cloud.
        // saveMenusCache: pangkas 120 hari + bersihkan kunci yatim bila kuota penuh.
        if (merged.length >= localMerged.length) {
          saveMenusCache(merged);
        }

        return merged;
      });
    });
  };

  useEffect(() => {
    // Pulihkan sesi login (token diverifikasi ke server)
    hasValidSession('operator')
      .then((valid) => {
        if (valid) setIsAuthenticated(true);
      })
      .catch(() => {});
    loadSavedMenus();
    setKuotaHistory(mergeKuotaHistory(KUOTA_HISTORY_SEED, loadKuotaHistory()));
    loadEffectiveKuotaHistory().then(setKuotaHistory).catch(() => {});

    try {
      const savedDraft = localStorage.getItem('sppg_admin_draft_v3');
      if (savedDraft) {
        const draft = JSON.parse(savedDraft);
        if (draft.menuDate) setMenuDate(draft.menuDate);
        if (draft.namaMenu) setNamaMenu(draft.namaMenu);
        if (draft.components) setComponents(draft.components);
        if (draft.akgBesar) setAkgBesar(draft.akgBesar);
        if (draft.akgKecil) setAkgKecil(draft.akgKecil);
        if (draft.menuPhotoUrl) setMenuPhotoUrl(draft.menuPhotoUrl);
        if (draft.prepPhotoUrl) setPrepPhotoUrl(draft.prepPhotoUrl);
        if (draft.cookPhotoUrl) setCookPhotoUrl(draft.cookPhotoUrl);
        if (draft.packPhotoUrl) setPackPhotoUrl(draft.packPhotoUrl);
        if (draft.distPhotoUrl) setDistPhotoUrl(draft.distPhotoUrl);
        if (draft.washPhotoUrl) setWashPhotoUrl(draft.washPhotoUrl);
        if (draft.beneficiaryOverrides) setBeneficiaryOverrides(draft.beneficiaryOverrides);
        if (draft.uraianKegiatan) setUraianKegiatan(draft.uraianKegiatan);
      }
    } catch {
      // fallback
    }
  }, []);

  // AUTO-SAVE SETIAP KALI USER KETIK
  useEffect(() => {
    if (!isAuthenticated) return;
    const draftPayload = {
      menuDate,
      namaMenu,
      components,
      akgBesar,
      akgKecil,
      menuPhotoUrl,
      prepPhotoUrl,
      cookPhotoUrl,
      packPhotoUrl,
      distPhotoUrl,
      washPhotoUrl,
      beneficiaryOverrides,
      uraianKegiatan,
      lastSaved: new Date().toISOString(),
    };
    saveJsonQuotaSafe('sppg_admin_draft_v3', draftPayload);
  }, [
    isAuthenticated,
    menuDate,
    namaMenu,
    components,
    akgBesar,
    akgKecil,
    menuPhotoUrl,
    prepPhotoUrl,
    cookPhotoUrl,
    packPhotoUrl,
    distPhotoUrl,
    washPhotoUrl,
    beneficiaryOverrides,
    uraianKegiatan,
  ]);

  const handleLoadMenuToEdit = (menu: DailyMenuRecord) => {
    setMenuDate(menu.date);
    setNamaMenu(menu.title || '');
    if (menu.components) {
      setComponents(menu.components);
    }
    setMenuPhotoUrl(menu.menuPhotoUrl || null);
    if (menu.uraianPekerjaan) {
      setUraianKegiatan(menu.uraianPekerjaan);
    }

    const besarCard = menu.nutritionCards?.find((c) => c.groupName.toLowerCase() === 'besar');
    if (besarCard) {
      setAkgBesar({
        energyKcal: String(besarCard.energyKcal || ''),
        proteinG: String(besarCard.proteinG || ''),
        fatG: String(besarCard.fatG || ''),
        carbsG: String(besarCard.carbsG || ''),
        fiberG: String(besarCard.fiberG || ''),
      });
    }

    const kecilCard = menu.nutritionCards?.find((c) => c.groupName.toLowerCase() === 'kecil');
    if (kecilCard) {
      setAkgKecil({
        energyKcal: String(kecilCard.energyKcal || ''),
        proteinG: String(kecilCard.proteinG || ''),
        fatG: String(kecilCard.fatG || ''),
        carbsG: String(kecilCard.carbsG || ''),
        fiberG: String(kecilCard.fiberG || ''),
      });
    }

    // 5 Foto Dokumentasi
    const pPrep = menu.photos?.find((p) => p.step.toLowerCase().includes('persiapan'));
    setPrepPhotoUrl(pPrep ? pPrep.imageUrl : null);

    const pCook = menu.photos?.find((p) => p.step.toLowerCase().includes('pengolahan'));
    setCookPhotoUrl(pCook ? pCook.imageUrl : null);

    const pPack = menu.photos?.find((p) => p.step.toLowerCase().includes('pengemasan'));
    setPackPhotoUrl(pPack ? pPack.imageUrl : null);

    const pDist = menu.photos?.find((p) => p.step.toLowerCase().includes('distribusi'));
    setDistPhotoUrl(pDist ? pDist.imageUrl : null);

    const pWash = menu.photos?.find((p) => p.step.toLowerCase().includes('pencucian') || p.step.toLowerCase().includes('ompreng'));
    setWashPhotoUrl(pWash ? pWash.imageUrl : null);

    if (menu.overrides && menu.overrides.length > 0) {
      const ovMap: Record<string, { condition: 'aktif' | 'libur'; effectiveCount: number; reason: string }> = {};
      menu.overrides.forEach((o) => {
        ovMap[o.siteId] = { condition: o.condition === 'libur' ? 'libur' : 'aktif', effectiveCount: o.effectiveCount, reason: o.reason };
      });
      setBeneficiaryOverrides(ovMap);
    } else {
      setBeneficiaryOverrides({});
    }

    setActiveTab('input');
    setEditingAlert(`Memuat data menu tanggal ${menu.date}. Silakan ubah bagian yang diinginkan lalu klik Simpan.`);
    window.scrollTo({ top: 0, behavior: 'smooth' });
    setTimeout(() => setEditingAlert(null), 7000);
  };

  const handleDeleteMenu = async (dateToDelete: string) => {
    if (!confirm(`Yakin ingin menghapus arsip menu untuk tanggal ${dateToDelete}?`)) return;
    // Hapus per tanggal di cloud. JANGAN POST daftar lokal sebagai pengganti
    // penuh: cache lokal terpotong 120 hari, menu cloud yang lebih lama
    // (atau yang belum tersinkron ke perangkat ini) akan ikut terhapus.
    const ok = await deleteMenuFromCloud(dateToDelete);
    try {
      const stored = localStorage.getItem('sppg_synced_menus') || localStorage.getItem('sppg_synced_menus_v2');
      if (stored) {
        const list = JSON.parse(stored);
        const updated = list.filter((m: { date: string }) => m.date !== dateToDelete);
        saveMenusCache(updated);
        setSavedMenuList(updated);
      }
    } catch {
      // abaikan: daftar lokal akan disegarkan dari cloud saat halaman dimuat
    }
    alert(ok
      ? `Arsip menu tanggal ${dateToDelete} berhasil dihapus.`
      : `Menu tanggal ${dateToDelete} terhapus di perangkat ini, tapi gagal terhapus di cloud. Coba lagi saat koneksi stabil.`);
  };

  const handleResetForm = () => {
    setMenuDate(getTodayWIB());
    setNamaMenu('');
    setMenuPhotoUrl(null);
    setPrepPhotoUrl(null);
    setCookPhotoUrl(null);
    setPackPhotoUrl(null);
    setDistPhotoUrl(null);
    setWashPhotoUrl(null);
    setComponents({ karbohidrat: '', laukHewani: '', laukNabati: '', sayur: '', buah: '' });
    setAkgBesar({ energyKcal: '', proteinG: '', fatG: '', carbsG: '', fiberG: '' });
    setAkgKecil({ energyKcal: '', proteinG: '', fatG: '', carbsG: '', fiberG: '' });
    setBeneficiaryOverrides({});
    alert('Form dikosongkan. Siap untuk input baru.');
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    const result = await verifyPin(inputPasscode, 'operator');
    if (result.ok) {
      setIsAuthenticated(true);
      setLoginError('');
      loadSavedMenus();
    } else if (result.reason === 'wrong') {
      setLoginError('Kode akses salah! Silakan coba lagi.');
    } else if (result.reason === 'rate_limited') {
      setLoginError('Terlalu banyak percobaan salah. Coba lagi dalam 10 menit.');
    } else {
      setLoginError('Verifikasi kode akses belum dikonfigurasi di server. Hubungi pengurus SPPG.');
    }
  };

  const handleLogout = () => {
    setIsAuthenticated(false);
    clearSession('operator');
    setInputPasscode('');
  };

  const sanitizeNumberString = (val: string) => {
    if (val.length > 1 && val.startsWith('0') && !val.startsWith('0.') && !val.startsWith('0,')) {
      return val.replace(/^0+/, '');
    }
    return val;
  };

  const handleAkgBesarChange = (field: keyof typeof akgBesar, rawValue: string) => {
    setAkgBesar((prev) => ({ ...prev, [field]: sanitizeNumberString(rawValue) }));
  };

  const handleAkgKecilChange = (field: keyof typeof akgKecil, rawValue: string) => {
    setAkgKecil((prev) => ({ ...prev, [field]: sanitizeNumberString(rawValue) }));
  };

  const handleAutoDriveUpload = async (
    file: File,
    setUrl: React.Dispatch<React.SetStateAction<string | null>>,
    setLoading: React.Dispatch<React.SetStateAction<boolean>>,
    stepName: string
  ) => {
    setLoading(true);
    const res = await uploadToGoogleDrive(file);
    setLoading(false);
    if (res.success && res.url) {
      setUrl(res.url);

      // AUTO-SAVE LANGSUNG KE RECORD AGAR FOTO TIDAK PERNAH HILANG WALAUPUN HALAMAN DI-REFRESH
      try {
        const existing = localStorage.getItem('sppg_synced_menus') || localStorage.getItem('sppg_synced_menus_v2');
        if (existing) {
          const list: DailyMenuRecord[] = JSON.parse(existing);
          const currentRecord = list.find((m) => m.date === menuDate);
          if (currentRecord) {
            if (stepName === 'Makanan') {
              currentRecord.menuPhotoUrl = res.url;
            } else {
              if (!currentRecord.photos) currentRecord.photos = [];
              const photoIdx = currentRecord.photos.findIndex((p) => p.step.toLowerCase().includes(stepName.toLowerCase()));
              if (photoIdx !== -1) {
                currentRecord.photos[photoIdx].imageUrl = res.url;
              } else {
                currentRecord.photos.push({
                  step: stepName,
                  title: stepName,
                  description: `Dokumentasi ${stepName} SPPG Wonodri 3`,
                  imageUrl: res.url,
                  timeEstimate: 'Operasional',
                });
              }
            }
            saveMenusCache(list);
            setSavedMenuList(list);
            // Jangan diam-diam: foto tersimpan lokal tapi gagal ke cloud
            // berarti perangkat lain tidak melihatnya.
            saveSingleMenuToCloud(currentRecord)
              .then((r) => {
                if (!r.success) alert(`Foto ${stepName} tersimpan di perangkat ini, tapi gagal sync ke cloud (${r.error || 'koneksi gagal'}). Coba simpan ulang menu saat koneksi stabil.`);
              })
              .catch((e) => alert(`Foto ${stepName} tersimpan di perangkat ini, tapi gagal sync ke cloud. Coba simpan ulang menu saat koneksi stabil.`));
          }
        }
      } catch (err) {
        console.warn('Auto-save photo error:', err);
      }
    } else {
      alert(`Gagal upload foto ${stepName} ke Google Drive: ${res.error || 'Terjadi kesalahan'}`);
    }
  };

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!namaMenu.trim()) {
      setSubmitToast({ type: 'error', message: 'Silakan isi Nama Menu terlebih dahulu.' });
      setTimeout(() => setSubmitToast(null), 4000);
      return;
    }

    // AKG kosong JANGAN diisi angka contoh: arsip akan terlihat seperti data
    // gizi asli padahal karangan. Kosong disimpan 0, dengan konfirmasi dulu.
    const akgKosong = [...Object.values(akgBesar), ...Object.values(akgKecil)]
      .some((v) => !String(v).trim() || isNaN(parseFloat(String(v).replace(',', '.'))));
    if (akgKosong && !confirm('Sebagian AKG masih kosong. Menu tetap disimpan dengan AKG kosong (0), bukan angka contoh. Lanjut simpan?')) {
      return;
    }

    // Penjaga salah ketik AKG: energi hitungan makro harus mendekati energi
    // tertulis. Kasus 8 Des 2026 lemak-karbohidrat tertukar lolos sampai
    // tampil publik; sekarang diperingatkan sebelum simpan (tidak diblokir).
    const parseAkgNum = (s: string) => {
      const v = parseFloat(String(s).replace(',', '.'));
      return isNaN(v) ? 0 : v;
    };
    const akgWarnings = [
      ...checkAkg('Besar', {
        energyKcal: parseAkgNum(akgBesar.energyKcal),
        proteinG: parseAkgNum(akgBesar.proteinG),
        fatG: parseAkgNum(akgBesar.fatG),
        carbsG: parseAkgNum(akgBesar.carbsG),
        fiberG: parseAkgNum(akgBesar.fiberG),
      }),
      ...checkAkg('Kecil', {
        energyKcal: parseAkgNum(akgKecil.energyKcal),
        proteinG: parseAkgNum(akgKecil.proteinG),
        fatG: parseAkgNum(akgKecil.fatG),
        carbsG: parseAkgNum(akgKecil.carbsG),
        fiberG: parseAkgNum(akgKecil.fiberG),
      }),
    ];
    if (akgWarnings.length > 0 && !confirm(`${akgWarnings.join('\n')}\n\nTetap simpan apa adanya?`)) {
      return;
    }

    setIsSubmitting(true);
    setSubmitToast(null);

    const parseNum = (s: string) => {
      const v = parseFloat(s.replace(',', '.'));
      return isNaN(v) ? 0 : v;
    };

    const generatedNutritionCards = [
      {
        groupName: 'Besar',
        targetCategory: 'SD 4-6 / SMP / SMK / GURU',
        portionBadge: 'Porsi Remaja & Dewasa',
        energyKcal: parseNum(akgBesar.energyKcal),
        proteinG: parseNum(akgBesar.proteinG),
        fatG: parseNum(akgBesar.fatG),
        carbsG: parseNum(akgBesar.carbsG),
        fiberG: parseNum(akgBesar.fiberG),
        color: '#2563eb',
        bgLight: '#eff6ff',
        borderAccent: '#3b82f6',
        recommendedPct: { protein: 25, fat: 23, carbs: 65, fiber: 20 },
      },
      {
        groupName: 'Kecil',
        targetCategory: 'PAUD / TK / SD 1-3',
        portionBadge: 'Porsi Anak Usia Dini',
        energyKcal: parseNum(akgKecil.energyKcal),
        proteinG: parseNum(akgKecil.proteinG),
        fatG: parseNum(akgKecil.fatG),
        carbsG: parseNum(akgKecil.carbsG),
        fiberG: parseNum(akgKecil.fiberG),
        color: '#059669',
        bgLight: '#ecfdf5',
        borderAccent: '#10b981',
        recommendedPct: { protein: 22, fat: 24, carbs: 60, fiber: 18 },
      },
      {
        groupName: 'Balita',
        targetCategory: '6 - 60 Bulan (Balita)',
        portionBadge: 'Sama dengan Porsi Kecil',
        energyKcal: parseNum(akgKecil.energyKcal),
        proteinG: parseNum(akgKecil.proteinG),
        fatG: parseNum(akgKecil.fatG),
        carbsG: parseNum(akgKecil.carbsG),
        fiberG: parseNum(akgKecil.fiberG),
        color: '#d97706',
        bgLight: '#fffbeb',
        borderAccent: '#f59e0b',
        recommendedPct: { protein: 20, fat: 25, carbs: 45, fiber: 15 },
      },
      {
        groupName: 'Busui',
        targetCategory: 'Ibu Menyusui (Masa Laktasi)',
        portionBadge: 'Sama dengan Porsi Besar',
        energyKcal: parseNum(akgBesar.energyKcal),
        proteinG: parseNum(akgBesar.proteinG),
        fatG: parseNum(akgBesar.fatG),
        carbsG: parseNum(akgBesar.carbsG),
        fiberG: parseNum(akgBesar.fiberG),
        color: '#e11d48',
        bgLight: '#fff1f2',
        borderAccent: '#f43f5e',
        recommendedPct: { protein: 26, fat: 22, carbs: 64, fiber: 22 },
      },
      {
        groupName: 'Bumil',
        targetCategory: 'Ibu Hamil (Trimester 1, 2, & 3)',
        portionBadge: 'Sama dengan Porsi Besar',
        energyKcal: parseNum(akgBesar.energyKcal),
        proteinG: parseNum(akgBesar.proteinG),
        fatG: parseNum(akgBesar.fatG),
        carbsG: parseNum(akgBesar.carbsG),
        fiberG: parseNum(akgBesar.fiberG),
        color: '#7c3aed',
        bgLight: '#f5f3ff',
        borderAccent: '#8b5cf6',
        recommendedPct: { protein: 26, fat: 22, carbs: 64, fiber: 22 },
      },
    ];

    const overridesList = Object.entries(beneficiaryOverrides).map(([siteId, data]) => ({
      siteId,
      condition: data.condition as 'libur' | 'penyesuaian',
      effectiveCount: data.effectiveCount,
      reason: data.reason,
    }));

    // ===== JADWAL TAHAPAN PATEN (dipatenkan Tuan, 25 Okt 2026) =====
    // Semua tanggal pakai jadwal sama — TIDAK diambil dari input, TIDAK berubah per hari.
    // Sumber patokan: jadwal operasional SIPGN + jam kerja personel (lib/attendance.ts).
    const PATEN_STAGE_TIMES: Record<string, string> = {
      '1. Persiapan': '17:00 - 01:00 WIB',
      '2. Pengolahan': '02:00 - 05:00 WIB',
      '3. Pengemasan': '05:00 - 06:15 WIB',
      '4. Distribusi': '06:00 - 09:00 WIB',
      '5. Pencucian': '13:00 - 21:00 WIB',
    };
    const patenTime = (step: string) => PATEN_STAGE_TIMES[step] ?? '';

    const allPhotos = [
      {
        step: '1. Persiapan',
        title: 'Sortasi Bahan Baku Higienis',
        description: 'Pembersihan dan sortasi bahan baku makanan di dapur SPPG Wonodri 3.',
        imageUrl: prepPhotoUrl || '',
        timeEstimate: patenTime('1. Persiapan'),
      },
      {
        step: '2. Pengolahan',
        title: 'Pemasakan Suhu Terukur (>85°C)',
        description: 'Pengolahan makanan hangat menggunakan kuali stainless steel berstandar BGN.',
        imageUrl: cookPhotoUrl || '',
        timeEstimate: patenTime('2. Pengolahan'),
      },
      {
        step: '3. Pengemasan',
        title: 'Food Plating & Segel Thermal Box',
        description: 'Pengecekan porsi gramasi dan segel kotak makanan hangat siap kirim.',
        imageUrl: packPhotoUrl || '',
        timeEstimate: patenTime('3. Pengemasan'),
      },
      {
        step: '4. Distribusi',
        title: 'Pengantaran & Serah Terima Sekolah',
        description: 'Distribusi makanan bergizi tepat waktu ke sekolah penerima manfaat.',
        imageUrl: distPhotoUrl || '',
        timeEstimate: patenTime('4. Distribusi'),
      },
      {
        step: '5. Pencucian',
        title: 'Pencucian & Sterilisasi Ompreng',
        description: 'Pembersihan menyeluruh wadah ompreng stainless steel dengan air panas dan sabun sanitasi.',
        imageUrl: washPhotoUrl || '',
        timeEstimate: patenTime('5. Pencucian'),
      },
    ].filter((p) => p.imageUrl && p.imageUrl.trim() !== '');

    const newRecord: DailyMenuRecord = {
      date: menuDate,
      menuNumber: 1,
      title: namaMenu,
      uraianPekerjaan: uraianKegiatan,
      menuPhotoUrl: menuPhotoUrl || '',
      status: 'published' as const,
      publishedAt: `${menuDate} • 08:30 WIB`,
      components,
      nutritionCards: generatedNutritionCards,
      photos: allPhotos,
      overrides: overridesList,
    };

    try {
      // Gabung record baru ke daftar lokal (untuk state & cache).
      const existing = localStorage.getItem('sppg_synced_menus');
      const existingV2 = localStorage.getItem('sppg_synced_menus_v2');
      const listV1: DailyMenuRecord[] = existing ? JSON.parse(existing) : [];
      const listV2: DailyMenuRecord[] = existingV2 ? JSON.parse(existingV2) : [];
      const byDate = new Map<string, DailyMenuRecord>();
      listV2.forEach((item) => byDate.set(item.date, item));
      listV1.forEach((item) => byDate.set(item.date, item));
      byDate.set(menuDate, newRecord);

      const updatedList = Array.from(byDate.values()).sort(
        (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()
      );

      // 1. CLOUD DULU — sumber kebenaran. Dulu lokal ditulis dulu, jadi sekali
      // setItem kena kuota, seluruh simpan batal & menu tak sampai ke cloud
      // (menu 04/12/2026 hilang begitu; draft-nya saja yang selamat).
      let cloudRes: { success: boolean; error?: string } = { success: false };
      try {
        cloudRes = await saveSingleMenuToCloud(newRecord);
      } catch (cloudErr) {
        console.warn('Cloud sync error:', cloudErr);
        cloudRes = {
          success: false,
          error: cloudErr instanceof Error ? cloudErr.message : 'Koneksi ke Cloud gagal.',
        };
      }

      // 2. Cache lokal best-effort: pangkas 120 hari + bersihkan kunci stok
      // yatim bila kuota penuh. Gagal di sini tak lagi menggagalkan simpan.
      const localOk = saveMenusCache(updatedList);
      setSavedMenuList(updatedList);
      if (localOk) {
        try {
          localStorage.removeItem('sppg_admin_draft_v3');
        } catch {
          // abaikan
        }
      }

      window.scrollTo({ top: 0, behavior: 'smooth' });
      setIsSubmitting(false);

      if (cloudRes.success) {
        setPublishSuccess(true);
        setSubmitToast({
          type: 'success',
          message: `BERHASIL DIRILIS! Laporan menu tanggal ${menuDate} ("${namaMenu}") telah tersimpan permanen di Cloud & Portal.${
            localOk
              ? ''
              : ' Catatan: cache HP penuh — kunci lama sudah dibersihkan otomatis, muat ulang halaman bila daftar belum tampil.'
          }`,
        });
      } else if (localOk) {
        setPublishSuccess(true);
        setSubmitToast({
          type: 'success',
          message: `BERHASIL DIRILIS LOKAL! Sinkronisasi cloud: ${cloudRes.error || 'akan disinkronkan saat portal dibuka'}.`,
        });
      } else {
        setSubmitToast({
          type: 'error',
          message: `Terjadi kendala saat menyimpan: ${cloudRes.error || 'penyimpanan HP penuh dan cloud tidak terjangkau'} — menu belum tersimpan, coba lagi.`,
        });
      }
    } catch (err: unknown) {
      setIsSubmitting(false);
      const msg = err instanceof Error ? err.message : 'Gagal menyimpan data';
      setSubmitToast({
        type: 'error',
        message: `Terjadi kendala saat menyimpan: ${msg}`,
      });
    } finally {
      setTimeout(() => {
        setPublishSuccess(false);
        setSubmitToast(null);
      }, 7000);
    }
  };

  // JIKA BELUM LOGIN
  if (!isAuthenticated) {
    return (
      <div className="min-h-screen bg-paper text-ink flex flex-col items-center justify-center p-4">
        <div className="w-full max-w-sm panel p-6 sm:p-8 space-y-6">
          <div className="text-center space-y-2">
            <div className="w-14 h-14 rounded-2xl bg-gold-soft text-gold-ink flex items-center justify-center mx-auto border border-gold/40">
              <Lock className="w-7 h-7" />
            </div>
            <h1 className="font-bold text-lg sm:text-xl text-ink">
              Akses Panel Admin
            </h1>
            <p className="text-sm text-slate-500">
              Khusus Tim Teknis & Operator Resmi SPPG Wonodri 3 Kota Semarang.
            </p>
          </div>

          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="text-sm font-bold text-slate-700 block mb-1.5">
                Masukkan Kode Akses (PIN):
              </label>
              <div className="relative">
                <input
                  type="password"
                  placeholder="Ketik kode akses..."
                  value={inputPasscode}
                  onChange={(e) => setInputPasscode(e.target.value)}
                  className="w-full pl-9 pr-3.5 py-2.5 text-sm border border-slate-300 rounded-xl focus:ring-2 focus:ring-gold focus:outline-none font-mono"
                  required
                  autoFocus
                />
                <KeyRound className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              </div>
            </div>

            {loginError && (
              <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-sm font-bold text-rose-700 flex items-center gap-1.5">
                <ShieldAlert className="w-4 h-4 shrink-0 text-rose-600" />
                <span>{loginError}</span>
              </div>
            )}

            <button
              type="submit"
              className="w-full py-2.5 rounded-xl text-sm font-bold text-white bg-ink hover:bg-ink-soft transition-colors flex items-center justify-center gap-2 cursor-pointer"
            >
              <span>Masuk ke Panel Kendali</span>
            </button>
          </form>

          <div className="text-center pt-2 border-t border-slate-100">
            <Link
              href="/"
              className="text-sm font-bold text-slate-500 hover:text-ink transition-colors"
            >
              ← Kembali ke Halaman Publik
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-paper text-ink has-bottom-tabs">
      {/* ============ HEADER ============ */}
      <header className="bg-white/95 backdrop-blur border-b border-line sticky top-0 z-40 no-print">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-3">
          <Link href="/" className="flex items-center gap-2.5 min-w-0" aria-label="SPPG Wonodri 3, beranda">
            <Image src="/logo.png" alt="" width={32} height={32} className="object-contain shrink-0" priority />
            <span className="min-w-0 hidden sm:block">
              <span className="block font-heading font-bold text-[15px] leading-tight truncate">SPPG Wonodri 3</span>
              <span className="block text-sm text-slate-600 leading-tight truncate">Panel operator</span>
            </span>
          </Link>

          <TopNav />

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => window.print()}
              title="Cetak laporan langsung"
              className="btn-primary hidden sm:inline-flex px-3 min-h-10"
            >
              <Printer className="w-4 h-4" aria-hidden="true" />
              Cetak
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-2 px-3 min-h-10 rounded-lg text-sm font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 cursor-pointer"
            >
              <LogOut className="w-4 h-4" aria-hidden="true" />
              <span className="hidden sm:inline">Keluar</span>
              <span className="sr-only sm:hidden">Keluar</span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 pt-6 space-y-6">
        <PageHeader
          eyebrow="Area Operator"
          title="Panel Operator"
          subtitle="Input dan kelola arsip menu harian, kandungan gizi, dan dokumentasi dapur."
        />
        {/* Floating / Top Banner Feedback Notifikasi */}
        {submitToast && (
          <div
            className={`p-4 rounded-xl text-sm font-bold border shadow-lg flex items-center justify-between gap-3 animate-in fade-in slide-in-from-top-2 duration-300 ${
              submitToast.type === 'success'
                ? 'bg-emerald-500 text-white border-emerald-600'
                : 'bg-rose-500 text-white border-rose-600'
            }`}
          >
            <div className="flex items-center gap-2.5">
              {submitToast.type === 'success' ? (
                <CheckCircle2 className="w-5 h-5 text-emerald-100 shrink-0" />
              ) : (
                <ShieldAlert className="w-5 h-5 text-rose-100 shrink-0" />
              )}
              <span className="text-sm sm:text-sm font-bold leading-snug">{submitToast.message}</span>
            </div>
            <button
              type="button"
              onClick={() => setSubmitToast(null)}
              className="p-1 rounded-lg hover:bg-white/20 transition-colors text-white"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Toggle Mode: Input Baru vs Kelola / Edit Arsip Lama */}
        <div className="flex bg-white border border-line p-1 rounded-2xl w-full text-sm font-bold shadow-[0_1px_3px_rgb(16_34_63/0.06)]">
          <button
            type="button"
            onClick={() => setActiveTab('input')}
            className={`flex-1 py-2.5 rounded-xl transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
              activeTab === 'input'
                ? 'bg-brand text-white shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Utensils className={`w-3.5 h-3.5 ${activeTab === 'input' ? 'text-white' : 'text-blue-600'}`} />
            <span>Form Input / Edit</span>
          </button>
          <button
            type="button"
            onClick={() => {
              loadSavedMenus();
              setActiveTab('list');
            }}
            className={`flex-1 py-2.5 rounded-xl transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
              activeTab === 'list'
                ? 'bg-brand text-white shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Edit className={`w-3.5 h-3.5 ${activeTab === 'list' ? 'text-white' : 'text-amber-600'}`} />
            <span>Kelola Arsip ({savedMenuList.length})</span>
          </button>
        </div>

        {editingAlert && (
          <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-300 text-sm font-bold text-amber-900 flex items-center justify-between">
            <span>{editingAlert}</span>
            <button
              type="button"
              onClick={handleResetForm}
              className="text-sm text-ink underline font-semibold cursor-pointer ml-2"
            >
              Reset ke Form Kosong
            </button>
          </div>
        )}

        {/* ===================== TAB 1: FORM INPUT / EDIT MENU ===================== */}
        {activeTab === 'input' && (
          <form onSubmit={handlePublish} className="space-y-6">
            {/* Stepper Alur — navigasi cepat ke tiap tahap form */}
            <nav aria-label="Tahapan pengisian arsip" className="bg-white rounded-2xl border border-line p-3">
              <ol className="grid grid-cols-5 gap-1">
                {[
                  { n: 1, label: 'Menu', href: '#alur-1' },
                  { n: 2, label: 'Gizi', href: '#alur-2' },
                  { n: 3, label: 'Foto', href: '#alur-3' },
                  { n: 4, label: 'Alokasi', href: '#alur-4' },
                  { n: 5, label: 'Uraian', href: '#alur-5' },
                ].map((s) => (
                  <li key={s.n}>
                    <a href={s.href} className="flex flex-col items-center gap-1 py-1 rounded-lg hover:bg-brand-soft transition-colors">
                      <span className="w-6 h-6 rounded-full bg-brand text-white text-xs font-bold flex items-center justify-center shrink-0">{s.n}</span>
                      <span className="text-[11px] font-bold text-slate-700 text-center leading-tight">{s.label}</span>
                    </a>
                  </li>
                ))}
              </ol>
            </nav>
            {publishSuccess && (
              <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-sm font-bold text-emerald-800 flex items-center gap-2">
                <Check className="w-5 h-5 text-emerald-600 shrink-0" />
                <span>Arsip menu untuk tanggal {menuDate} berhasil diperbarui & tersimpan!</span>
              </div>
            )}

            {/* ===================== ALUR 1: MENU ===================== */}
            <div id="alur-1" className="app-card rounded-xl p-5 sm:p-7 space-y-5 scroll-mt-20">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2">
                  <div className="w-7 h-7 rounded-lg bg-blue-100 text-ink flex items-center justify-center">
                    <Utensils className="w-4 h-4" />
                  </div>
                  <h2 className="text-sm font-bold text-slate-900 ">
                    1. Menu Makanan & Tanggal Arsip
                  </h2>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleResetForm}
                    className="text-[13px] font-bold text-slate-500 hover:text-blue-600 flex items-center gap-1 cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Reset Form</span>
                  </button>
                  <span className="text-xs text-blue-600 font-bold bg-ink/5 px-2 py-0.5 rounded">Alur 1</span>
                </div>
              </div>

              {/* Tanggal Layanan */}
              <div className="p-3.5 rounded-xl bg-slate-50 border border-line space-y-2">
                <label className="text-sm font-bold text-slate-800 flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-blue-600" />
                  <span>Tanggal Layanan (Bisa Hari Ini, Kemarin, atau Tanggal Lampau):</span>
                </label>

                <div className="flex flex-col sm:flex-row gap-2 items-center">
                  <input
                    type="date"
                    value={menuDate}
                    onChange={(e) => setMenuDate(e.target.value)}
                    className="w-full sm:w-auto px-3.5 py-2 text-sm border border-slate-300 rounded-lg bg-white font-bold text-slate-900 focus:ring-2 focus:ring-blue-600"
                    required
                  />
                  <span className="text-[13px] text-slate-500">
                    *Mengedit tanggal yang sudah ada akan otomatis memperbarui arsip tanggal tersebut.
                  </span>
                </div>
              </div>

              <div>
                <label className="text-sm font-bold text-slate-700 block mb-1">Nama Menu Lengkap</label>
                <input
                  type="text"
                  placeholder="Contoh: Nasi Putih Martabak Telur"
                  value={namaMenu}
                  onChange={(e) => setNamaMenu(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl bg-white focus:ring-2 focus:ring-blue-600"
                  required
                />
              </div>

              {/* Upload Foto Makanan Utama */}
              <div className="p-4 rounded-xl bg-slate-50 border border-line space-y-2.5">
                <div className="flex items-center justify-between">
                  <div>
                    <label className="text-sm font-bold text-slate-900 block">
                      Foto Sajian Porsi Makanan (Tampil di Web Publik)
                    </label>
                    <span className="text-[13px] text-slate-500">
                      Jepret langsung foto piring/box makanan matang.
                    </span>
                  </div>
                  <span className="text-xs font-bold text-emerald-700 flex items-center gap-1 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                    <CloudUpload className="w-3 h-3" /> Auto-Save GDrive
                  </span>
                </div>

                <div className="relative h-44 rounded-xl border-2 border-dashed border-slate-300 bg-white flex items-center justify-center overflow-hidden">
                  {menuPhotoUploading ? (
                    <div className="flex flex-col items-center gap-1.5 text-blue-600">
                      <Loader2 className="w-6 h-6 animate-spin" />
                      <span className="text-sm font-bold">Menyimpan foto ke Google Drive...</span>
                    </div>
                  ) : menuPhotoUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={menuPhotoUrl} alt="Foto Menu" className="w-full h-full object-cover" />
                  ) : (
                    <div className="text-slate-400 flex flex-col items-center gap-1.5 p-4 text-center">
                      <Camera className="w-7 h-7 text-blue-600" />
                      <span className="text-sm font-bold text-slate-700">Tap untuk Jepret / Ambil Foto</span>
                      <span className="text-xs text-slate-400">Otomatis tersimpan langsung di Google Drive SPPG</span>
                    </div>
                  )}
                  <input
                    type="file"
                    accept="image/*"
                    disabled={menuPhotoUploading}
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) handleAutoDriveUpload(file, setMenuPhotoUrl, setMenuPhotoUploading, 'Makanan');
                    }}
                    className="absolute inset-0 opacity-0 cursor-pointer disabled:cursor-not-allowed"
                  />
                </div>

                {menuPhotoUrl && (
                  <div className="flex items-center justify-between text-sm pt-1">
                    <span className="text-emerald-700 font-bold flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" /> Foto Tersimpan Permanen di Google Drive
                    </span>
                    <button
                      type="button"
                      onClick={() => setMenuPhotoUrl(null)}
                      className="text-rose-600 hover:underline inline-flex items-center gap-0.5 cursor-pointer text-[13px]"
                    >
                      <Trash2 className="w-3.5 h-3.5" /> Ganti Foto
                    </button>
                  </div>
                )}
              </div>

              {/* 5 Komponen Makanan */}
              <div className="space-y-2 pt-1">
                <span className="text-sm font-bold text-slate-700 block">
                  Rincian 5 Komponen Pokok Makanan:
                </span>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-sm">
                  <div>
                    <label className="text-xs font-bold text-slate-500 block mb-0.5">1. Karbohidrat</label>
                    <input
                      type="text"
                      placeholder="Nasi Putih"
                      value={components.karbohidrat}
                      onChange={(e) => setComponents({ ...components, karbohidrat: e.target.value })}
                      className="w-full px-2.5 py-2 border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-slate-500 block mb-0.5">2. Lauk Hewani</label>
                    <input
                      type="text"
                      placeholder="Telur Ayam"
                      value={components.laukHewani}
                      onChange={(e) => setComponents({ ...components, laukHewani: e.target.value })}
                      className="w-full px-2.5 py-2 border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-slate-500 block mb-0.5">3. Lauk Nabati</label>
                    <input
                      type="text"
                      placeholder="Tempe"
                      value={components.laukNabati}
                      onChange={(e) => setComponents({ ...components, laukNabati: e.target.value })}
                      className="w-full px-2.5 py-2 border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-slate-500 block mb-0.5">4. Sayur</label>
                    <input
                      type="text"
                      placeholder="Kacang Panjang & Putren"
                      value={components.sayur}
                      onChange={(e) => setComponents({ ...components, sayur: e.target.value })}
                      className="w-full px-2.5 py-2 border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                  <div className="col-span-2 sm:col-span-1">
                    <label className="text-xs font-bold text-slate-500 block mb-0.5">5. Buah</label>
                    <input
                      type="text"
                      placeholder="Kelengkeng"
                      value={components.buah}
                      onChange={(e) => setComponents({ ...components, buah: e.target.value })}
                      className="w-full px-2.5 py-2 border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* ===================== ALUR 2: AKG ===================== */}
            <div id="alur-2" className="app-card rounded-xl p-5 sm:p-7 space-y-5 scroll-mt-20">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2">
                  <div className="w-7 h-7 rounded-lg bg-amber-100 text-amber-700 flex items-center justify-center">
                    <Flame className="w-4 h-4" />
                  </div>
                  <div>
                    <h2 className="text-sm font-bold text-slate-900 ">
                      2. Angka Kandungan Gizi (AKG) — Cukup Isi 2 Kelompok
                    </h2>
                    <span className="text-[13px] text-slate-500">
                      Otomatis mengisi Busui, Bumil, dan Balita di laporan akhir.
                    </span>
                  </div>
                </div>
                <span className="text-xs text-amber-700 font-bold bg-amber-50 px-2 py-0.5 rounded">Alur 2</span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* PORSI BESAR */}
                <div className="p-4 rounded-xl bg-ink/5/50 border border-ink/15 space-y-3">
                  <div className="flex items-center justify-between border-b border-ink/15/80 pb-2">
                    <div>
                      <span className="px-2.5 py-0.5 rounded text-xs font-bold bg-brand text-white">
                        1. PORSI BESAR
                      </span>
                      <span className="text-xs font-bold text-slate-600 block mt-1">
                        SD 4-6 / SMP / SMK / GURU
                      </span>
                    </div>
                    <span className="text-[11px] font-semibold text-ink bg-blue-100 px-2 py-0.5 rounded text-right">
                      Auto-Copy ke:<br />Busui & Bumil
                    </span>
                  </div>

                  <div className="space-y-2 text-sm">
                    <div>
                      <label className="text-xs font-bold text-amber-900 block mb-0.5">Energi (Kkal)</label>
                      <input
                        type="text"
                        inputMode="decimal"
                        value={akgBesar.energyKcal}
                        onChange={(e) => handleAkgBesarChange('energyKcal', e.target.value)}
                        placeholder="Contoh: 746.15"
                        className="w-full px-2.5 py-2 border border-amber-300 rounded-lg bg-white font-bold text-amber-950 focus:ring-1 focus:ring-amber-500"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="text-xs font-bold text-slate-600 block mb-0.5">Protein (g)</label>
                        <input
                          type="text"
                          inputMode="decimal"
                          value={akgBesar.proteinG}
                          onChange={(e) => handleAkgBesarChange('proteinG', e.target.value)}
                          placeholder="Contoh: 24.08"
                          className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white font-bold"
                        />
                      </div>
                      <div>
                        <label className="text-xs font-bold text-slate-600 block mb-0.5">Lemak (g)</label>
                        <input
                          type="text"
                          inputMode="decimal"
                          value={akgBesar.fatG}
                          onChange={(e) => handleAkgBesarChange('fatG', e.target.value)}
                          placeholder="Contoh: 24.32"
                          className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white font-bold"
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="text-xs font-bold text-slate-600 block mb-0.5">Karbo (g)</label>
                        <input
                          type="text"
                          inputMode="decimal"
                          value={akgBesar.carbsG}
                          onChange={(e) => handleAkgBesarChange('carbsG', e.target.value)}
                          placeholder="Contoh: 109.13"
                          className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white font-bold"
                        />
                      </div>
                      <div>
                        <label className="text-xs font-bold text-slate-600 block mb-0.5">Serat (g)</label>
                        <input
                          type="text"
                          inputMode="decimal"
                          value={akgBesar.fiberG}
                          onChange={(e) => handleAkgBesarChange('fiberG', e.target.value)}
                          placeholder="Contoh: 3.31"
                          className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white font-bold"
                        />
                      </div>
                    </div>
                  </div>
                </div>

                {/* PORSI KECIL */}
                <div className="p-4 rounded-xl bg-emerald-50/50 border border-emerald-200 space-y-3">
                  <div className="flex items-center justify-between border-b border-emerald-200/80 pb-2">
                    <div>
                      <span className="px-2.5 py-0.5 rounded text-xs font-bold bg-emerald-600 text-white">
                        2. PORSI KECIL
                      </span>
                      <span className="text-xs font-bold text-slate-600 block mt-1">
                        PAUD / TK / SD 1-3
                      </span>
                    </div>
                    <span className="text-[11px] font-semibold text-emerald-800 bg-emerald-100 px-2 py-0.5 rounded text-right">
                      Auto-Copy ke:<br />Balita 6-60 Bln
                    </span>
                  </div>

                  <div className="space-y-2 text-sm">
                    <div>
                      <label className="text-xs font-bold text-amber-900 block mb-0.5">Energi (Kkal)</label>
                      <input
                        type="text"
                        inputMode="decimal"
                        value={akgKecil.energyKcal}
                        onChange={(e) => handleAkgKecilChange('energyKcal', e.target.value)}
                        placeholder="Contoh: 656.90"
                        className="w-full px-2.5 py-2 border border-amber-300 rounded-lg bg-white font-bold text-amber-950 focus:ring-1 focus:ring-amber-500"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="text-xs font-bold text-slate-600 block mb-0.5">Protein (g)</label>
                        <input
                          type="text"
                          inputMode="decimal"
                          value={akgKecil.proteinG}
                          onChange={(e) => handleAkgKecilChange('proteinG', e.target.value)}
                          placeholder="Contoh: 21.98"
                          className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white font-bold"
                        />
                      </div>
                      <div>
                        <label className="text-xs font-bold text-slate-600 block mb-0.5">Lemak (g)</label>
                        <input
                          type="text"
                          inputMode="decimal"
                          value={akgKecil.fatG}
                          onChange={(e) => handleAkgKecilChange('fatG', e.target.value)}
                          placeholder="Contoh: 23.90"
                          className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white font-bold"
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="text-xs font-bold text-slate-600 block mb-0.5">Karbo (g)</label>
                        <input
                          type="text"
                          inputMode="decimal"
                          value={akgKecil.carbsG}
                          onChange={(e) => handleAkgKecilChange('carbsG', e.target.value)}
                          placeholder="Contoh: 89.86"
                          className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white font-bold"
                        />
                      </div>
                      <div>
                        <label className="text-xs font-bold text-slate-600 block mb-0.5">Serat (g)</label>
                        <input
                          type="text"
                          inputMode="decimal"
                          value={akgKecil.fiberG}
                          onChange={(e) => handleAkgKecilChange('fiberG', e.target.value)}
                          placeholder="Contoh: 3.26"
                          className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white font-bold"
                        />
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* ===================== ALUR 3: DOKUMENTASI (LENGKAP 5 TAHAP) ===================== */}
            <div id="alur-3" className="app-card rounded-xl p-5 sm:p-7 space-y-4 scroll-mt-20">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2">
                  <div className="w-7 h-7 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center">
                    <Camera className="w-4 h-4" />
                  </div>
                  <div>
                    <h2 className="text-sm font-bold text-slate-900 ">
                      3. Dokumentasi Alur Dapur & Distribusi (5 Foto Lengkap)
                    </h2>
                    <span className="text-[13px] text-emerald-700 font-bold flex items-center gap-1">
                      <CloudUpload className="w-3.5 h-3.5" />
                      Auto-upload ke folder Google Drive SPPG
                    </span>
                  </div>
                </div>
                <span className="text-xs text-emerald-700 font-bold bg-emerald-50 px-2 py-0.5 rounded">Alur 3</span>
              </div>

              {/* Grid 5 Foto Dapur Lengkap */}
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3">
                {/* 1. Persiapan */}
                <div className="p-3 rounded-xl bg-slate-50 border border-line text-center space-y-2">
                  <span className="text-[13px] font-bold text-slate-800 block truncate">1. Persiapan Bahan</span>
                  <div className="relative h-28 rounded-lg border border-dashed border-slate-300 bg-white flex items-center justify-center overflow-hidden">
                    {prepUploading ? (
                      <Loader2 className="w-5 h-5 animate-spin text-blue-600" />
                    ) : prepPhotoUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={prepPhotoUrl} alt="Persiapan" className="w-full h-full object-cover" />
                    ) : (
                      <div className="text-slate-400 flex flex-col items-center gap-1">
                        <Camera className="w-5 h-5 text-blue-600" />
                        <span className="text-[11px] font-bold text-slate-700">Jepret Foto</span>
                      </div>
                    )}
                    <input
                      type="file"
                      accept="image/*"
                      disabled={prepUploading}
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) handleAutoDriveUpload(file, setPrepPhotoUrl, setPrepUploading, 'Persiapan');
                      }}
                      className="absolute inset-0 opacity-0 cursor-pointer disabled:cursor-not-allowed"
                    />
                  </div>
                  {prepPhotoUrl && (
                    <button
                      type="button"
                      onClick={() => setPrepPhotoUrl(null)}
                      className="text-rose-600 hover:underline cursor-pointer text-xs block mx-auto"
                    >
                      Hapus
                    </button>
                  )}
                </div>

                {/* 2. Pengolahan */}
                <div className="p-3 rounded-xl bg-slate-50 border border-line text-center space-y-2">
                  <span className="text-[13px] font-bold text-slate-800 block truncate">2. Pengolahan</span>
                  <div className="relative h-28 rounded-lg border border-dashed border-slate-300 bg-white flex items-center justify-center overflow-hidden">
                    {cookUploading ? (
                      <Loader2 className="w-5 h-5 animate-spin text-blue-600" />
                    ) : cookPhotoUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={cookPhotoUrl} alt="Pengolahan" className="w-full h-full object-cover" />
                    ) : (
                      <div className="text-slate-400 flex flex-col items-center gap-1">
                        <Camera className="w-5 h-5 text-blue-600" />
                        <span className="text-[11px] font-bold text-slate-700">Jepret Foto</span>
                      </div>
                    )}
                    <input
                      type="file"
                      accept="image/*"
                      disabled={cookUploading}
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) handleAutoDriveUpload(file, setCookPhotoUrl, setCookUploading, 'Pengolahan');
                      }}
                      className="absolute inset-0 opacity-0 cursor-pointer disabled:cursor-not-allowed"
                    />
                  </div>
                  {cookPhotoUrl && (
                    <button
                      type="button"
                      onClick={() => setCookPhotoUrl(null)}
                      className="text-rose-600 hover:underline cursor-pointer text-xs block mx-auto"
                    >
                      Hapus
                    </button>
                  )}
                </div>

                {/* 3. Pengemasan */}
                <div className="p-3 rounded-xl bg-slate-50 border border-line text-center space-y-2">
                  <span className="text-[13px] font-bold text-slate-800 block truncate">3. Pengemasan Box</span>
                  <div className="relative h-28 rounded-lg border border-dashed border-slate-300 bg-white flex items-center justify-center overflow-hidden">
                    {packUploading ? (
                      <Loader2 className="w-5 h-5 animate-spin text-blue-600" />
                    ) : packPhotoUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={packPhotoUrl} alt="Pengemasan" className="w-full h-full object-cover" />
                    ) : (
                      <div className="text-slate-400 flex flex-col items-center gap-1">
                        <Camera className="w-5 h-5 text-blue-600" />
                        <span className="text-[11px] font-bold text-slate-700">Jepret Foto</span>
                      </div>
                    )}
                    <input
                      type="file"
                      accept="image/*"
                      disabled={packUploading}
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) handleAutoDriveUpload(file, setPackPhotoUrl, setPackUploading, 'Pengemasan');
                      }}
                      className="absolute inset-0 opacity-0 cursor-pointer disabled:cursor-not-allowed"
                    />
                  </div>
                  {packPhotoUrl && (
                    <button
                      type="button"
                      onClick={() => setPackPhotoUrl(null)}
                      className="text-rose-600 hover:underline cursor-pointer text-xs block mx-auto"
                    >
                      Hapus
                    </button>
                  )}
                </div>

                {/* 4. Distribusi */}
                <div className="p-3 rounded-xl bg-slate-50 border border-line text-center space-y-2">
                  <span className="text-[13px] font-bold text-slate-800 block truncate">4. Distribusi</span>
                  <div className="relative h-28 rounded-lg border border-dashed border-slate-300 bg-white flex items-center justify-center overflow-hidden">
                    {distUploading ? (
                      <Loader2 className="w-5 h-5 animate-spin text-blue-600" />
                    ) : distPhotoUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={distPhotoUrl} alt="Distribusi" className="w-full h-full object-cover" />
                    ) : (
                      <div className="text-slate-400 flex flex-col items-center gap-1">
                        <Camera className="w-5 h-5 text-blue-600" />
                        <span className="text-[11px] font-bold text-slate-700">Jepret Foto</span>
                      </div>
                    )}
                    <input
                      type="file"
                      accept="image/*"
                      disabled={distUploading}
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) handleAutoDriveUpload(file, setDistPhotoUrl, setDistUploading, 'Distribusi');
                      }}
                      className="absolute inset-0 opacity-0 cursor-pointer disabled:cursor-not-allowed"
                    />
                  </div>
                  {distPhotoUrl && (
                    <button
                      type="button"
                      onClick={() => setDistPhotoUrl(null)}
                      className="text-rose-600 hover:underline cursor-pointer text-xs block mx-auto"
                    >
                      Hapus
                    </button>
                  )}
                </div>

                {/* 5. Pencucian Ompreng */}
                <div className="p-3 rounded-xl bg-slate-50 border border-line text-center space-y-2">
                  <span className="text-[13px] font-bold text-slate-800 block truncate">5. Pencucian Ompreng</span>
                  <div className="relative h-28 rounded-lg border border-dashed border-slate-300 bg-white flex items-center justify-center overflow-hidden">
                    {washUploading ? (
                      <Loader2 className="w-5 h-5 animate-spin text-blue-600" />
                    ) : washPhotoUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={washPhotoUrl} alt="Pencucian Ompreng" className="w-full h-full object-cover" />
                    ) : (
                      <div className="text-slate-400 flex flex-col items-center gap-1">
                        <Camera className="w-5 h-5 text-blue-600" />
                        <span className="text-[11px] font-bold text-slate-700">Jepret Foto</span>
                      </div>
                    )}
                    <input
                      type="file"
                      accept="image/*"
                      disabled={washUploading}
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) handleAutoDriveUpload(file, setWashPhotoUrl, setWashUploading, 'Pencucian Ompreng');
                      }}
                      className="absolute inset-0 opacity-0 cursor-pointer disabled:cursor-not-allowed"
                    />
                  </div>
                  {washPhotoUrl && (
                    <button
                      type="button"
                      onClick={() => setWashPhotoUrl(null)}
                      className="text-rose-600 hover:underline cursor-pointer text-xs block mx-auto"
                    >
                      Hapus
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* ===================== ALUR 4: ALOKASI ===================== */}
            <div id="alur-4" className="app-card rounded-xl p-5 sm:p-7 space-y-4 scroll-mt-20">
              <div className="flex flex-col items-stretch gap-2 border-b border-slate-100 pb-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
                <div className="flex min-w-0 flex-1 items-center gap-2">
                  <div className="w-7 h-7 rounded-lg bg-purple-100 text-purple-700 flex items-center justify-center">
                    <Users className="w-4 h-4" />
                  </div>
                  <div>
                    <h2 className="text-sm font-bold text-slate-900 ">
                      4. Alokasi Penerima Manfaat (12 Sekolah + 1 Posyandu)
                    </h2>
                    <span className="text-[13px] text-slate-500">
                      Total Master: {totalMasterKuota.toLocaleString('id-ID')} Porsi ({menuDate < '2026-10-12' ? 'Baseline Lama s/d 11 Okt: 1.554' : (menuDate < '2026-10-19' ? 'Periode 12-18 Okt: 1.556' : 'Baseline Baru per 19 Okt: 1.553')}{isKuotaEdited ? ' — Kuota Diedit' : ''}). Atur sekolah libur khusus tanggal ini jika ada.
                    </span>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
                  {isKuotaEditablePeriod && !isEditingKuota && (
                    <button
                      type="button"
                      onClick={() => {
                        const todaySites = getEffectiveBeneficiariesForDate(todayWib(), kuotaHistory);
                        setKuotaDraft(Object.fromEntries(todaySites.map((s) => [s.id, s.masterCount])));
                        setIsEditingKuota(true);
                      }}
                      className="px-3 py-1.5 rounded-lg text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 active:scale-95 transition-all cursor-pointer"
                    >
                      Edit Kuota
                    </button>
                  )}
                  {Object.keys(currentKuotaOverrides).length > 0 && !isEditingKuota && (
                    <button
                      type="button"
                      onClick={async () => {
                        if (window.confirm('Kembalikan Master Kuota ke baseline (total 1.553 Porsi) mulai hari ini? Tanggal sebelumnya tidak berubah.')) {
                          const { history, cloudOk } = await saveKuotaChange({});
                          setKuotaHistory(history);
                          if (!cloudOk) alert('Kuota tersimpan di perangkat ini, tapi gagal terkirim ke cloud. Perangkat lain masih memakai kuota lama — coba simpan lagi saat koneksi stabil.');
                        }
                      }}
                      className="px-3 py-1.5 rounded-lg text-xs font-bold text-rose-700 bg-rose-50 border border-rose-200 hover:bg-rose-100 active:scale-95 transition-all cursor-pointer"
                    >
                      Reset ke Baseline
                    </button>
                  )}
                  <span className="text-xs text-purple-700 font-bold bg-purple-50 px-2 py-0.5 rounded">Alur 4</span>
                </div>
              </div>

              <div className="border border-line rounded-xl overflow-x-auto">
                <div className="max-h-64 overflow-y-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-slate-50 border-b border-line text-slate-700 font-bold text-xs sticky top-0">
                      <tr>
                        <th className="py-2.5 px-2 sm:px-3">Lembaga Sekolah / Posyandu</th>
                        <th className="py-2.5 px-2 sm:px-3 w-20 sm:w-24 hidden sm:table-cell">Tipe</th>
                        <th className="py-2.5 px-2 sm:px-3 w-[4.5rem] sm:w-28 text-right">Master Kuota</th>
                        <th className="py-2.5 px-2 sm:px-3 w-20 sm:w-32 text-center"><span className="sm:hidden">Status</span><span className="hidden sm:inline">Status Hari Ini</span></th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {effectiveSites.map((site) => {
                        const isOverridden = beneficiaryOverrides[site.id]?.condition === 'libur';
                        return (
                          <tr key={site.id} className="hover:bg-slate-50">
                            <td className="py-2 px-2 sm:px-3 font-semibold text-slate-900">{site.name}</td>
                            <td className="py-2 px-2 sm:px-3 text-xs sm:text-sm text-slate-500 hidden sm:table-cell">{site.type}</td>
                            <td className="py-2 px-2 sm:px-3 text-right font-bold text-slate-900">
                              {isEditingKuota ? (
                                <input
                                  type="number"
                                  min={0}
                                  max={9999}
                                  value={kuotaDraft[site.id] ?? site.masterCount}
                                  onChange={(e) => {
                                    const v = parseInt(e.target.value || '0', 10);
                                    setKuotaDraft({ ...kuotaDraft, [site.id]: Number.isNaN(v) ? 0 : Math.max(0, Math.min(9999, v)) });
                                  }}
                                  className="w-14 sm:w-20 px-2 py-1 text-right text-sm font-bold border border-indigo-300 rounded-lg bg-white focus:ring-2 focus:ring-indigo-500"
                                />
                              ) : (
                                <>
                                  {site.masterCount}
                                  {viewedKuotaOverrides[site.id] !== undefined && (
                                    <span className="ml-1 text-[10px] font-bold text-indigo-600 align-middle">• diedit</span>
                                  )}
                                </>
                              )}
                            </td>
                            <td className="py-2 px-2 sm:px-3 text-center">
                              <button
                                type="button"
                                onClick={() => {
                                  const current = beneficiaryOverrides[site.id];
                                  if (current?.condition === 'libur') {
                                    const updated = { ...beneficiaryOverrides };
                                    delete updated[site.id];
                                    setBeneficiaryOverrides(updated);
                                  } else {
                                    setBeneficiaryOverrides({
                                      ...beneficiaryOverrides,
                                      [site.id]: { condition: 'libur', effectiveCount: 0, reason: 'Libur Sekolah' },
                                    });
                                  }
                                }}
                                className={`px-2 py-0.5 rounded text-xs font-bold cursor-pointer transition-all whitespace-nowrap ${
                                  isOverridden
                                    ? 'bg-rose-100 text-rose-800 border border-rose-200'
                                    : 'bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-100'
                                }`}
                              >
                                {isOverridden ? (<><span className="sm:hidden">Libur</span><span className="hidden sm:inline">Libur (0 Porsi)</span></>) : (<><span className="sm:hidden">Aktif</span><span className="hidden sm:inline">Aktif Distribusi</span></>)}
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {isEditingKuota && (
                <div className="flex flex-col sm:flex-row items-center justify-end gap-2 pt-1">
                  <span className="text-xs text-slate-500 mr-auto">
                    Total baru: {Object.values(kuotaDraft).reduce((a, b) => a + b, 0).toLocaleString('id-ID')} Porsi — berlaku mulai hari ini. Distribusi tanggal sebelumnya tidak berubah.
                  </span>
                  <button
                    type="button"
                    onClick={() => setIsEditingKuota(false)}
                    className="px-4 py-2 rounded-xl text-sm font-bold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 transition-colors cursor-pointer"
                  >
                    Batal
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      const baselineSites = getBeneficiariesForDate(todayWib());
                      const cleaned: Record<string, number> = {};
                      for (const s of baselineSites) {
                        const v = kuotaDraft[s.id];
                        if (v !== undefined && v !== s.masterCount) cleaned[s.id] = v;
                      }
                      const { history, cloudOk } = await saveKuotaChange(cleaned);
                      setKuotaHistory(history);
                      setIsEditingKuota(false);
                      if (!cloudOk) alert('Kuota tersimpan di perangkat ini, tapi gagal terkirim ke cloud. Perangkat lain masih memakai kuota lama — coba simpan lagi saat koneksi stabil.');
                    }}
                    className="px-5 py-2 rounded-xl text-sm font-bold text-white bg-indigo-600 hover:bg-indigo-700 active:scale-95 transition-all shadow-sm cursor-pointer"
                  >
                    Simpan Kuota
                  </button>
                </div>
              )}
            </div>

            {/* ===================== ALUR 5: URAIAN KEGIATAN ===================== */}
            <div id="alur-5" className="app-card rounded-xl p-5 sm:p-7 space-y-4 scroll-mt-20">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2">
                  <div className="w-7 h-7 rounded-lg bg-indigo-100 text-indigo-700 flex items-center justify-center">
                    <FileText className="w-4 h-4" />
                  </div>
                  <div>
                    <h2 className="text-sm font-bold text-slate-900 ">
                      5. Uraian Kegiatan Operasional Dapur & Distribusi
                    </h2>
                    <span className="text-[13px] text-slate-500">
                      Log urutan tahapan kerja persiapan, masak, packing, dan keberangkatan armada.
                    </span>
                  </div>
                </div>
                <span className="text-xs text-indigo-700 font-bold bg-indigo-50 px-2 py-0.5 rounded">Alur 5</span>
              </div>

              <div>
                <label className="text-sm font-bold text-slate-700 block mb-1">
                  Catatan / Log Uraian Kegiatan:
                </label>
                <textarea
                  rows={9}
                  value={uraianKegiatan}
                  onChange={(e) => setUraianKegiatan(e.target.value)}
                  className="w-full p-3 text-sm border border-slate-300 rounded-xl bg-white focus:ring-2 focus:ring-blue-600 leading-relaxed font-sans"
                />
              </div>
            </div>

            {/* Action Footer */}
            <div className="space-y-3 pt-2">
              <div className="flex flex-col sm:flex-row items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="w-full sm:w-auto px-6 py-3.5 rounded-[0.625rem] text-sm font-bold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 transition-colors flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Printer className="w-4 h-4 text-slate-600" />
                  <span>Cetak Laporan Lengkap</span>
                </button>

                <button
                  type="submit"
                  disabled={isSubmitting || menuPhotoUploading || prepUploading || cookUploading || packUploading || distUploading || washUploading}
                  className="w-full sm:w-auto px-10 py-3.5 rounded-[0.625rem] text-sm font-bold text-white bg-ink hover:bg-ink-soft active:scale-95 transition-all shadow-sm flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed select-none"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin text-white" />
                      <span>Menyimpan & Menyinkronkan...</span>
                    </>
                  ) : (
                    <>
                      <Save className="w-4 h-4" />
                      <span>Simpan & Rilis Laporan Harian</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </form>
        )}

        {/* ===================== TAB 2: PANEL KELOLA & EDIT ARSIP ===================== */}
        {activeTab === 'list' && (
          <div className="app-card rounded-xl p-5 sm:p-7 space-y-4">
            <div className="flex items-center justify-between border-b border-line pb-3">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Daftar Arsip Operasional Tersimpan
                </h2>
                <span className="text-sm text-slate-500">
                  Klik tombol <strong>Edit</strong> untuk mengubah data menu, foto, atau AKG tanggal tertentu.
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  handleResetForm();
                  setActiveTab('input');
                }}
                className="px-3 py-1.5 rounded-lg text-sm font-bold text-white bg-ink hover:bg-ink-soft cursor-pointer"
              >
                + Input Menu Baru
              </button>
            </div>

            {savedMenuList.length === 0 ? (
              <div className="p-8 text-center text-slate-400 text-sm border-2 border-dashed border-line rounded-xl">
                Belum ada arsip yang tersimpan. Silakan isi form di tab &quot;Form Input / Edit&quot;.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {savedMenuList.map((menu) => (
                  <div key={menu.date} className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50 p-2 rounded-xl transition-colors">
                    <div className="space-y-1 min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="px-2 py-0.5 rounded text-xs font-bold bg-blue-100 text-ink">
                          {menu.date}
                        </span>
                        <span className="text-sm font-bold text-slate-900 truncate">
                          {menu.title}
                        </span>
                      </div>
                      <p className="text-[13px] text-slate-500 truncate">
                        Karbo: {menu.components?.karbohidrat || '-'} • Hewani: {menu.components?.laukHewani || '-'} • Sayur: {menu.components?.sayur || '-'}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                      <button
                        type="button"
                        onClick={() => handleLoadMenuToEdit(menu)}
                        className="px-3 py-1.5 rounded-lg text-sm font-bold text-ink bg-ink/5 border border-ink/15 hover:bg-ink/10 transition-colors flex items-center gap-1 cursor-pointer"
                      >
                        <Edit className="w-3.5 h-3.5" />
                        <span>Edit Arsip Ini</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteMenu(menu.date)}
                        className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 border border-transparent hover:border-rose-200 transition-colors cursor-pointer"
                        title="Hapus Arsip"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </main>

      <BottomTabs />
    </div>
  );
}
