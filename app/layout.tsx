import type { Metadata } from 'next';
import localFont from 'next/font/local';
import FocusScrollFix from '@/components/FocusScrollFix';
import './globals.css';

/* Rebrand total (Des 2026): satu keluarga font, Plus Jakarta Sans —
   dirancang di Indonesia, untuk program Indonesia. */
const plusJakarta = localFont({
  src: './fonts/plus-jakarta-sans-latin.woff2',
  variable: '--font-plus-jakarta',
  display: 'swap',
  weight: '400 800',
});

export const metadata: Metadata = {
  title: 'Arsip Operasional • SPPG Wonodri 3 Kota Semarang',
  description:
    'Portal transparansi operasional resmi SPPG Wonodri 3: arsip harian menu Makan Bergizi Gratis (MBG), angka kandungan gizi (AKG), dokumentasi dapur, dan data penerima manfaat.',
  icons: {
    icon: [
      { url: '/favicon.ico', sizes: 'any' },
      { url: '/logo.png', type: 'image/png' },
    ],
    shortcut: '/favicon.ico',
    apple: '/logo.png',
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="id" className={plusJakarta.variable}>
      <body className="min-h-screen bg-paper text-ink antialiased selection:bg-brand selection:text-white font-sans">
        <FocusScrollFix />
        {children}
      </body>
    </html>
  );
}
