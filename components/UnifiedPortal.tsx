'use client';

import React, { useState, useEffect, useMemo, useRef } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import {
  INITIAL_MENU_HISTORY,
  DailyMenuRecord,
  getEffectiveBeneficiariesForDate,
  loadKuotaHistory,
  loadEffectiveKuotaHistory,
  mergeKuotaHistory,
  KUOTA_HISTORY_SEED,
  type KuotaHistoryEntry,
} from '@/lib/data';
import {
  Calendar as CalendarIcon,
  Printer,
  ChevronLeft,
  ChevronRight,
  X,
  FileSpreadsheet,
  Search,
  Lock,
  Unlock,
  KeyRound,
  ShieldAlert,
  Users,
  Utensils,
  Download,
  Plus,
  Edit2,
  Save,
  CheckCircle2,
  UserCheck,
  Archive,
  Table as TableIcon,
  ArrowUpRight,
  ExternalLink,
  Boxes,
} from 'lucide-react';
import { TopNav, BottomTabs } from '@/components/SiteNav';
import { PageHeader } from '@/components/Design';
import { fetchMenusFromCloud } from '@/lib/cloudSync';
import { verifyPin, hasValidSession, clearSession } from '@/lib/auth';
import staticMenusData from '@/lib/staticMenus.json';
import {
  AttendanceEntry,
  AttendanceStatus,
  VolunteerProfile,
  DEFAULT_ROSTER_40,
  DUTY_SECTIONS,
  buildDailyEntries,
  normalizeAttendanceEntry,
  mergeAttendanceDay,
  mergeCloudRecordsIntoLedger,
  calculatePeriodSummary,
  createAttendanceCsv,
  createAttendanceMonthlySummaryCsv,
  createAttendanceWeeklyMatrixCsv,
  formatRupiah,
  formatIndoDate,
  getWeekDays,
  toIsoDateLocal,
  loadRosterFromStorage,
  saveRosterToStorage,
  loadLedgerFromStorage,
  saveLedgerToStorage,
} from '@/lib/attendance';

// Foto valid: harus data URL gambar dan panjangnya wajar (foto asli 10-25 KB).
// Base64 pendek (< 2 KB) berarti capture kamera gagal / gambar kosong.
function isValidPhoto(photo: unknown): photo is string {
  if (!photo || typeof photo !== 'string') return false;
  if (!photo.startsWith('data:image/')) return false;
  return photo.length >= 2048;
}

export type MainCategory = 'arsip' | 'absensi';
export type AbsensiSubTab = 'harian' | 'rekap' | 'arsip' | 'roster';

export interface UnifiedPortalProps {
  initialCategory?: MainCategory;
}

