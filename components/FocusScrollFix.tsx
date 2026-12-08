'use client';

import { useEffect } from 'react';

// Di HP, keyboard virtual menutupi kolom yang sedang diisi karena halaman
// tidak ikut bergeser. Komponen ini menggeser kolom yang fokus ke tengah
// layar setiap kali keyboard muncul/berubah ukuran, di semua halaman.
export default function FocusScrollFix() {
  useEffect(() => {
    if (!window.matchMedia('(pointer: coarse)').matches) return;

    let timer: ReturnType<typeof setTimeout> | null = null;
    const scrollFocusedIntoView = () => {
      const el = document.activeElement as HTMLElement | null;
      if (!el) return;
      const tag = el.tagName;
      if (tag !== 'INPUT' && tag !== 'TEXTAREA' && tag !== 'SELECT') return;
      if (timer) clearTimeout(timer);
      // Tunggu animasi keyboard selesai, baru geser kolom ke tengah layar.
      timer = setTimeout(() => {
        el.scrollIntoView({ block: 'center', behavior: 'smooth' });
      }, 300);
    };

    document.addEventListener('focusin', scrollFocusedIntoView);
    // Keyboard numerik/teks beda tinggi; geser ulang saat viewport berubah.
    window.visualViewport?.addEventListener('resize', scrollFocusedIntoView);
    return () => {
      document.removeEventListener('focusin', scrollFocusedIntoView);
      window.visualViewport?.removeEventListener('resize', scrollFocusedIntoView);
      if (timer) clearTimeout(timer);
    };
  }, []);

  return null;
}