export function UnifiedPortal({ initialCategory = 'arsip' }: UnifiedPortalProps) {
  const [isDrawerOpen, setIsDrawerOpen] = useState<boolean>(false);

  // =============================================================
  // KATEGORI 1: ARSIP OPERASIONAL MBG
  // =============================================================
  const [menuHistory, setMenuHistory] = useState<DailyMenuRecord[]>(
    (staticMenusData as unknown as DailyMenuRecord[]) || INITIAL_MENU_HISTORY
  );
  const [selectedDate, setSelectedDate] = useState<string>(
    initialCategory === 'absensi'
      ? toIsoDateLocal(new Date())
      : (staticMenusData && staticMenusData.length > 0 ? staticMenusData[0].date : '2026-10-21')
  );
  // Master Kuota yang diedit dari halaman Operator (Alur 4) — dibaca ulang tiap ganti tanggal
  const [kuotaHistory, setKuotaHistory] = useState<KuotaHistoryEntry[]>([]);
  useEffect(() => {
    const refresh = () => setKuotaHistory(mergeKuotaHistory(KUOTA_HISTORY_SEED, loadKuotaHistory()));
    refresh();
    loadEffectiveKuotaHistory().then(setKuotaHistory).catch(() => {});
    window.addEventListener('storage', refresh);
    return () => window.removeEventListener('storage', refresh);
  }, [selectedDate]);
  const [showCalendarModal, setShowCalendarModal] = useState<boolean>(false);
  const [calendarMonth, setCalendarMonth] = useState<number>(9);
  const [calendarYear, setCalendarYear] = useState<number>(2026);

  // Proteksi PIN Cetak Menu
  const [showPinModalMenu, setShowPinModalMenu] = useState<boolean>(false);
  const [inputPinMenu, setInputPinMenu] = useState<string>('');
  const [pinErrorMenu, setPinErrorMenu] = useState<string>('');

  const handleVerifyPinMenu = async (e: React.FormEvent) => {
    e.preventDefault();
    const result = await verifyPin(inputPinMenu.trim(), 'operator');
    if (result.ok) {
      setShowPinModalMenu(false);
      setInputPinMenu('');
      setPinErrorMenu('');
      setTimeout(() => window.print(), 300);
    } else if (result.reason === 'wrong') {
      setPinErrorMenu('PIN verifikasi salah! Khusus operator resmi.');
    } else if (result.reason === 'rate_limited') {
      setPinErrorMenu('Terlalu banyak percobaan salah. Coba lagi dalam 10 menit.');
    } else {
      setPinErrorMenu('Verifikasi PIN belum dikonfigurasi di server. Hubungi pengurus SPPG.');
    }
  };

  useEffect(() => {
    try {
      const storedV1 = localStorage.getItem('sppg_synced_menus');
      const storedV2 = localStorage.getItem('sppg_synced_menus_v2');
      const listV1 = storedV1 ? JSON.parse(storedV1) : [];
      const listV2 = storedV2 ? JSON.parse(storedV2) : [];
      const byDate = new Map<string, DailyMenuRecord>();
      (Array.isArray(listV2) ? listV2 : []).forEach((m: DailyMenuRecord) => { if (m?.date) byDate.set(m.date, m); });
      (Array.isArray(listV1) ? listV1 : []).forEach((m: DailyMenuRecord) => { if (m?.date) byDate.set(m.date, m); });
      const combined = Array.from(byDate.values()).sort(
        (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()
      );
      if (combined.length > 0) {
        setMenuHistory(combined);
        if (initialCategory !== 'absensi') {
          setSelectedDate(combined[0].date);
        }
      }
    } catch {
      // fallback
    }

    fetchMenusFromCloud().then((cloudMenus) => {
      if (cloudMenus && cloudMenus.length > 0) {
        setMenuHistory((prev) => {
          /* CLOUD MENANG untuk tanggal yang ada di cloud (sama seperti
             PortalHome & Panel Operator). Lokal hanya melengkapi foto yang
             kosong di cloud dan mempertahankan tanggal yang hanya ada di
             lokal. Dulu lokal yang menang, jadi edit menu dari perangkat
             lain tidak pernah terlihat di halaman ini. */
          const byDate = new Map<string, DailyMenuRecord>();
          prev.forEach((localItem) => byDate.set(localItem.date, localItem));
          cloudMenus.forEach((c) => {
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
          return Array.from(byDate.values()).sort(
            (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()
          );
        });
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const currentMenu = useMemo(() => {
    return menuHistory.find((m) => m.date === selectedDate);
  }, [menuHistory, selectedDate]);

  const rawBeneficiaries = useMemo(() => getEffectiveBeneficiariesForDate(selectedDate, kuotaHistory), [selectedDate, kuotaHistory]);
  const activeBeneficiaries = useMemo(() => {
    return rawBeneficiaries.map((site) => {
      const override = currentMenu?.overrides?.find((o) => o.siteId === site.id);
      if (override && override.condition === 'libur') {
        return { ...site, masterCount: 0, reason: override.reason || 'Libur' };
      }
      if (override && override.condition === 'penyesuaian') {
        return { ...site, masterCount: override.effectiveCount, reason: override.reason };
      }
      return site;
    });
  }, [rawBeneficiaries, currentMenu]);

  const totalMaster = useMemo(() => {
    return activeBeneficiaries.reduce((acc, site) => acc + site.masterCount, 0);
  }, [activeBeneficiaries]);

  // Calendar Helpers
  const daysInMonth = new Date(calendarYear, calendarMonth + 1, 0).getDate();
  const firstDayOfWeek = new Date(calendarYear, calendarMonth, 1).getDay();
  const monthNames = [
    'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
    'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
  ];
  const availableDatesSet = useMemo(() => new Set(menuHistory.map((m) => m.date)), [menuHistory]);

  const prevMonth = () => {
    if (calendarMonth === 0) {
      setCalendarMonth(11);
      setCalendarYear((y) => y - 1);
    } else {
      setCalendarMonth((m) => m - 1);
    }
  };
  const nextMonth = () => {
    if (calendarMonth === 11) {
      setCalendarMonth(0);
      setCalendarYear((y) => y + 1);
    } else {
      setCalendarMonth((m) => m + 1);
    }
  };

  // =============================================================
  // KATEGORI 2: ABSENSI & SDM RELAWAN
  // =============================================================
  const [roster, setRoster] = useState<VolunteerProfile[]>(DEFAULT_ROSTER_40);
  const [ledger, setLedger] = useState<AttendanceEntry[]>([]);
  const [currentDayDraft, setCurrentDayDraft] = useState<AttendanceEntry[]>([]);
  const [isDirty, setIsDirty] = useState<boolean>(false);
  const isDirtyRef = useRef<boolean>(false);
  const [saveToast, setSaveToast] = useState<string | null>(null);

  const [absensiSubTab, setAbsensiSubTab] = useState<AbsensiSubTab>('harian');
  const [rekapPeriod, setRekapPeriod] = useState<'harian' | 'mingguan' | 'bulanan'>('harian');
  const [selectedMonth, setSelectedMonth] = useState<string>(() => toIsoDateLocal(new Date()).slice(0, 7));

  const [searchName, setSearchName] = useState<string>('');
  const [filterSection, setFilterSection] = useState<string>('Semua');
  const [searchArsip, setSearchArsip] = useState<string>('');

  const [editingVolunteer, setEditingVolunteer] = useState<VolunteerProfile | null>(null);
  const [showAddModal, setShowAddModal] = useState<boolean>(false);
  const [showPrintModalAbsensi, setShowPrintModalAbsensi] = useState<boolean>(false);
  const [showPrintWeeklyModal, setShowPrintWeeklyModal] = useState<boolean>(false);
  const [printDateTarget, setPrintDateTarget] = useState<string>(() => toIsoDateLocal(new Date()));

  // Proteksi PIN Gaji
  const [isSalaryUnlocked, setIsSalaryUnlocked] = useState<boolean>(false);
  const [showPinModalSalary, setShowPinModalSalary] = useState<boolean>(false);
  const [pinInputSalary, setPinInputSalary] = useState<string>('');
  const [pinErrorSalary, setPinErrorSalary] = useState<string>('');
  const [pinPendingActionSalary, setPinPendingActionSalary] = useState<'unlock' | 'print' | 'print-weekly' | 'export' | null>(null);

  // Modal Foto Selfie Presensi Realtime
  const [viewingPhotoModal, setViewingPhotoModal] = useState<{ url: string; name: string; time: string; distance?: number } | null>(null);

  // Form states Roster
  const [newPersonName, setNewPersonName] = useState<string>('');
  const [newPersonSection, setNewPersonSection] = useState<string>('Pemorsian');
  const [newPersonRate, setNewPersonRate] = useState<string>('100000');
  const [newPersonCheckIn, setNewPersonCheckIn] = useState<string>('04:00');
  const [newPersonCheckOut, setNewPersonCheckOut] = useState<string>('12:00');

  const [editNameInput, setEditNameInput] = useState<string>('');
  const [editRateInput, setEditRateInput] = useState<string>('');
  const [editSectionInput, setEditSectionInput] = useState<string>('');
  const [editCheckInInput, setEditCheckInInput] = useState<string>('');
  const [editCheckOutInput, setEditCheckOutInput] = useState<string>('');
  const [editIsActiveInput, setEditIsActiveInput] = useState<boolean>(true);
  const [editNotesInput, setEditNotesInput] = useState<string>('');

  useEffect(() => {
    const loadedRoster = loadRosterFromStorage();
    let loadedLedger = loadLedgerFromStorage(loadedRoster);

    // Pembersihan otomatis data uji coba v-3 Dewi Agustina Izin di 2026-10-27
    loadedLedger = loadedLedger.filter((e) => !(e.date === '2026-10-27' && e.volunteerId === 'v-3' && e.notes === 'Izin'));
    saveLedgerToStorage(loadedLedger);

    setRoster(loadedRoster);
    setLedger(loadedLedger);

    // Pulihkan status buka upah dari sesi (token diverifikasi ke server)
    hasValidSession('operator')
      .then((valid) => {
        if (valid) setIsSalaryUnlocked(true);
      })
      .catch(() => {});

    let activeDate = selectedDate;
    if (typeof window !== 'undefined') {
      try {
        const params = new URLSearchParams(window.location.search);
        const qDate = params.get('date');
        if (qDate) {
          activeDate = qDate;
          setSelectedDate(qDate);
        } else if (initialCategory === 'absensi') {
          activeDate = toIsoDateLocal(new Date());
          setSelectedDate(activeDate);
        }
      } catch {}
    }

    // Inisialisasi draft langsung dari loadedLedger yang ada di storage
    let dayEntries = loadedLedger.filter((entry) => entry.date === activeDate);
    if (dayEntries.length > 0) {
      dayEntries = dayEntries.map((e) => {
        if (e.volunteerId === 'v-1') {
          return {
            ...e,
            scheduledIn: '00:00',
            scheduledOut: '23:59',
            checkOut: (e.checkOut === '13:00' || !e.checkOut) ? '23:59' : e.checkOut,
          };
        }
        return e;
      });
      setCurrentDayDraft(dayEntries);
    } else {
      const fresh = buildDailyEntries(loadedRoster, activeDate);
      if (activeDate > todayDateStr) {
        setCurrentDayDraft(
          fresh.map((e) => ({
            ...e,
            status: 'Libur' as AttendanceStatus,
            earnedAmount: 0,
            paid: false,
            notes: 'Belum Terlewati',
          }))
        );
      } else {
        setCurrentDayDraft(fresh);
      }
    }
    prevSelectedDateRef.current = activeDate;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const todayDateStr = useMemo(() => toIsoDateLocal(new Date()), []);

  // Reset draft HANYA saat tanggal berganti — BUKAN setiap ledger berubah.
  const prevSelectedDateRef = useRef<string | null>(null);
  useEffect(() => {
    if (prevSelectedDateRef.current === selectedDate) return;
    prevSelectedDateRef.current = selectedDate;

    let dayEntries = ledger.filter((entry) => entry.date === selectedDate);
    if (dayEntries.length > 0) {
      dayEntries = dayEntries.map((e) => {
        if (e.volunteerId === 'v-1') {
          return {
            ...e,
            scheduledIn: '00:00',
            scheduledOut: '23:59',
            checkOut: (e.checkOut === '13:00' || !e.checkOut) ? '23:59' : e.checkOut,
          };
        }
        return e;
      });
      setCurrentDayDraft(dayEntries);
    } else {
      // Jika tanggal hari ini atau masa lalu: inisialisasi draft kerja.
      // Jika tanggal masa depan: jangan auto-hadirkan, biarkan kosong/status future
      const fresh = buildDailyEntries(roster, selectedDate);
      if (selectedDate > todayDateStr) {
        // Tanggal masa depan: default status belum operasional (kosongkan upah)
        const futureClean = fresh.map((e) => ({
          ...e,
          status: 'Libur' as AttendanceStatus,
          earnedAmount: 0,
          paid: false,
          notes: 'Belum Terlewati',
        }));
        setCurrentDayDraft(futureClean);
      } else {
        setCurrentDayDraft(fresh);
      }
    }
    setIsDirty(false);
  }, [selectedDate, ledger, roster, todayDateStr]);

  const rosterMap = useMemo(() => new Map<string, VolunteerProfile>(roster.map((v) => [v.id, v])), [roster]);

  const activeRosterCount = useMemo(() => roster.filter((p) => p.isActive).length, [roster]);
  const nonActiveRosterCount = useMemo(() => roster.filter((p) => !p.isActive).length, [roster]);
  const totalRosterPlafon = useMemo(() => roster.filter((p) => p.isActive).reduce((acc, curr) => acc + curr.dailyRate, 0), [roster]);

  const weekDays = useMemo(() => getWeekDays(selectedDate), [selectedDate]);

  // Sinkronisasi Presensi Realtime Mandiri dari Cloudflare KV
  // Menulis ke currentDayDraft (tabel harian) DAN ledger (rekap harian/mingguan/bulanan + cetak SPJ)
  useEffect(() => {
    let isCancelled = false;
    const fetchCloudAttendance = async () => {
      // JANGAN timpa draft jika operator sedang aktif mengedit di layar (misal klik Hadirkan Semua)
      if (isDirtyRef.current) return;
      try {
        const res = await fetch(`https://sppg-sync-worker.cilokesteh.workers.dev/api/attendance?date=${selectedDate}`);
        if (!res.ok) return;
        const data = await res.json();
        if (data.success && Array.isArray(data.records) && data.records.length > 0 && !isCancelled) {
          interface CloudRecord {
            volunteerId: string;
            time?: string;
            checkInTime?: string;
            checkOutTime?: string;
            photoUrl?: string;
            checkInPhoto?: string;
            distanceMeters?: number;
            isWithinRadius?: boolean;
            status?: AttendanceStatus;
            notes?: string;
            paid?: boolean;
            earnedAmount?: number;
          }
          const cloudMap = new Map<string, CloudRecord>(data.records.map((r: CloudRecord) => [r.volunteerId, r]));
          setCurrentDayDraft((prev) => {
            return prev.map((entry) => {
              const cloud = cloudMap.get(entry.volunteerId);
              if (cloud) {
                const person = rosterMap.get(entry.volunteerId);
                const cloudStatus = (cloud.status as AttendanceStatus) || 'Hadir';
                const isPresent = cloudStatus === 'Hadir' && (person ? person.isActive : true);
                const isAslap = entry.volunteerId === 'v-1';
                const finalCheckOut = cloud.checkOutTime || (isAslap ? '23:59' : (entry.checkOut === '13:00' ? person?.defaultCheckOut : entry.checkOut) || person?.defaultCheckOut || '');
                return {
                  ...entry,
                  status: cloudStatus,
                  checkIn: cloud.checkInTime || cloud.time || (isAslap ? '00:00' : entry.checkIn),
                  checkOut: finalCheckOut,
                  earnedAmount: person ? (isPresent ? person.dailyRate : 0) : (cloud.earnedAmount ?? entry.earnedAmount),
                  notes: cloud.notes || (cloud.isWithinRadius
                    ? `📍 Realtime Selfie (${cloud.distanceMeters ?? 0}m)`
                    : `⚠️ Luar Dapur (${cloud.distanceMeters ?? 0}m)`),
                  photoUrl: isValidPhoto(cloud.checkInPhoto || cloud.photoUrl)
                    ? (cloud.checkInPhoto || cloud.photoUrl)
                    : entry.photoUrl,
                  distanceMeters: cloud.distanceMeters ?? entry.distanceMeters,
                  isWithinRadius: cloud.isWithinRadius ?? entry.isWithinRadius,
                  paid: cloud.paid ?? entry.paid,
                };
              }
              return entry;
            });
          });

          // TULIS KE LEDGER — sumber data rekap harian, mingguan, bulanan, dan cetak SPJ
          setLedger((prevLedger) => {
            const others = prevLedger.filter((e) => e.date !== selectedDate);
            const dayEntries = prevLedger.filter((e) => e.date === selectedDate);
            const dayMap = new Map(dayEntries.map((e) => [e.volunteerId, e]));

            cloudMap.forEach((cloud, volunteerId) => {
              const person = rosterMap.get(volunteerId);
              if (!person) return;
              const existing = dayMap.get(volunteerId);
              const cloudStatus = (cloud.status as AttendanceStatus) || 'Hadir';
              const isPresent = cloudStatus === 'Hadir' && person.isActive;
              const isAslap = volunteerId === 'v-1';
              const base =
                existing ||
                ({
                  id: `${selectedDate}:${volunteerId}`,
                  volunteerId,
                  date: selectedDate,
                  status: cloudStatus,
                  checkIn: isAslap ? '00:00' : person.defaultCheckIn,
                  checkOut: isAslap ? '23:59' : person.defaultCheckOut,
                  earnedAmount: isPresent ? person.dailyRate : 0,
                  notes: '',
                } as AttendanceEntry);
              const finalCheckOut = cloud.checkOutTime || (isAslap ? '23:59' : (base.checkOut === '13:00' ? person.defaultCheckOut : base.checkOut) || person.defaultCheckOut);
              dayMap.set(volunteerId, {
                ...base,
                status: cloudStatus,
                checkIn: cloud.checkInTime || cloud.time || (isAslap ? '00:00' : base.checkIn),
                checkOut: finalCheckOut,
                earnedAmount: isPresent ? person.dailyRate : 0,
                notes: cloud.notes || (cloud.isWithinRadius
                  ? `📍 Realtime Selfie (${cloud.distanceMeters ?? 0}m)`
                  : `⚠️ Luar Dapur (${cloud.distanceMeters ?? 0}m)`),
                photoUrl: isValidPhoto(cloud.checkInPhoto || cloud.photoUrl)
                  ? (cloud.checkInPhoto || cloud.photoUrl)
                  : base.photoUrl,
                distanceMeters: cloud.distanceMeters ?? base.distanceMeters,
                isWithinRadius: cloud.isWithinRadius ?? base.isWithinRadius,
                paid: cloud.paid ?? base.paid,
              });
            });

            return [...others, ...Array.from(dayMap.values())];
          });
        }
      } catch (err) {
        console.warn('Realtime cloud attendance sync error:', err);
      }
    };

    fetchCloudAttendance();
    const interval = setInterval(fetchCloudAttendance, 5000); // Polling cepat 5 detik
    return () => {
      isCancelled = true;
      clearInterval(interval);
    };
  }, [selectedDate, rosterMap]);

  // Sinkronisasi MULTI-TANGGAL untuk rekap mingguan & bulanan
  // Menarik presensi realtime semua tanggal dalam rentang minggu aktif
  useEffect(() => {
    let isCancelled = false;

    const fetchWeekCloud = async () => {
      const weekStart = weekDays[0]?.date;
      const weekEnd = weekDays[weekDays.length - 1]?.date;
      if (!weekStart || !weekEnd) return;

      // Kumpulkan tanggal Senin..hari ini (jangan menarik tanggal masa depan)
      const dates: string[] = [];
      const cur = new Date(`${weekStart}T12:00:00`);
      const end = new Date(`${weekEnd}T12:00:00`);
      const today = todayDateStr;
      while (cur <= end) {
        const iso = toIsoDateLocal(cur);
        if (iso <= today) dates.push(iso);
        cur.setDate(cur.getDate() + 1);
      }

      const results = await Promise.all(
        dates.map(async (d) => {
          try {
            const r = await fetch(`https://sppg-sync-worker.cilokesteh.workers.dev/api/attendance?date=${d}`);
            if (!r.ok) return null;
            const j = await r.json();
            if (j?.success && Array.isArray(j.records)) return { date: d, records: j.records };
          } catch {
            /* abaikan tanggal yang gagal */
          }
          return null;
        })
      );

      if (isCancelled) return;
      const valid = results.filter(Boolean) as { date: string; records: Record<string, unknown>[] }[];
      if (valid.length === 0) return;

      // Satu-satunya merge cloud → ledger (lib/attendance.ts): status ikut
      // record cloud, tidak pernah dipaksa 'Hadir'.
      setLedger((prevLedger) => mergeCloudRecordsIntoLedger(prevLedger, valid, rosterMap));
    };

    fetchWeekCloud();
    const interval = setInterval(fetchWeekCloud, 20000); // Rekap mingguan: refresh 20 detik
    return () => {
      isCancelled = true;
      clearInterval(interval);
    };
  }, [weekDays, rosterMap, todayDateStr]);

  // Sinkronisasi BULANAN — rekap bulanan butuh semua tanggal dalam bulan aktif,
  // bukan cuma minggu berjalan. Ledger lokal saja tidak cukup kalau ada tanggal
  // yang belum pernah dibuka/disimpan di perangkat ini: tanggal-tanggal itu
  // hanya ada di Cloudflare KV. Sekali tarik tiap ganti bulan / buka tab bulanan.
  useEffect(() => {
    if (absensiSubTab !== 'rekap' || rekapPeriod !== 'bulanan') return;
    let isCancelled = false;

    const fetchMonthCloud = async () => {
      const [y, m] = selectedMonth.split('-').map(Number);
      if (!y || !m) return;
      const daysInMonth = new Date(y, m, 0).getDate();
      const dates: string[] = [];
      for (let d = 1; d <= daysInMonth; d++) {
        const iso = `${selectedMonth}-${String(d).padStart(2, '0')}`;
        if (iso <= todayDateStr) dates.push(iso);
      }
      if (dates.length === 0) return;

      const results = await Promise.all(
        dates.map(async (d) => {
          try {
            const r = await fetch(`https://sppg-sync-worker.cilokesteh.workers.dev/api/attendance?date=${d}`);
            if (!r.ok) return null;
            const j = await r.json();
            if (j?.success && Array.isArray(j.records)) return { date: d, records: j.records };
          } catch {
            /* abaikan tanggal yang gagal */
          }
          return null;
        })
      );

      if (isCancelled) return;
      const valid = results.filter(Boolean) as { date: string; records: Record<string, unknown>[] }[];
      if (valid.length === 0) return;
      setLedger((prevLedger) => mergeCloudRecordsIntoLedger(prevLedger, valid, rosterMap));
    };

    fetchMonthCloud();
    return () => {
      isCancelled = true;
    };
  }, [absensiSubTab, rekapPeriod, selectedMonth, rosterMap, todayDateStr]);

  const absentPersonnel = useMemo(() => {
    return currentDayDraft
      .filter((entry) => entry.status === 'Izin' || entry.status === 'Sakit' || entry.status === 'Alpha')
      .map((entry) => {
        const person = rosterMap.get(entry.volunteerId);
        return {
          id: entry.volunteerId,
          no: person?.no ?? 0,
          name: person?.name || entry.volunteerId,
          status: entry.status,
          section: person?.dutySection || '',
          notes: entry.notes,
        };
      })
      .sort((a, b) => a.no - b.no);
  }, [currentDayDraft, rosterMap]);

  // Toggle Status Presensi Fleksibel (Hadir, Izin, Sakit, Alpha) - Bisa diklik ulang / reversal jika salah klik
  const handleSelectStatus = (volunteerId: string, status: AttendanceStatus) => {
    const person = rosterMap.get(volunteerId);
    if (!person || !person.isActive) return;

    setCurrentDayDraft((prev) =>
      prev.map((entry) => {
        if (entry.volunteerId === volunteerId) {
          // Jika status yang sama diklik lagi, bisa uncheck kembali ke Belum Absen
          const nextStatus = entry.status === status ? ('Belum Absen' as AttendanceStatus) : status;
          const isPresent = nextStatus === 'Hadir';

          const raw = {
            ...entry,
            status: nextStatus,
            checkIn: isPresent ? (entry.checkIn || person.defaultCheckIn) : '',
            checkOut: isPresent ? (entry.checkOut || person.defaultCheckOut) : '',
            earnedAmount: isPresent ? person.dailyRate : 0,
            paid: isPresent ? entry.paid : false,
            notes: nextStatus === 'Belum Absen' ? '' : (entry.notes || nextStatus),
          };
          return normalizeAttendanceEntry(raw, person);
        }
        return entry;
      })
    );
    setIsDirty(true);
    isDirtyRef.current = true;
  };

  const handleUpdateNotes = (volunteerId: string, notes: string) => {
    setCurrentDayDraft((prev) =>
      prev.map((entry) => (entry.volunteerId === volunteerId ? { ...entry, notes } : entry))
    );
    setIsDirty(true);
    isDirtyRef.current = true;
  };

  const handleTogglePaid = (volunteerId: string) => {
    setCurrentDayDraft((prev) =>
      prev.map((entry) => {
        if (entry.volunteerId === volunteerId) {
          if (entry.status !== 'Hadir') return entry;
          return { ...entry, paid: !entry.paid };
        }
        return entry;
      })
    );
    setIsDirty(true);
    isDirtyRef.current = true;
  };

  const handleMarkAllActivePresent = () => {
    setCurrentDayDraft((prev) =>
      prev.map((entry) => {
        const person = rosterMap.get(entry.volunteerId);
        if (!person || !person.isActive) return entry;
        return normalizeAttendanceEntry(
          {
            ...entry,
            status: 'Hadir',
            checkIn: person.defaultCheckIn,
            checkOut: person.defaultCheckOut,
            notes: '', // Bersihkan catatan izin/sakit lama
          },
          person
        );
      })
    );
    setIsDirty(true);
    isDirtyRef.current = true;
  };

  const handleSaveAttendance = async () => {
    const updatedLedger = mergeAttendanceDay(ledger, selectedDate, currentDayDraft);
    setLedger(updatedLedger);
    saveLedgerToStorage(updatedLedger);
    setIsDirty(false);
    isDirtyRef.current = false;

    // SINKRONKAN JUGA ARSIP HARIAN KE CLOUDFLARE KV (MULTI-DEVICE & PERMANEN)
    // Toast harus jujur: kalau sync cloud gagal, bilang gagal — jangan
    // tampilkan "tersimpan" seolah cloud sudah menerima.
    let cloudOk = false;
    try {
      const res = await fetch('https://sppg-sync-worker.cilokesteh.workers.dev/api/attendance/day', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          date: selectedDate,
          records: currentDayDraft.map((e) => ({
            volunteerId: e.volunteerId,
            date: e.date,
            status: e.status,
            checkIn: e.checkIn,
            checkOut: e.checkOut,
            checkInTime: e.checkIn,
            checkOutTime: e.checkOut,
            earnedAmount: e.earnedAmount,
            notes: e.notes,
            paid: e.paid,
            photoUrl: e.photoUrl,
            checkInPhoto: e.photoUrl,
            distanceMeters: e.distanceMeters,
            isWithinRadius: e.isWithinRadius,
          })),
        }),
      });
      cloudOk = res.ok;
    } catch (err) {
      console.warn('Gagal sync presensi harian ke Cloudflare KV:', err);
    }
    setSaveToast(cloudOk
      ? `✓ Presensi ${formatIndoDate(selectedDate)} tersimpan!`
      : `Presensi ${formatIndoDate(selectedDate)} tersimpan di perangkat ini, tapi gagal sync ke cloud. Coba simpan lagi saat koneksi stabil.`);
    setTimeout(() => setSaveToast(null), cloudOk ? 3000 : 6000);
  };

  const handleShiftDate = (daysOffset: number) => {
    if (isDirty) {
      if (!window.confirm('Ada perubahan presensi belum disimpan. Tetap pindah tanggal?')) return;
    }
    const current = new Date(`${selectedDate}T12:00:00`);
    current.setDate(current.getDate() + daysOffset);
    setSelectedDate(toIsoDateLocal(current));
  };

  const handleShiftWeek = (direction: number) => {
    if (isDirty) {
      if (!window.confirm('Ada perubahan presensi belum disimpan. Tetap pindah pekan?')) return;
    }
    const current = new Date(`${selectedDate}T12:00:00`);
    current.setDate(current.getDate() + direction * 7);
    setSelectedDate(toIsoDateLocal(current));
  };

  // Roster Management (Edit & Tambah Relawan)
  const handleSaveEditRoster = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingVolunteer) return;

    const rateNum = parseFloat(editRateInput) || 0;
    const updatedName = editNameInput.trim().toUpperCase() || editingVolunteer.name;
    const updatedRoster = roster.map((p) => {
      if (p.id === editingVolunteer.id) {
        return {
          ...p,
          name: updatedName,
          dailyRate: rateNum,
          dutySection: editSectionInput,
          defaultCheckIn: editCheckInInput,
          defaultCheckOut: editCheckOutInput,
          isActive: editIsActiveInput,
          notes: editNotesInput,
        };
      }
      return p;
    });

    setRoster(updatedRoster);
    saveRosterToStorage(updatedRoster);

    const updatedPerson = updatedRoster.find((p) => p.id === editingVolunteer.id);
    if (updatedPerson) {
      setCurrentDayDraft((prev) =>
        prev.map((entry) => (entry.volunteerId === updatedPerson.id ? normalizeAttendanceEntry(entry, updatedPerson) : entry))
      );
      setIsDirty(true);
    }

    setEditingVolunteer(null);
    setSaveToast(`✓ Data relawan ${updatedName} berhasil diperbarui.`);
    setTimeout(() => setSaveToast(null), 3000);
  };

  const handleAddPersonSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPersonName.trim()) return;

    const nextNo = roster.length + 1;
    const newId = `v-${Date.now()}`;
    const newName = newPersonName.trim().toUpperCase();
    const newPerson: VolunteerProfile = {
      id: newId,
      no: nextNo,
      name: newName,
      dutySection: newPersonSection,
      dailyRate: parseFloat(newPersonRate) || 100000,
      isActive: true,
      defaultCheckIn: newPersonCheckIn,
      defaultCheckOut: newPersonCheckOut,
    };

    const updatedRoster = [...roster, newPerson];
    setRoster(updatedRoster);
    saveRosterToStorage(updatedRoster);

    const newEntry: AttendanceEntry = {
      id: `${selectedDate}:${newId}`,
      volunteerId: newId,
      date: selectedDate,
      status: 'Belum Absen',
      checkIn: '',
      checkOut: '',
      scheduledIn: newPersonCheckIn,
      scheduledOut: newPersonCheckOut,
      lateMinutes: 0,
      overtimeMinutes: 0,
      earnedAmount: 0,
      notes: '',
      paid: false,
      recordedAt: new Date().toISOString(),
      recordedBy: 'Admin SPPG',
    };

    setCurrentDayDraft((prev) => [...prev, newEntry]);
    setIsDirty(true);

    setNewPersonName('');
    setShowAddModal(false);
    setSaveToast(`✓ Relawan baru ${newName} berhasil ditambahkan.`);
    setTimeout(() => setSaveToast(null), 3000);
  };

  // PIN security actions
  const handleOpenPinModalSalary = (action: 'unlock' | 'print' | 'print-weekly' | 'export' = 'unlock') => {
    setPinPendingActionSalary(action);
    setPinInputSalary('');
    setPinErrorSalary('');
    setShowPinModalSalary(true);
  };

  const handleVerifySalaryPin = async (e: React.FormEvent) => {
    e.preventDefault();
    const result = await verifyPin(pinInputSalary.trim(), 'operator');
    if (result.ok) {
      setIsSalaryUnlocked(true);
      setShowPinModalSalary(false);
      setPinInputSalary('');
      setPinErrorSalary('');

      if (pinPendingActionSalary === 'print') {
        setShowPrintModalAbsensi(true);
      } else if (pinPendingActionSalary === 'print-weekly') {
        setShowPrintWeeklyModal(true);
      } else if (pinPendingActionSalary === 'export') {
        executeExportCsv();
      }
      setPinPendingActionSalary(null);
    } else if (result.reason === 'wrong') {
      setPinErrorSalary('PIN salah! Akses khusus pimpinan/operator resmi.');
    } else if (result.reason === 'rate_limited') {
      setPinErrorSalary('Terlalu banyak percobaan salah. Coba lagi dalam 10 menit.');
    } else {
      setPinErrorSalary('Verifikasi PIN belum dikonfigurasi di server. Hubungi pengurus SPPG.');
    }
  };

  const handleLockSalary = () => {
    setIsSalaryUnlocked(false);
    clearSession('operator');
  };

  const renderSalary = (amount: number, isStrikethrough = false) => {
    if (!isSalaryUnlocked) {
      return (
        <button
          type="button"
          onClick={() => handleOpenPinModalSalary('unlock')}
          className="inline-flex items-center gap-1 font-mono text-sm text-slate-400 bg-slate-100 hover:bg-slate-200 px-2 py-0.5 rounded cursor-pointer transition-colors"
          title="Klik untuk membuka proteksi PIN upah"
        >
          <Lock className="w-3 h-3 text-slate-400" />
          <span>••••••</span>
        </button>
      );
    }
    return (
      <span className={isStrikethrough ? 'line-through text-slate-400 font-mono text-sm' : 'text-ink font-mono font-bold text-sm'}>
        {formatRupiah(amount)}
      </span>
    );
  };

  const handleExportCsv = () => {
    // Unduh rekap CSV dapat langsung dijalankan oleh operator yang sudah lolos login PIN di halaman absensi
    executeExportCsv();
  };

  const executeExportCsv = () => {
    let csvContent = '';
    let fileSuffix = selectedDate;

    if (absensiSubTab === 'rekap') {
      if (rekapPeriod === 'harian') {
        fileSuffix = `Harian-${selectedDate}`;
        csvContent = createAttendanceCsv(currentDayDraft, roster, 'SPPG Wonodri 3');
      } else if (rekapPeriod === 'mingguan') {
        const week = getWeekDays(selectedDate);
        fileSuffix = `Mingguan_${week[0].date}_sd_${week[week.length - 1].date}`;
        csvContent = createAttendanceWeeklyMatrixCsv(week, roster, ledger, 'SPPG Wonodri 3');
      } else {
        fileSuffix = `Bulanan_${selectedMonth}`;
        csvContent = createAttendanceMonthlySummaryCsv(selectedMonth, roster, ledger, 'SPPG Wonodri 3');
      }
    } else {
      csvContent = createAttendanceCsv(currentDayDraft, roster, 'SPPG Wonodri 3');
    }

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `Rekap_Absensi_SPPG_Wonodri3_${fileSuffix}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleOpenPrintForDate = (date: string) => {
    setPrintDateTarget(date);
    if (!isSalaryUnlocked) {
      handleOpenPinModalSalary('print');
    } else {
      setShowPrintModalAbsensi(true);
    }
  };

  // Summaries
  const dailySummary = useMemo(() => calculatePeriodSummary(currentDayDraft), [currentDayDraft]);

  // Summaries: HANYA rekap data yang benar-benar tersimpan di ledger dan tidak melampaui hari ini / tanggal aktif
  const weeklyLedgerMap = useMemo(() => {
    const map = new Map<string, AttendanceStatus>();
    const start = weekDays[0].date;
    const end = weekDays[weekDays.length - 1].date;
    ledger
      .filter((e) => e.date >= start && e.date <= end && e.date <= todayDateStr)
      .forEach((e) => map.set(`${e.volunteerId}:${e.date}`, e.status));
    return map;
  }, [ledger, weekDays, todayDateStr]);

  // Total upah per orang dalam seminggu: jumlah earnedAmount tercatat,
  // BUKAN hadirCount x tarif hari ini — tarif pernah berubah (20 Nov),
  // jadi perkalian tarif terkini membuat rekap periode lama salah dan
  // tidak cocok dengan total ringkasan (calculatePeriodSummary).
  const weeklyEarnedMap = useMemo(() => {
    const map = new Map<string, number>();
    const start = weekDays[0].date;
    const end = weekDays[weekDays.length - 1].date;
    ledger
      .filter((e) => e.date >= start && e.date <= end && e.date <= todayDateStr && e.status === 'Hadir')
      .forEach((e) => map.set(e.volunteerId, (map.get(e.volunteerId) || 0) + e.earnedAmount));
    return map;
  }, [ledger, weekDays, todayDateStr]);

  const weeklySummary = useMemo(() => {
    const start = weekDays[0].date;
    const end = weekDays[weekDays.length - 1].date;
    const entries = ledger.filter((e) => e.date >= start && e.date <= end && e.date <= todayDateStr);
    return calculatePeriodSummary(entries);
  }, [ledger, weekDays, todayDateStr]);

  const monthlyEntries = useMemo(() => {
    return ledger.filter((e) => e.date.startsWith(selectedMonth) && e.date <= todayDateStr);
  }, [ledger, selectedMonth, todayDateStr]);

  const monthlySummary = useMemo(() => calculatePeriodSummary(monthlyEntries), [monthlyEntries]);

  const archivedDatesList = useMemo(() => {
    const dateSet = new Set<string>();
    ledger.forEach((e) => {
      if (e.date <= todayDateStr) {
        dateSet.add(e.date);
      }
    });
    if (selectedDate <= todayDateStr) {
      dateSet.add(selectedDate);
    }
    const list = Array.from(dateSet).sort((a, b) => b.localeCompare(a));
    if (!searchArsip.trim()) return list;
    return list.filter((d) => d.includes(searchArsip) || formatIndoDate(d).toLowerCase().includes(searchArsip.toLowerCase()));
  }, [ledger, selectedDate, searchArsip, todayDateStr]);

  const filteredDailyDraft = useMemo(() => {
    return currentDayDraft.filter((entry) => {
      const person = rosterMap.get(entry.volunteerId);
      if (!person) return false;
      const matchName = person.name.toLowerCase().includes(searchName.toLowerCase());
      const matchSection = filterSection === 'Semua' || person.dutySection === filterSection;
      return matchName && matchSection;
    });
  }, [currentDayDraft, rosterMap, searchName, filterSection]);

  const printableEntries = useMemo(() => {
    let entries: AttendanceEntry[];
    if (printDateTarget === selectedDate) {
      entries = currentDayDraft;
    } else {
      const target = ledger.filter((e) => e.date === printDateTarget);
      entries = target.length > 0 ? target : buildDailyEntries(roster, printDateTarget);
    }
    // Lembar cetak (PDF) hanya menampilkan relawan yang hadir
    return entries.filter((e) => e.status === 'Hadir');
  }, [printDateTarget, selectedDate, currentDayDraft, ledger, roster]);

  const printableSummary = useMemo(() => calculatePeriodSummary(printableEntries), [printableEntries]);

  return (
    <div className="min-h-screen bg-paper text-ink flex flex-col font-sans antialiased w-full overflow-x-hidden has-bottom-tabs">
      {/* 1. MASTER UNIFIED NAVBAR */}
      <header className="bg-white/95 backdrop-blur border-b border-line sticky top-0 z-40 no-print">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-3">
          <Link href="/" className="flex items-center gap-2.5 min-w-0" aria-label="SPPG Wonodri 3, beranda">
            <Image src="/logo.png" alt="" width={32} height={32} className="object-contain shrink-0" priority />
            <span className="min-w-0">
              <span className="block font-heading font-bold text-[15px] leading-tight truncate">
                SPPG Wonodri 3
              </span>
              <span className="block text-sm text-slate-600 leading-tight truncate">
                Dapur MBG, Semarang Selatan
              </span>
            </span>
          </Link>

          <TopNav />

          {/* Right Action Buttons */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {isSalaryUnlocked ? (
              <button
                type="button"
                onClick={handleLockSalary}
                className="px-2 sm:px-2.5 py-1.5 rounded-lg text-sm font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 flex items-center gap-1 cursor-pointer transition-colors"
                title="Kunci kembali tampilan upah"
              >
                <Unlock className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                <span className="hidden sm:inline">Upah Terbuka</span>
                <span className="sm:hidden text-[13px]">Kunci</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => handleOpenPinModalSalary('unlock')}
                className="px-2 sm:px-2.5 py-1.5 rounded-lg text-sm font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-300 flex items-center gap-1 cursor-pointer transition-colors"
                title="Buka tampilan upah dengan PIN"
              >
                <Lock className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                <span className="hidden sm:inline">Buka Upah</span>
                <span className="sm:hidden text-[13px]">PIN</span>
              </button>
            )}

            <button
              onClick={handleExportCsv}
              className="flex px-2 sm:px-2.5 py-1.5 rounded-lg text-sm font-semibold text-slate-700 bg-white hover:bg-slate-100 border border-line items-center gap-1.5 cursor-pointer transition-colors"
              title="Unduh Rekap CSV (Sesuai Tab / Periode Aktif)"
            >
              <Download className="w-3.5 h-3.5 text-slate-600 shrink-0" />
              <span className="hidden sm:inline font-bold">Unduh CSV</span>
            </button>

            <button
              onClick={() => {
                if (absensiSubTab === 'rekap' && rekapPeriod === 'mingguan') {
                  if (!isSalaryUnlocked) {
                    handleOpenPinModalSalary('print-weekly');
                  } else {
                    setShowPrintWeeklyModal(true);
                  }
                } else {
                  handleOpenPrintForDate(selectedDate);
                }
              }}
              className="btn-primary px-3 min-h-10 shrink-0"
              title={absensiSubTab === 'rekap' && rekapPeriod === 'mingguan' ? 'Cetak Lembar Matrix Mingguan A4' : 'Cetak Berita Acara & SPJ A4'}
            >
              <Printer className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span className="hidden sm:inline">
                {absensiSubTab === 'rekap' && rekapPeriod === 'mingguan' ? 'Cetak Matrix' : 'Cetak SPJ'}
              </span>
              <span className="sr-only sm:hidden">Cetak</span>
            </button>
          </div>
        </div>
      </header>

      {/* 2. BODY KONTEN PRESENSI & SDM RELAWAN */}
      <main className="max-w-6xl mx-auto w-full px-3 sm:px-4 py-4 sm:py-5 flex-1 no-print print:hidden">
        <div className="space-y-4 animate-in fade-in">
            <PageHeader
              eyebrow="Area Operator • Presensi"
              title="Absensi & SDM Relawan"
              subtitle="Presensi harian, rekapitulasi, dan arsip relawan — satu sumber data dengan Arsip."
            />
            {/* Control Bar & Sub-Tabs */}
            <div className="surface p-2 sm:p-2.5 flex flex-col md:flex-row md:items-center justify-between gap-3">
              {/* Segmented Sub-Tabs */}
              <div className="grid grid-cols-4 sm:flex items-center gap-1 bg-slate-100 p-1 rounded-xl text-sm font-bold w-full md:w-auto">
                <button
                  onClick={() => setAbsensiSubTab('harian')}
                  className={`py-1.5 px-2 sm:px-3.5 rounded-lg transition-all cursor-pointer whitespace-nowrap flex items-center justify-center gap-1.5 text-center ${
                    absensiSubTab === 'harian'
                      ? 'bg-brand text-white shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <CalendarIcon className="w-3.5 h-3.5 hidden sm:inline-block" />
                  <span className="sm:hidden">Harian</span>
                  <span className="hidden sm:inline">Presensi Harian</span>
                </button>

                <button
                  onClick={() => setAbsensiSubTab('rekap')}
                  className={`py-1.5 px-2 sm:px-3.5 rounded-lg transition-all cursor-pointer whitespace-nowrap flex items-center justify-center gap-1.5 text-center ${
                    absensiSubTab === 'rekap'
                      ? 'bg-brand text-white shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <TableIcon className="w-3.5 h-3.5 hidden sm:inline-block" />
                  <span className="sm:hidden">Rekap</span>
                  <span className="hidden sm:inline">Rekapitulasi (7 Hari)</span>
                </button>

                <button
                  onClick={() => setAbsensiSubTab('arsip')}
                  className={`py-1.5 px-2 sm:px-3.5 rounded-lg transition-all cursor-pointer whitespace-nowrap flex items-center justify-center gap-1.5 text-center ${
                    absensiSubTab === 'arsip'
                      ? 'bg-brand text-white shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Archive className="w-3.5 h-3.5 hidden sm:inline-block" />
                  <span>Arsip</span>
                </button>

                <button
                  onClick={() => setAbsensiSubTab('roster')}
                  className={`py-1.5 px-2 sm:px-3.5 rounded-lg transition-all cursor-pointer whitespace-nowrap flex items-center justify-center gap-1.5 text-center ${
                    absensiSubTab === 'roster'
                      ? 'bg-brand text-white shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Users className="w-3.5 h-3.5 hidden sm:inline-block" />
                  <span>Relawan</span>
                </button>
              </div>

              {/* Date Controls */}
              {absensiSubTab === 'harian' && (
                <div className="flex items-center justify-between sm:justify-start gap-1.5 w-full md:w-auto">
                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={() => handleShiftDate(-1)}
                      className="w-8 h-8 flex items-center justify-center bg-slate-50 hover:bg-slate-100 text-slate-700 rounded-lg transition-colors border border-line cursor-pointer shrink-0"
                      title="Hari Sebelumnya"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>

                    <div className="flex items-center gap-1.5 bg-slate-50 border border-line rounded-lg px-2 py-1">
                      <CalendarIcon className="w-3.5 h-3.5 text-ink shrink-0" />
                      <input
                        type="date"
                        value={selectedDate}
                        onChange={(e) => setSelectedDate(e.target.value)}
                        className="bg-transparent text-sm font-bold text-slate-900 focus:outline-none cursor-pointer"
                      />
                    </div>

                    <button
                      onClick={() => handleShiftDate(1)}
                      className="w-8 h-8 flex items-center justify-center bg-slate-50 hover:bg-slate-100 text-slate-700 rounded-lg transition-colors border border-line cursor-pointer shrink-0"
                      title="Hari Berikutnya"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>

                  <button
                    onClick={() => setSelectedDate(toIsoDateLocal(new Date()))}
                    className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm font-semibold rounded-lg transition-colors cursor-pointer shrink-0"
                  >
                    Hari Ini
                  </button>
                </div>
              )}

              {absensiSubTab === 'rekap' && (
                <div className="flex items-center gap-2 self-end md:self-auto">
                  <div className="flex items-center gap-1 bg-slate-100 p-0.5 rounded-lg text-sm font-bold">
                    <button
                      onClick={() => setRekapPeriod('harian')}
                      className={`px-2.5 py-1 rounded transition-colors ${
                        rekapPeriod === 'harian' ? 'bg-white text-slate-900' : 'text-slate-600'
                      }`}
                    >
                      Harian
                    </button>
                    <button
                      onClick={() => setRekapPeriod('mingguan')}
                      className={`px-2.5 py-1 rounded transition-colors ${
                        rekapPeriod === 'mingguan' ? 'bg-white text-slate-900' : 'text-slate-600'
                      }`}
                    >
                      Mingguan
                    </button>
                    <button
                      onClick={() => setRekapPeriod('bulanan')}
                      className={`px-2.5 py-1 rounded transition-colors ${
                        rekapPeriod === 'bulanan' ? 'bg-white text-slate-900' : 'text-slate-600'
                      }`}
                    >
                      Bulanan
                    </button>
                  </div>

                  {rekapPeriod === 'harian' && (
                    <div className="flex items-center gap-1 bg-slate-50 border border-line rounded-lg px-2 py-1">
                      <input
                        type="date"
                        value={selectedDate}
                        onChange={(e) => setSelectedDate(e.target.value)}
                        className="bg-transparent text-sm font-bold text-slate-800 cursor-pointer"
                      />
                    </div>
                  )}

                  {rekapPeriod === 'mingguan' && (
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <div className="flex items-center gap-1 bg-slate-50 border border-line rounded-lg px-1.5 py-1">
                        <button
                          type="button"
                          onClick={() => handleShiftWeek(-1)}
                          className="w-7 h-7 flex items-center justify-center hover:bg-slate-200 text-slate-700 rounded transition-colors cursor-pointer"
                          title="Pekan Sebelumnya"
                        >
                          <ChevronLeft className="w-4 h-4" />
                        </button>
                        <div className="flex items-center gap-1 px-1">
                          <input
                            type="date"
                            value={selectedDate}
                            onChange={(e) => setSelectedDate(e.target.value)}
                            className="bg-transparent text-xs sm:text-sm font-bold text-slate-800 cursor-pointer focus:outline-none"
                            title="Pilih tanggal acuan pekan"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() => handleShiftWeek(1)}
                          className="w-7 h-7 flex items-center justify-center hover:bg-slate-200 text-slate-700 rounded transition-colors cursor-pointer"
                          title="Pekan Berikutnya"
                        >
                          <ChevronRight className="w-4 h-4" />
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => setSelectedDate(toIsoDateLocal(new Date()))}
                        className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-lg transition-colors cursor-pointer shrink-0"
                        title="Kembali ke Pekan Ini"
                      >
                        Pekan Ini
                      </button>
                    </div>
                  )}

                  {rekapPeriod === 'bulanan' && (
                    <input
                      type="month"
                      value={selectedMonth}
                      onChange={(e) => setSelectedMonth(e.target.value)}
                      className="bg-slate-50 border border-line rounded-lg px-2 py-1 text-sm font-bold text-slate-800 cursor-pointer"
                    />
                  )}
                </div>
              )}
            </div>

            {/* RINGKASAN KEHADIRAN — banner + 3 kartu */}
            <div className="space-y-2.5 sm:space-y-3 w-full">
              <div className="bg-white p-4 rounded-2xl border border-line flex items-center justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <span className="text-xs font-semibold text-slate-400 block">
                    Hadir ({formatIndoDate(selectedDate).split(',')[0]})
                  </span>
                  <div className="text-2xl sm:text-3xl font-bold text-emerald-600 font-mono mt-0.5">
                    {dailySummary.statusCounts.Hadir} <span className="text-sm font-normal text-slate-400">/ {activeRosterCount}</span>
                  </div>
                  <div className="h-2 rounded-full bg-emerald-100 overflow-hidden mt-2 max-w-xs" aria-hidden="true">
                    <div
                      className="h-full bg-emerald-600 rounded-full"
                      style={{ width: `${activeRosterCount > 0 ? Math.round((dailySummary.statusCounts.Hadir / activeRosterCount) * 100) : 0}%` }}
                    />
                  </div>
                  <span className="text-xs text-emerald-700 font-medium block mt-1.5">
                    Efektivitas {activeRosterCount > 0 ? Math.round((dailySummary.statusCounts.Hadir / activeRosterCount) * 100) : 0}%
                  </span>
                </div>
                <div className="w-12 h-12 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center justify-center shrink-0">
                  <UserCheck className="w-6 h-6 text-emerald-600" />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2.5 sm:gap-3 text-sm">

              <div className="bg-white p-3 sm:p-3.5 rounded-xl border border-line space-y-1 min-w-0">
                <span className="text-xs font-semibold text-slate-400 block">
                  Izin / Tidak Hadir
                </span>
                {absentPersonnel.length === 0 ? (
                  <div>
                    <div className="text-base sm:text-lg font-bold text-slate-900 font-mono">0 Orang</div>
                    <span className="text-xs sm:text-[13px] text-emerald-600 font-medium block truncate">Semua Hadir</span>
                  </div>
                ) : (
                  <div className="space-y-0.5">
                    <div className="text-sm sm:text-sm font-bold text-amber-700">
                      {absentPersonnel.length} Orang Izin:
                    </div>
                    <ul className="space-y-0.5">
                      {absentPersonnel.map((p) => (
                        <li key={p.id} className="text-xs sm:text-[13px] font-medium text-slate-700 leading-tight break-words">
                          <span className="text-amber-600 font-semibold">•</span> {p.name}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>

              <div className="bg-white p-3 sm:p-3.5 rounded-xl border border-line space-y-0.5 min-w-0">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-400 block">
                    Upah Hari Ini
                  </span>
                  {!isSalaryUnlocked && <Lock className="w-3 h-3 text-slate-300" />}
                </div>
                <div className="pt-0.5">{renderSalary(dailySummary.totalEarned)}</div>
                <span className="text-[11px] sm:text-xs text-slate-400 block">
                  {isSalaryUnlocked ? `Plafon ${formatRupiah(totalRosterPlafon)} / BNI` : 'Plafon •••••• / BNI'}
                </span>
              </div>

              <div className="bg-white p-3 sm:p-3.5 rounded-xl border border-line space-y-0.5 min-w-0">
                <span className="text-xs font-semibold text-slate-400 block">
                  Total Roster
                </span>
                <div className="text-lg sm:text-2xl font-bold text-slate-900 font-mono">
                  {roster.length} <span className="text-xs sm:text-sm font-normal text-slate-400">Org</span>
                </div>
                <span className="text-xs sm:text-[13px] text-slate-400 block">{activeRosterCount} Shift • {nonActiveRosterCount} Nonaktif</span>
              </div>
            </div>
            </div>

            {/* FEEDBACK TOAST */}
            {saveToast && (
              <div className="bg-emerald-900 text-white text-sm font-bold px-4 py-2.5 rounded-xl shadow-md flex items-center justify-between border border-emerald-700 animate-in fade-in">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                  <span>{saveToast}</span>
                </div>
                <button onClick={() => setSaveToast(null)} className="text-emerald-300 hover:text-white">
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            {/* SUB-TAB 1: PRESENSI HARIAN */}
            {absensiSubTab === 'harian' && (
              <div className="space-y-3 animate-in fade-in">
                <div className="bg-white px-3.5 py-2.5 rounded-xl border border-line flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-sm">
                  <div className="flex items-center gap-2 flex-1">
                    <div className="relative flex-1 max-w-xs">
                      <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                      <input
                        type="text"
                        value={searchName}
                        onChange={(e) => setSearchName(e.target.value)}
                        placeholder="Cari nama relawan..."
                        className="w-full bg-slate-50 border border-line rounded-lg pl-8 pr-3 py-1.5 text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-blue-500 font-medium"
                      />
                    </div>

                    <select
                      value={filterSection}
                      onChange={(e) => setFilterSection(e.target.value)}
                      className="bg-slate-50 border border-line rounded-lg px-2.5 py-1.5 text-sm text-slate-700 focus:outline-none focus:border-blue-500 cursor-pointer font-medium"
                    >
                      {DUTY_SECTIONS.map((sec) => (
                        <option key={sec} value={sec}>
                          {sec === 'Semua' ? 'Semua Divisi' : sec}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      onClick={handleMarkAllActivePresent}
                      className="px-2.5 py-1.5 bg-slate-50 hover:bg-slate-100 text-slate-700 font-semibold text-sm rounded-lg border border-line transition-colors cursor-pointer flex items-center justify-center gap-1 flex-1 sm:flex-none"
                    >
                      <UserCheck className="w-3.5 h-3.5 text-emerald-600" />
                      <span>Hadirkan Semua</span>
                    </button>

                    <button
                      onClick={handleSaveAttendance}
                      className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-sm rounded-lg transition-all cursor-pointer flex items-center justify-center gap-1 flex-1 sm:flex-none"
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>Simpan</span>
                    </button>
                  </div>
                </div>

                {/* Desktop Table */}
                <div className="hidden md:block bg-white rounded-xl border border-line overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead>
                        <tr className="bg-slate-50 text-slate-600 font-semibold border-b border-line text-[13px]">
                          <th className="py-2.5 px-3 w-10 text-center">NO</th>
                          <th className="py-2.5 px-3 min-w-[180px]">NAMA RELAWAN</th>
                          <th className="py-2.5 px-3">DIVISI</th>
                          <th className="py-2.5 px-3 text-center min-w-[160px]">PRESENSI MASUK</th>
                          <th className="py-2.5 px-3 text-center">SHIFT KERJA</th>
                          <th className="py-2.5 px-3 text-right">UPAH</th>
                          <th className="py-2.5 px-3 text-center">STATUS BNI</th>
                          <th className="py-2.5 px-3">CATATAN</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {filteredDailyDraft.map((entry) => {
                          const person = rosterMap.get(entry.volunteerId);
                          if (!person) return null;

                          const isHadir = entry.status === 'Hadir';
                          const isNonAktif = entry.status === 'Nonaktif';

                          return (
                            <tr
                              key={entry.id}
                              className={`hover:bg-slate-50/70 transition-colors ${
                                isNonAktif ? 'bg-slate-50/50 text-slate-400' : !isHadir ? 'bg-amber-50/30' : ''
                              }`}
                            >
                              <td className="py-2.5 px-3 text-center font-mono text-slate-400 font-medium">
                                {person.no}
                              </td>
                              <td className="py-2.5 px-3">
                                <div className="flex items-center gap-2">
                                  {entry.photoUrl && (
                                    <button
                                      type="button"
                                      onClick={() => setViewingPhotoModal({ url: entry.photoUrl!, name: person.name, time: entry.checkIn, distance: entry.distanceMeters })}
                                      className="w-8 h-8 rounded-lg overflow-hidden border border-emerald-500 shrink-0 hover:scale-105 transition shadow cursor-pointer relative"
                                      title="Klik untuk melihat foto selfie GPS"
                                    >
                                      <img src={entry.photoUrl} alt="Selfie" className="w-full h-full object-cover" />
                                    </button>
                                  )}
                                  <div>
                                    <div className="font-semibold text-slate-900 flex items-center gap-1.5">
                                      <span className={isNonAktif ? 'line-through text-slate-400' : ''}>
                                        {person.name}
                                      </span>
                                      {entry.photoUrl && (
                                        <span className="text-[11px] font-bold text-emerald-600 bg-emerald-50 px-1.5 py-0.2 rounded border border-emerald-200 inline-flex items-center gap-0.5">
                                          <span>📍</span>
                                          <span>{entry.distanceMeters !== undefined ? `${entry.distanceMeters}m` : 'GPS'}</span>
                                        </span>
                                      )}
                                    </div>
                                    <span className="text-xs text-slate-400 font-mono">
                                      Shift: {person.defaultCheckIn}-{person.defaultCheckOut}
                                    </span>
                                  </div>
                                </div>
                              </td>
                              <td className="py-2.5 px-3 text-slate-600 font-medium whitespace-nowrap">
                                {person.dutySection}
                              </td>

                              {/* Tombol Reversal: Hadir, Izin, Sakit, Alpha (Bisa diklik ulang jika salah klik) */}
                              <td className="py-2.5 px-3 text-center">
                                {isNonAktif ? (
                                  <span className="text-xs text-slate-400 font-mono font-medium">Nonaktif</span>
                                ) : (
                                  <div className="inline-flex items-center gap-1">
                                    <button
                                      type="button"
                                      onClick={() => handleSelectStatus(person.id, 'Hadir')}
                                      className={`px-2.5 py-1 text-sm font-bold rounded-lg transition-all cursor-pointer flex items-center gap-1 ${
                                        entry.status === 'Hadir'
                                          ? 'bg-emerald-600 text-white'
                                          : 'bg-slate-100 hover:bg-slate-200 text-slate-600'
                                      }`}
                                      title="Klik untuk Hadir (Klik lagi untuk uncheck)"
                                    >
                                      {entry.status === 'Hadir' && <CheckCircle2 className="w-3.5 h-3.5" />}
                                      <span>Hadir</span>
                                    </button>

                                    <button
                                      type="button"
                                      onClick={() => handleSelectStatus(person.id, 'Izin')}
                                      className={`px-2.5 py-1 text-sm font-bold rounded-lg transition-all cursor-pointer ${
                                        entry.status === 'Izin'
                                          ? 'bg-amber-600 text-white'
                                          : 'bg-slate-100 hover:bg-slate-200 text-slate-600'
                                      }`}
                                      title="Klik untuk Izin (Klik lagi untuk uncheck)"
                                    >
                                      Izin
                                    </button>

                                    <button
                                      type="button"
                                      onClick={() => handleSelectStatus(person.id, 'Sakit')}
                                      className={`px-2 py-1 text-sm font-bold rounded-lg transition-all cursor-pointer ${
                                        entry.status === 'Sakit'
                                          ? 'bg-purple-600 text-white'
                                          : 'bg-slate-100 hover:bg-slate-200 text-slate-600'
                                      }`}
                                      title="Klik untuk Sakit (Klik lagi untuk uncheck)"
                                    >
                                      Sakit
                                    </button>

                                    <button
                                      type="button"
                                      onClick={() => handleSelectStatus(person.id, 'Alpha')}
                                      className={`px-2 py-1 text-sm font-bold rounded-lg transition-all cursor-pointer ${
                                        entry.status === 'Alpha'
                                          ? 'bg-rose-600 text-white'
                                          : 'bg-slate-100 hover:bg-slate-200 text-slate-600'
                                      }`}
                                      title="Klik untuk Alpha (Klik lagi untuk uncheck)"
                                    >
                                      Alpha
                                    </button>
                                  </div>
                                )}
                              </td>

                              {/* Jam Kerja */}
                              <td className="py-2.5 px-3 text-center font-mono text-sm text-slate-700">
                                {isHadir ? `${entry.checkIn} - ${person.id === 'v-1' && (entry.checkOut === '13:00' || !entry.checkOut) ? '23:59' : (entry.checkOut || person.defaultCheckOut)}` : '-'}
                              </td>

                              {/* Upah */}
                              <td className="py-2.5 px-3 text-right whitespace-nowrap">
                                {isHadir ? renderSalary(entry.earnedAmount) : renderSalary(person.dailyRate, true)}
                              </td>

                              {/* Status Cair */}
                              <td className="py-2.5 px-3 text-center whitespace-nowrap">
                                {isHadir ? (
                                  <button
                                    onClick={() => handleTogglePaid(person.id)}
                                    className={`px-2 py-0.5 rounded text-xs font-semibold transition-colors cursor-pointer border ${
                                      entry.paid
                                        ? 'bg-ink/5 text-ink border-ink/15'
                                        : 'bg-slate-50 text-slate-600 border-line'
                                    }`}
                                  >
                                    {entry.paid ? '✓ Cair' : 'Menunggu'}
                                  </button>
                                ) : (
                                  <span className="text-xs text-slate-300">-</span>
                                )}
                              </td>

                              {/* Catatan */}
                              <td className="py-2.5 px-3">
                                <input
                                  type="text"
                                  value={entry.notes}
                                  onChange={(e) => handleUpdateNotes(person.id, e.target.value)}
                                  placeholder="..."
                                  className="w-full bg-transparent border-b border-transparent hover:border-slate-300 focus:border-blue-500 text-sm py-0.5 text-slate-800 focus:outline-none"
                                />
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Mobile Card List (<768px) */}
                <div className="md:hidden space-y-2">
                  {filteredDailyDraft.map((entry) => {
                    const person = rosterMap.get(entry.volunteerId);
                    if (!person) return null;
                    const isHadir = entry.status === 'Hadir';

                    return (
                      <div
                        key={entry.id}
                        className={`bg-white p-3 rounded-xl border border-line border-l-4 space-y-2 ${
                          entry.status === 'Hadir'
                            ? 'border-l-emerald-600'
                            : entry.status === 'Izin'
                            ? 'border-l-amber-500'
                            : entry.status === 'Sakit'
                            ? 'border-l-purple-600'
                            : entry.status === 'Alpha'
                            ? 'border-l-rose-600'
                            : 'border-l-slate-300'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2.5">
                          <div className="flex items-center gap-2.5 min-w-0 flex-1">
                            {entry.photoUrl && (
                              <button
                                type="button"
                                onClick={() => setViewingPhotoModal({ url: entry.photoUrl!, name: person.name, time: entry.checkIn, distance: entry.distanceMeters })}
                                className="w-10 h-10 rounded-xl overflow-hidden border-2 border-emerald-500 shrink-0 shadow active:scale-95 transition cursor-pointer relative"
                                title="Klik untuk melihat foto selfie GPS"
                              >
                                <img src={entry.photoUrl} alt="Selfie" className="w-full h-full object-cover" />
                              </button>
                            )}
                            {!entry.photoUrl && (
                              <span className="w-10 h-10 rounded-xl bg-brand-soft text-brand font-bold flex items-center justify-center shrink-0 text-sm" aria-hidden="true">
                                {person.name.split(' ').map((w) => w[0]).slice(0, 2).join('')}
                              </span>
                            )}
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="font-bold text-sm text-slate-900 block truncate">{person.name}</span>
                                {entry.photoUrl && (
                                  <span className="text-[11px] font-bold text-emerald-600 bg-emerald-50 px-1.5 py-0.2 rounded border border-emerald-200 inline-flex items-center gap-0.5">
                                    <span>📍</span>
                                    <span>{entry.distanceMeters !== undefined ? `${entry.distanceMeters}m` : 'GPS'}</span>
                                  </span>
                                )}
                              </div>
                              <span className="text-xs text-slate-400 block truncate">
                                #{person.no} • {person.dutySection} • {person.defaultCheckIn}-{person.defaultCheckOut}
                              </span>
                            </div>
                          </div>
                          <div className="shrink-0">{isHadir ? renderSalary(entry.earnedAmount) : renderSalary(person.dailyRate, true)}</div>
                        </div>

                        <div className="grid grid-cols-4 gap-1 text-[13px] font-semibold">
                          {(['Hadir', 'Izin', 'Sakit', 'Alpha'] as AttendanceStatus[]).map((st) => (
                            <button
                              key={st}
                              type="button"
                              disabled={!person.isActive}
                              onClick={() => handleSelectStatus(person.id, st)}
                              className={`py-1.5 rounded-lg text-center transition-all cursor-pointer font-bold ${
                                entry.status === st
                                  ? st === 'Hadir'
                                    ? 'bg-emerald-600 text-white'
                                    : st === 'Izin'
                                    ? 'bg-amber-600 text-white'
                                    : st === 'Sakit'
                                    ? 'bg-purple-600 text-white'
                                    : 'bg-rose-600 text-white'
                                  : 'bg-slate-50 text-slate-600 border border-line hover:bg-slate-100'
                              }`}
                              title={`Klik untuk ${st} (Klik lagi untuk batal)`}
                            >
                              {st}
                            </button>
                          ))}
                        </div>

                        {isHadir && (
                          <div className="flex items-center justify-between pt-1 border-t border-slate-100 text-sm font-mono">
                            <span className="text-slate-600 font-medium">
                              Shift: {person.id === 'v-1' && (entry.checkOut === '13:00' || !entry.checkOut) ? `${entry.checkIn} - 23:59` : `${entry.checkIn} - ${entry.checkOut || person.defaultCheckOut}`}
                            </span>
                            <button
                              onClick={() => handleTogglePaid(person.id)}
                              className={`px-2 py-0.5 rounded text-xs font-semibold border ${
                                entry.paid ? 'bg-ink/5 text-ink border-ink/15' : 'bg-slate-50 text-slate-600'
                              }`}
                            >
                              {entry.paid ? '✓ Cair' : 'Menunggu'}
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* SUB-TAB 2: REKAPITULASI (HARIAN / MINGGUAN / BULANAN) */}
            {absensiSubTab === 'rekap' && (
              <div className="bg-white rounded-xl border border-line overflow-hidden animate-in fade-in">
                {rekapPeriod === 'harian' ? (
                  <div className="p-4 sm:p-5 space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
                      <div>
                        <h3 className="font-bold text-sm text-slate-900">
                          Rekapitulasi Kehadiran & Beban Upah Harian ({formatIndoDate(selectedDate)})
                        </h3>
                        <span className="text-[13px] text-slate-400">Ringkasan per divisi & rekapitulasi status kehadiran</span>
                      </div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <div className="text-right">
                          <span className="text-sm text-slate-400 block">Total Beban Hari Ini:</span>
                          <strong className="text-sm font-mono text-ink">{renderSalary(dailySummary.totalEarned)}</strong>
                        </div>
                        <button
                          type="button"
                          onClick={handleExportCsv}
                          className="ml-2 px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 font-bold text-[13px] flex items-center gap-1 cursor-pointer transition-colors"
                          title="Unduh Rekap Harian (CSV / Excel)"
                        >
                          <Download className="w-3 h-3 text-emerald-700" />
                          <span>Unduh CSV Harian</span>
                        </button>
                      </div>
                    </div>

                    {/* Ringkasan Status Harian */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-sm">
                      <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-center">
                        <span className="text-xs font-bold text-emerald-800 block">Hadir</span>
                        <strong className="text-xl font-mono text-emerald-700">{dailySummary.statusCounts.Hadir} Orang</strong>
                      </div>
                      <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-center">
                        <span className="text-xs font-bold text-amber-800 block">Izin</span>
                        <strong className="text-xl font-mono text-amber-700">{dailySummary.statusCounts.Izin} Orang</strong>
                      </div>
                      <div className="p-3 rounded-xl bg-purple-50 border border-purple-200 text-center">
                        <span className="text-xs font-bold text-purple-800 block">Sakit</span>
                        <strong className="text-xl font-mono text-purple-700">{dailySummary.statusCounts.Sakit} Orang</strong>
                      </div>
                      <div className="p-3 rounded-xl bg-slate-100 border border-line text-center">
                        <span className="text-xs font-bold text-slate-600 block">Libur / Nonaktif</span>
                        <strong className="text-xl font-mono text-slate-700">{dailySummary.statusCounts.Libur + dailySummary.statusCounts.Nonaktif} Orang</strong>
                      </div>
                    </div>

                    {/* Breakdown Per Divisi Harian */}
                    <div className="border border-line rounded-xl overflow-hidden">
                      <div className="p-3 bg-slate-50 border-b border-line font-bold text-sm text-slate-700">
                        Rincian Kehadiran Per Divisi Kerja
                      </div>
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-sm">
                          <thead>
                            <tr className="bg-slate-100/70 text-slate-600 font-semibold border-b border-line text-[13px]">
                              <th className="py-2 px-3">DIVISI / SEKSI</th>
                              <th className="py-2 px-3 text-center">TOTAL ANGGOTA</th>
                              <th className="py-2 px-3 text-center">HADIR</th>
                              <th className="py-2 px-3 text-center">TIDAK HADIR</th>
                              <th className="py-2 px-3 text-right">TOTAL UPAH DIVISI</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {DUTY_SECTIONS.filter((s) => s !== 'Semua').map((sec) => {
                              const secPersons = roster.filter((p) => p.dutySection === sec);
                              const secActive = secPersons.filter((p) => p.isActive).length;
                              const secInactive = secPersons.filter((p) => !p.isActive).length;
                              const secEntries = currentDayDraft.filter((e) => {
                                const p = rosterMap.get(e.volunteerId);
                                return p?.dutySection === sec;
                              });
                              const secHadir = secEntries.filter((e) => e.status === 'Hadir').length;
                              const secAbsen = secEntries.filter((e) => e.status === 'Izin' || e.status === 'Sakit' || e.status === 'Alpha').length;
                              // Upah hanya dihitung dari relawan yang benar-benar HADIR
                              const secEarned = secEntries
                                .filter((e) => e.status === 'Hadir')
                                .reduce((acc, curr) => acc + curr.earnedAmount, 0);

                              return (
                                <tr key={sec} className="hover:bg-slate-50">
                                  <td className="py-2 px-3 font-semibold text-slate-900">{sec}</td>
                                  <td className="py-2 px-3 text-center font-mono text-slate-500">
                                    {secInactive > 0 ? (
                                      <span>
                                        {secActive} <span className="text-xs text-slate-400">({secInactive} Nonaktif)</span>
                                      </span>
                                    ) : (
                                      <span>{secPersons.length}</span>
                                    )}
                                  </td>
                                  <td className="py-2 px-3 text-center font-mono font-bold text-emerald-700">{secHadir}</td>
                                  <td className="py-2 px-3 text-center font-mono text-amber-700">
                                    {secAbsen > 0 ? `${secAbsen} orang` : '-'}
                                  </td>
                                  <td className="py-2 px-3 text-right font-mono font-bold whitespace-nowrap">
                                    {renderSalary(secEarned)}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>
                ) : rekapPeriod === 'mingguan' ? (
                  <div className="overflow-x-auto">
                    <div className="p-3.5 border-b border-line flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm">
                      <span className="font-bold text-slate-800">
                        Matrix Kehadiran Mingguan (Senin s/d Minggu: {weekDays[0].formatted} – {weekDays[weekDays.length - 1].formatted})
                      </span>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-slate-400">Total Amprah Pekan Ini:</span>
                        <strong>{renderSalary(weeklySummary.totalEarned)}</strong>
                        <button
                          type="button"
                          onClick={() => {
                            if (!isSalaryUnlocked) {
                              handleOpenPinModalSalary('print-weekly');
                            } else {
                              setShowPrintWeeklyModal(true);
                            }
                          }}
                          className="ml-2 px-2.5 py-1 rounded-lg bg-ink hover:bg-ink-soft text-white font-bold text-[13px] flex items-center gap-1 cursor-pointer transition-colors shadow-xs"
                          title="Cetak Lembar Rekap Matrix Mingguan A4 / PDF"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          <span>Cetak Matrix (A4)</span>
                        </button>
                        <button
                          type="button"
                          onClick={handleExportCsv}
                          className="px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 font-bold text-[13px] flex items-center gap-1 cursor-pointer transition-colors"
                          title="Unduh Matrix Mingguan (CSV / Excel)"
                        >
                          <Download className="w-3 h-3 text-emerald-700" />
                          <span>Unduh CSV Mingguan</span>
                        </button>
                      </div>
                    </div>

                    <table className="w-full text-left text-sm">
                      <thead>
                        <tr className="bg-slate-50 text-slate-600 font-semibold border-b border-line text-[13px]">
                          <th className="py-2.5 px-3 w-10 text-center">NO</th>
                          <th className="py-2.5 px-3 min-w-[170px]">NAMA RELAWAN</th>
                          <th className="py-2.5 px-3">DIVISI</th>
                          {weekDays.map((d) => (
                            <th
                              key={d.date}
                              className={`py-2 px-2 text-center w-12 font-mono ${
                                d.label === 'Minggu'
                                  ? 'bg-rose-50 text-rose-700 font-bold'
                                  : d.label === 'Sabtu'
                                  ? 'bg-slate-100 text-slate-700 font-bold'
                                  : 'bg-slate-100/60'
                              }`}
                            >
                              <span className="">{d.label.slice(0, 3)}</span>
                            </th>
                          ))}
                          <th className="py-2.5 px-3 text-center">HADIR</th>
                          <th className="py-2.5 px-3 text-right">TOTAL UPAH</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {roster.map((person) => {
                          let hadirCount = 0;
                          const weekStatuses = weekDays.map((d) => {
                            // Tanggal masa depan (belum terlewati) tidak boleh direkap/diisi hadir
                            if (d.date > todayDateStr) {
                              return 'FUTURE';
                            }
                            const st = weeklyLedgerMap.get(`${person.id}:${d.date}`) || (person.isActive ? 'Belum Absen' : 'Nonaktif');
                            if (st === 'Hadir') hadirCount += 1;
                            return st;
                          });
                          const totalEarned = weeklyEarnedMap.get(person.id) || 0;

                          return (
                            <tr key={person.id} className={`hover:bg-slate-50/70 ${!person.isActive ? 'bg-slate-50/40 opacity-75' : ''}`}>
                              <td className="py-2 px-3 text-center font-mono text-slate-400">{person.no}</td>
                              <td className="py-2 px-3 font-semibold text-slate-900">
                                <span className={!person.isActive ? 'line-through text-slate-400' : ''}>
                                  {person.name}
                                </span>
                                {!person.isActive && (
                                  <span className="ml-1.5 text-[11px] font-mono text-rose-600 bg-rose-50 px-1 py-0.2 rounded border border-rose-200">
                                    Nonaktif
                                  </span>
                                )}
                              </td>
                              <td className="py-2 px-3 text-slate-500">{person.dutySection}</td>
                              {weekStatuses.map((st, idx) => (
                                <td key={idx} className="py-2 px-2 text-center font-mono font-bold">
                                  {st === 'Hadir' ? (
                                    <span className="text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded text-xs">✓</span>
                                  ) : st === 'Izin' ? (
                                    <span className="text-amber-700 bg-amber-50 px-1.5 py-0.5 rounded text-xs">I</span>
                                  ) : st === 'Sakit' ? (
                                    <span className="text-purple-700 bg-purple-50 px-1.5 py-0.5 rounded text-xs">S</span>
                                  ) : st === 'FUTURE' ? (
                                    <span className="text-slate-300 font-normal">·</span>
                                  ) : st === 'Belum Absen' ? (
                                    <span className="text-slate-300 font-normal">–</span>
                                  ) : (
                                    <span className="text-slate-300">-</span>
                                  )}
                                </td>
                              ))}
                              <td className="py-2 px-3 text-center font-mono font-bold text-slate-800">
                                {person.isActive ? `${hadirCount}d` : '-'}
                              </td>
                              <td className="py-2 px-3 text-right whitespace-nowrap">
                                {person.isActive ? renderSalary(totalEarned) : '-'}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <div className="p-3.5 border-b border-line flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm">
                      <span className="font-bold text-slate-800">Rekapitulasi Bulanan: {selectedMonth}</span>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-slate-400">Total Pengeluaran Kas BNI:</span>
                        <strong>{renderSalary(monthlySummary.totalEarned)}</strong>
                        <button
                          type="button"
                          onClick={handleExportCsv}
                          className="ml-2 px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 font-bold text-[13px] flex items-center gap-1 cursor-pointer transition-colors"
                          title="Unduh Rekapitulasi Bulanan (CSV / Excel)"
                        >
                          <Download className="w-3 h-3 text-emerald-700" />
                          <span>Unduh CSV Bulanan</span>
                        </button>
                      </div>
                    </div>

                    <table className="w-full text-left text-sm">
                      <thead>
                        <tr className="bg-slate-50 text-slate-600 font-semibold border-b border-line text-[13px]">
                          <th className="py-2.5 px-3 w-10 text-center">NO</th>
                          <th className="py-2.5 px-3 min-w-[180px]">NAMA LENGKAP</th>
                          <th className="py-2.5 px-3">DIVISI</th>
                          <th className="py-2.5 px-3 text-center">TOTAL HADIR</th>
                          <th className="py-2.5 px-3 text-center">IZIN / SAKIT</th>
                          <th className="py-2.5 px-3 text-right">TOTAL UPAH</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {roster.map((person) => {
                          const personMonthEntries = monthlyEntries.filter((e) => e.volunteerId === person.id);
                          const hadirCount = personMonthEntries.filter((e) => e.status === 'Hadir').length;
                          const izinCount = personMonthEntries.filter((e) => e.status === 'Izin' || e.status === 'Sakit').length;
                          const totalEarned = personMonthEntries
                            .filter((e) => e.status === 'Hadir')
                            .reduce((acc, e) => acc + e.earnedAmount, 0);

                          return (
                            <tr key={person.id} className={`hover:bg-slate-50/70 ${!person.isActive ? 'bg-slate-50/40 opacity-75' : ''}`}>
                              <td className="py-2 px-3 text-center font-mono text-slate-400">{person.no}</td>
                              <td className="py-2 px-3 font-semibold text-slate-900">
                                <span className={!person.isActive ? 'line-through text-slate-400' : ''}>
                                  {person.name}
                                </span>
                                {!person.isActive && (
                                  <span className="ml-1.5 text-[11px] font-mono text-rose-600 bg-rose-50 px-1 py-0.2 rounded border border-rose-200">
                                    Nonaktif
                                  </span>
                                )}
                              </td>
                              <td className="py-2 px-3 text-slate-500">{person.dutySection}</td>
                              <td className="py-2 px-3 text-center font-mono font-bold text-emerald-700">
                                {person.isActive ? `${hadirCount} Hari` : '-'}
                              </td>
                              <td className="py-2 px-3 text-center font-mono text-slate-600">
                                {person.isActive ? `${izinCount} Hari` : '-'}
                              </td>
                              <td className="py-2 px-3 text-right whitespace-nowrap">
                                {person.isActive ? renderSalary(totalEarned) : '-'}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {/* SUB-TAB 3: ARSIP LAPORAN */}
            {absensiSubTab === 'arsip' && (
              <div className="bg-white rounded-xl border border-line p-4 space-y-3 animate-in fade-in">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
                  <div>
                    <h3 className="font-bold text-sm text-slate-900">Arsip Tanggal Operasional</h3>
                    <span className="text-sm text-slate-400">Total {archivedDatesList.length} tanggal tersimpan</span>
                  </div>

                  <div className="flex items-center gap-2 flex-wrap">
                    <Link
                      href="/arsip"
                      className="px-3 py-1.5 rounded-lg bg-ink hover:bg-ink-soft text-white font-bold text-sm flex items-center gap-1.5 transition-colors"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>Buka Halaman Arsip Penuh (/arsip)</span>
                    </Link>

                    <div className="relative w-full sm:w-48">
                      <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                      <input
                        type="text"
                        value={searchArsip}
                        onChange={(e) => setSearchArsip(e.target.value)}
                        placeholder="Cari tanggal..."
                        className="w-full bg-slate-50 border border-line rounded-lg pl-8 pr-3 py-1 text-sm text-slate-800 focus:outline-none focus:border-blue-500 font-medium"
                      />
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
                  {archivedDatesList.map((dateStr) => {
                    const dayRecords = ledger.filter((e) => e.date === dateStr);
                    const summary = calculatePeriodSummary(dayRecords.length > 0 ? dayRecords : buildDailyEntries(roster, dateStr));
                    const isSelected = dateStr === selectedDate;

                    return (
                      <div
                        key={dateStr}
                        className={`p-3 rounded-xl border transition-colors flex items-center justify-between gap-3 ${
                          isSelected ? 'border-blue-500 bg-ink/5/20' : 'border-line bg-white hover:border-slate-300'
                        }`}
                      >
                        <div>
                          <div className="font-bold text-sm text-slate-900">{formatIndoDate(dateStr)}</div>
                          <div className="text-xs text-slate-400 font-mono">
                            {summary.statusCounts.Hadir} Hadir • {renderSalary(summary.totalEarned)}
                          </div>
                        </div>

                        <div className="flex items-center gap-1">
                          <button
                            onClick={() => {
                              setSelectedDate(dateStr);
                              setAbsensiSubTab('harian');
                            }}
                            className="px-2 py-1 rounded bg-slate-100 hover:bg-slate-200 text-slate-700 text-[13px] font-semibold transition-colors cursor-pointer"
                          >
                            Buka
                          </button>
                          <button
                            onClick={() => handleOpenPrintForDate(dateStr)}
                            className="p-1 rounded bg-ink/5 hover:bg-ink/10 text-ink transition-colors cursor-pointer"
                            title="Cetak SPJ A4"
                          >
                            <Printer className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* SUB-TAB 4: DAFTAR RELAWAN */}
            {absensiSubTab === 'roster' && (
              <div className="bg-white rounded-xl border border-line p-4 space-y-3 animate-in fade-in">
                <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                  <div>
                    <h3 className="font-bold text-sm text-slate-900">Daftar Relawan Dapur ({roster.length} Personel)</h3>
                    <span className="text-sm text-slate-400">Shift jadwal & tarif upah harian BGN</span>
                  </div>
                  <button
                    onClick={() => setShowAddModal(true)}
                    className="px-3 py-1.5 bg-ink hover:bg-ink/50 text-white font-bold text-sm rounded-lg transition-colors cursor-pointer flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>+ Tambah Relawan</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
                  {roster.map((person) => {
                    const todayEntry = currentDayDraft.find((e) => e.volunteerId === person.id);
                    return (
                    <div
                      key={person.id}
                      className={`p-3 rounded-xl border flex items-center justify-between gap-3 ${
                        person.isActive ? 'border-line bg-white' : 'border-rose-200 bg-rose-50/30 opacity-70'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        {todayEntry?.photoUrl ? (
                          <button
                            type="button"
                            onClick={() => setViewingPhotoModal({ url: todayEntry.photoUrl!, name: person.name, time: todayEntry.checkIn, distance: todayEntry.distanceMeters })}
                            className="w-10 h-10 rounded-xl overflow-hidden border-2 border-emerald-500 shrink-0 shadow cursor-pointer relative"
                            title="Lihat Foto Selfie Hari Ini"
                          >
                            <img src={todayEntry.photoUrl} alt="Selfie" className="w-full h-full object-cover" />
                          </button>
                        ) : (
                          <div className="w-10 h-10 rounded-xl bg-slate-100 border border-line flex items-center justify-center text-slate-400 font-bold text-sm shrink-0 font-mono">
                            #{person.no}
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="font-bold text-sm text-slate-900 flex items-center gap-1.5 truncate">
                            <span className="truncate">{person.name}</span>
                            {todayEntry?.photoUrl && (
                              <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" title="Sudah Absen Selfie Hari Ini" />
                            )}
                          </div>
                          <div className="text-xs text-slate-500 truncate">
                            {person.dutySection} • {person.defaultCheckIn}-{person.defaultCheckOut}
                          </div>
                          <div className="text-xs text-ink font-mono font-bold pt-0.5">
                            {renderSalary(person.dailyRate)}
                          </div>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          setEditingVolunteer(person);
                          setEditNameInput(person.name);
                          setEditRateInput(person.dailyRate.toString());
                          setEditSectionInput(person.dutySection);
                          setEditCheckInInput(person.defaultCheckIn);
                          setEditCheckOutInput(person.defaultCheckOut);
                          setEditIsActiveInput(person.isActive);
                          setEditNotesInput(person.notes || '');
                        }}
                        className="p-1.5 text-slate-400 hover:text-blue-600 bg-slate-50 rounded-lg border border-line cursor-pointer"
                        title={`Edit ${person.name}`}
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
      </main>

      {/* MODAL EDIT RELAWAN */}
      {editingVolunteer && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs overflow-y-auto no-print">
          <div className="bg-white rounded-xl border border-line shadow-2xl max-w-md w-full p-5 sm:p-6 space-y-4 my-auto animate-in fade-in zoom-in-95">
            <div className="flex items-center justify-between border-b border-line pb-3">
              <div>
                <h3 className="font-bold text-base text-slate-900">
                  Edit Data & Jadwal Relawan
                </h3>
                <span className="text-sm text-ink font-bold block">
                  #{editingVolunteer.no} - {editingVolunteer.name}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setEditingVolunteer(null)}
                className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveEditRoster} className="space-y-3.5 text-sm">
              <div>
                <label className="block text-slate-700 font-bold mb-1">
                  Nama Lengkap Relawan
                </label>
                <input
                  type="text"
                  value={editNameInput}
                  onChange={(e) => setEditNameInput(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 font-bold focus:outline-none focus:border-blue-600 "
                  required
                />
              </div>

              <div>
                <label className="block text-slate-700 font-bold mb-1">Peran / Divisi</label>
                <select
                  value={editSectionInput}
                  onChange={(e) => setEditSectionInput(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-slate-900 focus:outline-none focus:border-blue-600 cursor-pointer font-medium"
                >
                  {DUTY_SECTIONS.filter((s) => s !== 'Semua').map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-slate-700 font-bold mb-1">
                  Tarif Insentif Harian (Rp)
                </label>
                <input
                  type="number"
                  value={editRateInput}
                  onChange={(e) => setEditRateInput(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 font-mono font-bold focus:outline-none focus:border-blue-600"
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-700 font-bold mb-1">Jam Masuk Default</label>
                  <input
                    type="time"
                    value={editCheckInInput}
                    onChange={(e) => setEditCheckInInput(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-slate-900 font-mono focus:outline-none focus:border-blue-600"
                    required
                  />
                </div>
                <div>
                  <label className="block text-slate-700 font-bold mb-1">Jam Pulang Default</label>
                  <input
                    type="time"
                    value={editCheckOutInput}
                    onChange={(e) => setEditCheckOutInput(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-slate-900 font-mono focus:outline-none focus:border-blue-600"
                    required
                  />
                </div>
              </div>

              <div className="flex items-center gap-2 pt-1">
                <input
                  type="checkbox"
                  id="isActiveCheck"
                  checked={editIsActiveInput}
                  onChange={(e) => setEditIsActiveInput(e.target.checked)}
                  className="w-4 h-4 text-blue-600 rounded border-slate-300 cursor-pointer"
                />
                <label htmlFor="isActiveCheck" className="text-slate-800 font-bold cursor-pointer">
                  Status Personel Aktif (Terjadwal harian)
                </label>
              </div>

              <div>
                <label className="block text-slate-700 font-bold mb-1">Catatan Tambahan</label>
                <input
                  type="text"
                  value={editNotesInput}
                  onChange={(e) => setEditNotesInput(e.target.value)}
                  placeholder="Misal: Non-aktif / pengganti..."
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-slate-900 focus:outline-none focus:border-blue-600"
                />
              </div>

              <div className="pt-3 flex items-center justify-end gap-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setEditingVolunteer(null)}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl transition-colors cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-ink hover:bg-ink-soft text-white font-bold rounded-xl transition-colors cursor-pointer flex items-center gap-1.5"
                >
                  <Save className="w-4 h-4" />
                  <span>Simpan Perubahan</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL TAMBAH RELAWAN BARU */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs overflow-y-auto no-print">
          <div className="bg-white rounded-xl border border-line shadow-2xl max-w-md w-full p-5 sm:p-6 space-y-4 my-auto animate-in fade-in zoom-in-95">
            <div className="flex items-center justify-between border-b border-line pb-3">
              <div>
                <h3 className="font-bold text-base text-slate-900">
                  Tambah Relawan Dapur Baru
                </h3>
                <span className="text-sm text-slate-500">
                  Relawan akan ditambahkan ke master roster & jadwal harian
                </span>
              </div>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleAddPersonSubmit} className="space-y-3.5 text-sm">
              <div>
                <label className="block text-slate-700 font-bold mb-1">Nama Lengkap</label>
                <input
                  type="text"
                  value={newPersonName}
                  onChange={(e) => setNewPersonName(e.target.value)}
                  placeholder="Contoh: AHMAD FAUZI"
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3.5 py-2.5 text-slate-900 font-bold focus:outline-none focus:border-blue-600 "
                  required
                  autoFocus
                />
              </div>

              <div>
                <label className="block text-slate-700 font-bold mb-1">Peran / Divisi</label>
                <select
                  value={newPersonSection}
                  onChange={(e) => setNewPersonSection(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3.5 py-2.5 text-slate-900 focus:outline-none focus:border-blue-600 cursor-pointer font-medium"
                >
                  {DUTY_SECTIONS.filter((s) => s !== 'Semua').map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-slate-700 font-bold mb-1">Insentif Harian (Rp)</label>
                <input
                  type="number"
                  value={newPersonRate}
                  onChange={(e) => setNewPersonRate(e.target.value)}
                  placeholder="100000"
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3.5 py-2.5 text-slate-900 font-mono font-bold focus:outline-none focus:border-blue-600"
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-700 font-bold mb-1">Jam Masuk Shift</label>
                  <input
                    type="time"
                    value={newPersonCheckIn}
                    onChange={(e) => setNewPersonCheckIn(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-slate-900 font-mono focus:outline-none focus:border-blue-600"
                    required
                  />
                </div>
                <div>
                  <label className="block text-slate-700 font-bold mb-1">Jam Pulang Shift</label>
                  <input
                    type="time"
                    value={newPersonCheckOut}
                    onChange={(e) => setNewPersonCheckOut(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-slate-900 font-mono focus:outline-none focus:border-blue-600"
                    required
                  />
                </div>
              </div>

              <div className="pt-3 flex items-center justify-end gap-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl transition-colors cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-ink hover:bg-ink-soft text-white font-bold rounded-xl transition-colors cursor-pointer flex items-center gap-1.5"
                >
                  <Plus className="w-4 h-4" />
                  <span>Tambah Relawan</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL PRINT SPJ A4 ABSENSI */}
      {showPrintModalAbsensi && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs overflow-y-auto print:static print:p-0 print:m-0 print:bg-white print:overflow-visible">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-4xl w-full p-6 sm:p-8 space-y-6 my-8 animate-in fade-in print:shadow-none print:border-none print:p-0 print:m-0 print:max-w-full">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3 print:hidden">
              <div className="flex items-center gap-2">
                <FileSpreadsheet className="w-5 h-5 text-emerald-600" />
                <h3 className="font-bold text-base text-slate-900">
                  Pratinjau Lembar SPJ Amprah Upah Relawan (A4)
                </h3>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => window.print()}
                  className="px-3.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs rounded-xl shadow-xs flex items-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-4 h-4" />
                  <span>Cetak / PDF</span>
                </button>
                <button
                  onClick={() => setShowPrintModalAbsensi(false)}
                  className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="space-y-5 text-slate-900 print:text-black">
              <div className="text-center border-b-2 border-slate-900 pb-3 space-y-1">
                <h2 className="text-base font-black uppercase tracking-wider">
                  SATUAN PELAYANAN PROGRAM GIZI (SPPG) WONODRI 3
                </h2>
                <h3 className="text-xs sm:text-sm font-bold uppercase text-slate-700">
                  BERITA ACARA & REKAPITULASI AMPRAH UPAH RELAWAN DAPUR
                </h3>
                <p className="text-[11px] text-slate-500">
                  Jl. Erlangga Raya No 38, Kel. Pleburan, Kec. Semarang Selatan, Kota Semarang
                </p>
                <div className="text-xs font-mono font-bold text-slate-800 pt-0.5">
                  Tanggal: {formatIndoDate(printDateTarget)}
                </div>
                <p className="text-[10px] text-slate-500 italic">
                  Hanya menampilkan relawan yang hadir pada tanggal tersebut.
                </p>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-[11px] border-collapse border border-slate-300">
                  <thead>
                    <tr className="bg-slate-100 font-bold border-b border-slate-300">
                      <th className="p-1.5 border border-slate-300 text-center w-8">NO</th>
                      <th className="p-1.5 border border-slate-300">NAMA LENGKAP</th>
                      <th className="p-1.5 border border-slate-300">DIVISI</th>
                      <th className="p-1.5 border border-slate-300 text-center">STATUS</th>
                      <th className="p-1.5 border border-slate-300 text-center">MASUK</th>
                      <th className="p-1.5 border border-slate-300 text-right">TARIF</th>
                      <th className="p-1.5 border border-slate-300 text-right">HAK UPAH</th>
                      <th className="p-1.5 border border-slate-300 text-center w-20">TTD</th>
                    </tr>
                  </thead>
                  <tbody>
                    {printableEntries.map((entry) => {
                      const person = rosterMap.get(entry.volunteerId);
                      if (!person) return null;
                      const isNonAktif = !person.isActive;
                      return (
                        <tr key={entry.id} className={`border-b border-slate-200 ${isNonAktif ? 'bg-slate-50/50' : ''}`}>
                          <td className="p-1.5 border border-slate-300 text-center font-mono font-bold">
                            {person.no}
                          </td>
                          <td className="p-1.5 border border-slate-300 font-semibold">
                            <span className={isNonAktif ? 'line-through text-slate-400' : ''}>
                              {person.name}
                            </span>
                            {isNonAktif && (
                              <span className="text-[9px] text-rose-600 font-bold ml-1">
                                (Nonaktif)
                              </span>
                            )}
                          </td>
                          <td className="p-1.5 border border-slate-300">{person.dutySection}</td>
                          <td className="p-1.5 border border-slate-300 text-center font-semibold">{entry.status}</td>
                          <td className="p-1.5 border border-slate-300 text-center font-mono">{entry.checkIn || '-'}</td>
                          <td className="p-1.5 border border-slate-300 text-right font-mono">{isNonAktif ? '-' : formatRupiah(person.dailyRate)}</td>
                          <td className="p-1.5 border border-slate-300 text-right font-mono font-bold">{isNonAktif ? '-' : formatRupiah(entry.earnedAmount)}</td>
                          <td className="p-1.5 border border-slate-300 text-center text-slate-300">{isNonAktif ? '-' : `${person.no}. .....`}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot>
                    <tr className="bg-slate-50 font-bold">
                      <td colSpan={6} className="p-2 border border-slate-300 text-right uppercase text-[11px]">
                        Total Pengeluaran Upah:
                      </td>
                      <td className="p-2 border border-slate-300 text-right font-mono text-xs text-blue-900">
                        {formatRupiah(printableSummary.totalEarned)}
                      </td>
                      <td className="p-2 border border-slate-300 text-center text-[10px] text-slate-500">Lolos Audit</td>
                    </tr>
                  </tfoot>
                </table>
              </div>

              {/* Sign-Offs */}
              <div className="grid grid-cols-3 gap-4 pt-4 text-center text-xs">
                <div className="space-y-10">
                  <div>
                    <span className="text-slate-500 block text-[11px]">Mengetahui,</span>
                    <strong className="text-slate-900">Asisten Lapangan</strong>
                  </div>
                  <div>
                    <div className="font-bold underline text-slate-900">ARIEF RAHMAN HAKIM</div>
                    <span className="text-[10px] text-slate-500">PJ Operasional Dapur</span>
                  </div>
                </div>

                <div className="space-y-10">
                  <div>
                    <span className="text-slate-500 block text-[11px]">Diverifikasi oleh,</span>
                    <strong className="text-slate-900">Petugas Akuntansi</strong>
                  </div>
                  <div>
                    <div className="font-bold underline text-slate-900">SALSABIILA ZAINIMA, S.Ak</div>
                    <span className="text-[10px] text-slate-500">Verifikator Kas BNI SPPG</span>
                  </div>
                </div>

                <div className="space-y-10">
                  <div>
                    <span className="text-slate-500 block text-[11px]">Disetujui oleh,</span>
                    <strong className="text-slate-900">Kepala SPPG</strong>
                  </div>
                  <div>
                    <div className="font-bold underline text-slate-900">DICKY YUSUF MULYADI, S.M.</div>
                    <span className="text-[10px] text-slate-500">Penanggung Jawab SPPG</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL PRINT REKAPITULASI MATRIX MINGGUAN A4 */}
      {showPrintWeeklyModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs overflow-y-auto print:static print:p-0 print:m-0 print:bg-white print:overflow-visible">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-5xl w-full p-6 sm:p-8 space-y-5 my-8 animate-in fade-in print:shadow-none print:border-none print:p-0 print:m-0 print:max-w-full">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3 print:hidden">
              <div className="flex items-center gap-2">
                <FileSpreadsheet className="w-5 h-5 text-indigo-600" />
                <h3 className="font-bold text-base text-slate-900">
                  Pratinjau Lembar Rekapitulasi Matrix Mingguan (A4)
                </h3>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => window.print()}
                  className="px-3.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs rounded-xl shadow-xs flex items-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-4 h-4" />
                  <span>Cetak / PDF</span>
                </button>
                <button
                  onClick={() => setShowPrintWeeklyModal(false)}
                  className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="space-y-4 text-slate-900 print:text-black">
              <div className="text-center border-b-2 border-slate-900 pb-3 space-y-1">
                <h2 className="text-base font-black uppercase tracking-wider">
                  SATUAN PELAYANAN PROGRAM GIZI (SPPG) WONODRI 3
                </h2>
                <h3 className="text-xs sm:text-sm font-bold uppercase text-slate-700">
                  BERITA ACARA &amp; REKAPITULASI MATRIX UPAH RELAWAN DAPUR (MINGGUAN)
                </h3>
                <p className="text-[11px] text-slate-500">
                  Jl. Erlangga Raya No 38, Kel. Pleburan, Kec. Semarang Selatan, Kota Semarang
                </p>
                <div className="text-xs font-mono font-bold text-slate-800 pt-0.5">
                  Periode: {weekDays[0].label}, {weekDays[0].formatted} s/d {weekDays[weekDays.length - 1].label}, {weekDays[weekDays.length - 1].formatted}
                </div>
                <p className="text-[10px] text-slate-500 italic">
                  Rekapitulasi resmi presensi 7 hari kalender dan hak amprah upah relawan dapur.
                </p>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-[11px] border-collapse border border-slate-300">
                  <thead>
                    <tr className="bg-slate-100 font-bold border-b border-slate-300 text-[10px] uppercase">
                      <th className="p-1.5 border border-slate-300 text-center w-7">NO</th>
                      <th className="p-1.5 border border-slate-300 min-w-[140px]">NAMA RELAWAN</th>
                      <th className="p-1.5 border border-slate-300">DIVISI</th>
                      {weekDays.map((d) => (
                        <th
                          key={d.date}
                          className="p-1 border border-slate-300 text-center w-9 font-mono"
                        >
                          <span className="block text-[10px] font-bold">{d.label.slice(0, 3)}</span>
                          <span className="block text-[8px] font-normal text-slate-500">{d.date.slice(8)}</span>
                        </th>
                      ))}
                      <th className="p-1.5 border border-slate-300 text-center w-12">HADIR</th>
                      <th className="p-1.5 border border-slate-300 text-right w-16">TARIF</th>
                      <th className="p-1.5 border border-slate-300 text-right w-20">TOTAL UPAH</th>
                      <th className="p-1.5 border border-slate-300 text-center w-16">PARAF</th>
                    </tr>
                  </thead>
                  <tbody>
                    {roster.map((person) => {
                      let hadirCount = 0;
                      const dayMarks = weekDays.map((d) => {
                        if (d.date > todayDateStr) return '-';
                        const st = weeklyLedgerMap.get(`${person.id}:${d.date}`) || (person.isActive ? 'Belum Absen' : 'Nonaktif');
                        if (st === 'Hadir') {
                          hadirCount += 1;
                          return '✓';
                        }
                        if (st === 'Izin' || st === 'Sakit') return 'I';
                        if (st === 'Alpha') return 'A';
                        return '-';
                      });
                      const totalEarned = weeklyEarnedMap.get(person.id) || 0;
                      const isNonAktif = !person.isActive;

                      return (
                        <tr key={person.id} className={`border-b border-slate-200 ${isNonAktif ? 'bg-slate-50/50' : ''}`}>
                          <td className="p-1 border border-slate-300 text-center font-mono font-bold">
                            {person.no}
                          </td>
                          <td className="p-1 border border-slate-300 font-semibold">
                            <span className={isNonAktif ? 'line-through text-slate-400' : ''}>
                              {person.name}
                            </span>
                            {isNonAktif && (
                              <span className="text-[9px] text-rose-600 font-bold ml-1">
                                (Nonaktif)
                              </span>
                            )}
                          </td>
                          <td className="p-1 border border-slate-300 text-[10px]">{person.dutySection}</td>
                          {dayMarks.map((mark, idx) => (
                            <td
                              key={idx}
                              className={`p-1 border border-slate-300 text-center font-mono text-[10px] ${
                                mark === '✓' ? 'font-bold text-emerald-800' : 'text-slate-400'
                              }`}
                            >
                              {mark}
                            </td>
                          ))}
                          <td className="p-1 border border-slate-300 text-center font-mono font-bold">
                            {hadirCount}
                          </td>
                          <td className="p-1 border border-slate-300 text-right font-mono text-[10px]">
                            {isNonAktif ? '-' : formatRupiah(person.dailyRate)}
                          </td>
                          <td className="p-1 border border-slate-300 text-right font-mono font-bold text-[10px]">
                            {isNonAktif ? '-' : formatRupiah(totalEarned)}
                          </td>
                          <td className="p-1 border border-slate-300 text-center text-[10px] text-slate-300">
                            {isNonAktif ? '-' : `${person.no}. .....`}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot>
                    <tr className="bg-slate-100 font-bold">
                      <td colSpan={10} className="p-2 border border-slate-300 text-right uppercase text-[10px]">
                        Total Pengeluaran Upah Pekan Ini:
                      </td>
                      <td className="p-2 border border-slate-300 text-right font-mono text-xs text-blue-900" colSpan={2}>
                        {formatRupiah(weeklySummary.totalEarned)}
                      </td>
                      <td className="p-2 border border-slate-300 text-center text-[10px] text-slate-500">
                        Lolos Audit
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>

              {/* 4 TTD RESMI SPPG */}
              <div className="grid grid-cols-4 gap-2 pt-3 text-center text-[10px]">
                <div className="space-y-8">
                  <div>
                    <span className="text-slate-500 block">Petugas Timbangan / Security,</span>
                  </div>
                  <div>
                    <div className="font-bold underline uppercase text-slate-900">Security Andrie</div>
                    <span className="text-[9px] text-slate-500">Security SPPG</span>
                  </div>
                </div>

                <div className="space-y-8">
                  <div>
                    <span className="text-slate-500 block">Asisten Lapangan,</span>
                  </div>
                  <div>
                    <div className="font-bold underline uppercase text-slate-900">Arief Rahman Hakim</div>
                    <span className="text-[9px] text-slate-500">PJ Operasional Dapur</span>
                  </div>
                </div>

                <div className="space-y-8">
                  <div>
                    <span className="text-slate-500 block">Petugas Akuntansi,</span>
                  </div>
                  <div>
                    <div className="font-bold underline uppercase text-slate-900">Salsabiila Zainima, S.Ak</div>
                    <span className="text-[9px] text-slate-500">Verifikator Kas BNI</span>
                  </div>
                </div>

                <div className="space-y-8">
                  <div>
                    <span className="text-slate-500 block">Kepala SPPG,</span>
                  </div>
                  <div>
                    <div className="font-bold underline uppercase text-slate-900">Dicky Yusuf Mulyadi, S.M.</div>
                    <span className="text-[9px] text-slate-500">Penanggung Jawab SPPG</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL PIN ACCESS MENU OPERASIONAL */}
      {showPinModalMenu && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 no-print">
          <div className="bg-white rounded-xl border border-line shadow-2xl max-w-sm w-full p-6 space-y-4 animate-in fade-in">
            <div className="flex items-center gap-3 border-b border-slate-100 pb-3">
              <div className="w-10 h-10 rounded-xl bg-ink/5 text-ink flex items-center justify-center shrink-0">
                <Lock className="w-5 h-5 text-blue-600" />
              </div>
              <div>
                <h3 className="font-bold text-sm text-slate-900">Verifikasi PIN Cetak Menu</h3>
                <span className="text-[13px] text-slate-500">Dokumen Resmi SPPG Wonodri 3</span>
              </div>
            </div>

            <p className="text-sm text-slate-600 leading-relaxed">
              Dokumen ini memuat pengesahan resmi SPPG Wonodri 3. Masukkan <strong>Kode PIN Operator</strong> untuk mengunduh / mencetak PDF:
            </p>

            <form onSubmit={handleVerifyPinMenu} className="space-y-3.5">
              <div>
                <div className="relative">
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={10}
                    placeholder="Ketik PIN resmi..."
                    value={inputPinMenu}
                    onChange={(e) => setInputPinMenu(e.target.value)}
                    className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-xl focus:ring-2 focus:ring-blue-600 focus:outline-none font-mono"
                    required
                    autoFocus
                  />
                  <KeyRound className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                </div>
              </div>

              {pinErrorMenu && (
                <div className="p-2 rounded-lg bg-rose-50 border border-rose-200 text-sm font-bold text-rose-700 flex items-center gap-1.5">
                  <ShieldAlert className="w-4 h-4 shrink-0 text-rose-600" />
                  <span>{pinErrorMenu}</span>
                </div>
              )}

              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setShowPinModalMenu(false)}
                  className="w-1/2 py-2 rounded-xl text-sm font-bold text-slate-600 bg-slate-100 hover:bg-slate-200 transition-colors cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="w-1/2 py-2 rounded-xl text-sm font-bold text-white bg-ink hover:bg-ink-soft transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Buka Cetak</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL PIN SECURITY ABSENSI */}
      {showPinModalSalary && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs">
          <div className="bg-white rounded-xl border border-line shadow-2xl max-w-xs w-full p-5 space-y-3 animate-in fade-in">
            <div className="text-center space-y-1">
              <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center mx-auto">
                <KeyRound className="w-5 h-5 text-amber-600" />
              </div>
              <h3 className="font-bold text-sm text-slate-900">PIN Otoritas Upah</h3>
              <p className="text-[13px] text-slate-500">Masukkan PIN resmi untuk membuka rincian upah.</p>
            </div>

            <form onSubmit={handleVerifySalaryPin} className="space-y-3 pt-1">
              <div>
                <input
                  type="password"
                  maxLength={6}
                  autoFocus
                  value={pinInputSalary}
                  onChange={(e) => {
                    setPinInputSalary(e.target.value);
                    setPinErrorSalary('');
                  }}
                  placeholder="PIN..."
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-center text-lg font-mono font-bold tracking-widest text-slate-900 focus:outline-none focus:border-blue-600"
                />
                {pinErrorSalary && (
                  <p className="text-[13px] font-bold text-rose-600 text-center mt-1">
                    {pinErrorSalary}
                  </p>
                )}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowPinModalSalary(false);
                    setPinInputSalary('');
                    setPinErrorSalary('');
                  }}
                  className="flex-1 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm font-semibold"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="flex-1 py-1.5 rounded-lg bg-ink hover:bg-ink-soft text-white text-sm font-bold"
                >
                  Buka
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Kalender Menu */}
      {showCalendarModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4 no-print">
          <div className="bg-white rounded-xl border border-line shadow-xl max-w-xs w-full p-4 space-y-3">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <span className="font-semibold text-sm text-slate-900">
                {monthNames[calendarMonth]} {calendarYear}
              </span>
              <div className="flex items-center gap-1">
                <button onClick={prevMonth} className="p-1 rounded hover:bg-slate-100 cursor-pointer">
                  <ChevronLeft className="w-4 h-4 text-slate-600" />
                </button>
                <button onClick={nextMonth} className="p-1 rounded hover:bg-slate-100 cursor-pointer">
                  <ChevronRight className="w-4 h-4 text-slate-600" />
                </button>
                <button onClick={() => setShowCalendarModal(false)} className="p-1 rounded hover:bg-slate-100 cursor-pointer ml-1">
                  <X className="w-4 h-4 text-slate-400" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-7 gap-1 text-center text-xs font-bold text-slate-400 ">
              <span>Min</span><span>Sen</span><span>Sel</span><span>Rab</span><span>Kam</span><span>Jum</span><span>Sab</span>
            </div>

            <div className="grid grid-cols-7 gap-1">
              {Array.from({ length: firstDayOfWeek }).map((_, i) => (
                <div key={`empty-${i}`} className="h-8" />
              ))}
              {Array.from({ length: daysInMonth }).map((_, i) => {
                const day = i + 1;
                const dateStr = `${calendarYear}-${String(calendarMonth + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
                const hasMenu = availableDatesSet.has(dateStr);
                const isSelected = selectedDate === dateStr;

                return (
                  <button
                    key={dateStr}
                    onClick={() => {
                      setSelectedDate(dateStr);
                      setShowCalendarModal(false);
                    }}
                    className={`h-8 rounded text-sm font-bold transition-all flex items-center justify-center cursor-pointer ${
                      isSelected
                        ? 'bg-brand text-white'
                        : hasMenu
                        ? 'bg-ink/5 text-ink hover:bg-ink/10 font-bold border border-ink/15'
                        : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    {day}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* DRAWER KONTROL PANEL PORTAL (HAMBURGER - SLIDE DARI KIRI) */}
      {isDrawerOpen && (
        <div className="fixed inset-0 z-50 flex no-print">
          <div
            onClick={() => setIsDrawerOpen(false)}
            className="fixed inset-0 bg-slate-950/80 backdrop-blur-xs transition-opacity animate-in fade-in"
          />

          <div className="relative mr-auto w-full max-w-xs sm:max-w-sm bg-slate-900 border-r border-slate-800 text-white h-full p-6 flex flex-col justify-between shadow-2xl z-10 animate-in slide-in-from-left duration-200">
            <div className="space-y-6">
              {/* Drawer Header */}
              <div className="flex items-center justify-between border-b border-slate-800 pb-4">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-white p-1 flex items-center justify-center shrink-0 shadow-sm">
                    <Image src="/logo.png" alt="Logo BGN" width={28} height={28} className="object-contain" />
                  </div>
                  <div>
                    <strong className="text-sm text-white block">Portal SPPG Wonodri 3</strong>
                    <span className="text-xs text-slate-400">Pusat Kontrol Operasional & SDM</span>
                  </div>
                </div>

                <button
                  onClick={() => setIsDrawerOpen(false)}
                  className="p-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white transition-colors cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Navigation Modul Links */}
              <div className="space-y-2 text-sm font-semibold">
                <span className="text-xs font-bold text-slate-400 block px-1">
                  Menu Utama Portal
                </span>

                <Link
                  href="/"
                  onClick={() => setIsDrawerOpen(false)}
                  className="w-full flex items-start gap-3 p-3 rounded-2xl text-slate-300 hover:bg-slate-800 hover:text-white transition-all text-left cursor-pointer"
                >
                  <Utensils className="w-5 h-5 mt-0.5 shrink-0 text-blue-400" />
                  <div>
                    <div className="text-sm font-bold leading-tight">Laporan Harian (MBG)</div>
                    <div className="text-xs text-slate-400 pt-0.5">
                      Menu harian, kandungan gizi AKG, foto bento tray & alokasi sekolah
                    </div>
                  </div>
                </Link>

                <Link
                  href="/arsip"
                  onClick={() => setIsDrawerOpen(false)}
                  className="w-full flex items-start gap-3 p-3 rounded-2xl text-slate-300 hover:bg-slate-800 hover:text-white transition-all text-left cursor-pointer"
                >
                  <Archive className="w-5 h-5 mt-0.5 shrink-0 text-sky-400" />
                  <div>
                    <div className="text-sm font-bold leading-tight">Katalog Arsip Operasional</div>
                    <div className="text-xs text-slate-400 pt-0.5">
                      Direktori 126+ hari arsip historis berpaginasi
                    </div>
                  </div>
                </Link>

                <Link
                  href="/stok"
                  onClick={() => setIsDrawerOpen(false)}
                  className="w-full flex items-start gap-3 p-3 rounded-2xl text-slate-300 hover:bg-slate-800 hover:text-white transition-all text-left cursor-pointer"
                >
                  <Boxes className="w-5 h-5 mt-0.5 shrink-0 text-amber-400" />
                  <div>
                    <div className="text-sm font-bold leading-tight">Monitoring Stok Gudang</div>
                    <div className="text-xs text-slate-400 pt-0.5">
                      Kartu stok 32 bahan baku, log mutasi & stok opname
                    </div>
                  </div>
                </Link>

                <div className="pt-2">
                  <span className="text-xs font-bold text-slate-400 block px-1 mb-1.5">
                    Modul Presensi Relawan
                  </span>

                  <button
                    onClick={() => {
                      setAbsensiSubTab('harian');
                      setIsDrawerOpen(false);
                    }}
                    className={`w-full flex items-start gap-3 p-2.5 rounded-xl transition-all cursor-pointer text-left ${
                      absensiSubTab === 'harian'
                        ? 'bg-blue-600 text-white font-bold'
                        : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                    }`}
                  >
                    <CalendarIcon className="w-4 h-4 mt-0.5 shrink-0 text-emerald-400" />
                    <div>
                      <div className="text-sm font-bold">Presensi Harian</div>
                      <div className="text-xs text-slate-400">Checklist jam masuk & pulang personel</div>
                    </div>
                  </button>

                  <button
                    onClick={() => {
                      setAbsensiSubTab('rekap');
                      setRekapPeriod('mingguan');
                      setIsDrawerOpen(false);
                    }}
                    className={`w-full flex items-start gap-3 p-2.5 rounded-xl transition-all cursor-pointer text-left ${
                      absensiSubTab === 'rekap'
                        ? 'bg-blue-600 text-white font-bold'
                        : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                    }`}
                  >
                    <TableIcon className="w-4 h-4 mt-0.5 shrink-0 text-amber-400" />
                    <div>
                      <div className="text-sm font-bold">Rekapitulasi (Senin-Minggu)</div>
                      <div className="text-xs text-slate-400">Matrix 7 hari kalender kerja & beban upah</div>
                    </div>
                  </button>

                  <button
                    onClick={() => {
                      setAbsensiSubTab('roster');
                      setIsDrawerOpen(false);
                    }}
                    className={`w-full flex items-start gap-3 p-2.5 rounded-xl transition-all cursor-pointer text-left ${
                      absensiSubTab === 'roster'
                        ? 'bg-blue-600 text-white font-bold'
                        : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                    }`}
                  >
                    <Users className="w-4 h-4 mt-0.5 shrink-0 text-rose-400" />
                    <div>
                      <div className="text-sm font-bold">Daftar Relawan Dapur</div>
                      <div className="text-xs text-slate-400">Master 40 personel, shift & tarif upah</div>
                    </div>
                  </button>
                </div>

                <div className="pt-2">
                  <Link
                    href="/admin"
                    onClick={() => setIsDrawerOpen(false)}
                    className="w-full flex items-start gap-3 p-3 rounded-2xl text-slate-300 hover:bg-slate-800 hover:text-white transition-all text-left"
                  >
                    <FileSpreadsheet className="w-5 h-5 mt-0.5 shrink-0 text-purple-400" />
                    <div>
                      <div className="text-sm font-bold leading-tight">Panel Operator Admin</div>
                      <div className="text-xs text-slate-400 pt-0.5">
                        Input Menu Baru & Upload Dokumentasi Foto GDrive
                      </div>
                    </div>
                  </Link>
                </div>
              </div>

              {/* Quick Operation Actions */}
              <div className="pt-3 border-t border-slate-800 space-y-2">
                <span className="text-xs font-bold text-slate-400 block px-1">
                  Aksi Dokumen
                </span>

                <button
                  onClick={() => {
                    setIsDrawerOpen(false);
                    handleOpenPrintForDate(selectedDate);
                  }}
                  className="w-full flex items-center justify-between p-2.5 rounded-xl bg-slate-800/80 hover:bg-slate-800 text-slate-200 text-sm font-medium cursor-pointer transition-colors"
                >
                  <span className="flex items-center gap-2">
                    <Printer className="w-4 h-4 text-emerald-400" />
                    <span>Cetak Dokumen Terpilih</span>
                  </span>
                  <Lock className="w-3.5 h-3.5 text-slate-400" />
                </button>

                <button
                  onClick={() => {
                    setIsDrawerOpen(false);
                    handleExportCsv();
                  }}
                  className="w-full flex items-center justify-between p-2.5 rounded-xl bg-slate-800/80 hover:bg-slate-800 text-slate-200 text-sm font-medium cursor-pointer transition-colors"
                >
                  <span className="flex items-center gap-2">
                    <Download className="w-4 h-4 text-slate-300" />
                    <span>Unduh CSV Spreadsheet</span>
                  </span>
                  <ArrowUpRight className="w-3.5 h-3.5 text-slate-400" />
                </button>
              </div>
            </div>

            {/* Drawer Footer */}
            <div className="pt-4 border-t border-slate-800 text-[13px] text-slate-400 space-y-1">
              <div className="flex items-center justify-between font-mono">
                <span>Alokasi Porsi:</span>
                <span className="text-white font-bold">{totalMaster} Porsi (100%)</span>
              </div>
              <div className="flex items-center justify-between font-mono">
                <span>Plafon Upah Harian:</span>
                <span className="text-white font-bold">
                  {isSalaryUnlocked ? formatRupiah(totalRosterPlafon) : '••••••••'}
                </span>
              </div>
              <p className="text-xs text-slate-500 pt-1">
                Verifikasi: Arief Rahman Hakim (Aslap) & Salsabiila Zainima, S.Ak (Akuntan)
              </p>
            </div>
          </div>
        </div>
      )}

      {/* MODAL VIEW FOTO SELFIE PRESENSI REALTIME */}
      {viewingPhotoModal && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl p-5 max-w-sm w-full space-y-4 shadow-2xl text-center">
            <div className="flex items-center justify-between pb-2 border-b border-slate-800">
              <span className="text-sm font-bold text-white flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-emerald-400" />
                <span>Bukti Selfie GPS Relawan</span>
              </span>
              <button
                type="button"
                onClick={() => setViewingPhotoModal(null)}
                className="text-slate-400 hover:text-white text-sm font-bold px-2 py-1 bg-slate-800 rounded-lg cursor-pointer"
              >
                ✕ Tutup
              </button>
            </div>

            <div className="relative w-full aspect-square rounded-2xl overflow-hidden border border-slate-700 shadow-inner">
              <img
                src={viewingPhotoModal.url}
                alt="Foto Selfie Relawan"
                className="w-full h-full object-cover"
              />
            </div>

            <div className="text-left bg-slate-950/60 p-3 rounded-xl border border-slate-800/80 text-sm space-y-1">
              <p className="font-bold text-white">{viewingPhotoModal.name}</p>
              <p className="text-[13px] text-slate-400">Jam Hadir: {viewingPhotoModal.time}</p>
              <p className="text-[13px] text-emerald-400 font-mono">
                📍 Jarak GPS: {viewingPhotoModal.distance !== undefined ? `${viewingPhotoModal.distance} meter dari Dapur` : 'Terverifikasi'}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Footer */}
      <footer className="no-print border-t border-line bg-white mt-8">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-5 text-sm text-slate-600 flex flex-col sm:flex-row sm:items-center justify-between gap-1">
          <span>Portal transparansi operasional SPPG Wonodri 3, Kota Semarang</span>
          <span>Badan Gizi Nasional, Republik Indonesia</span>
        </div>
      </footer>

      <BottomTabs />
    </div>
  );
}

export default UnifiedPortal;
