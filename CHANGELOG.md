# Changelog

## Unreleased — daily period cooking documents
- `Batch 26` (masuk 06 Des 2026 -> masak 07 Des 2026): 13 bahan, 26 mutasi, 487 item master. Angka verbatim nota 06 Des: KIKKOMAN SC YAKINIKU 5 L, SAUCE 1.9 L, MAIZENA 1.5 KG, GULA PASIR 3 KG, GARAM 1.5 KG, BOMBAY 2 KG, BAWANG PUTIH 2 KG, AYAM FILLET PAHA/DADA 63 KG, TAHU SUSU (KONFIRMASI) 1576 PCS, BAYAM 30 KG, JAGUNG 30 KG, ANGGUR 11 KRAT. HADAY PREMIUM SOY tercantum tanpa JUMLAH (di-input 0, perlu konfirmasi). Menu 07 Des belum terbit.
- `Batch 25` (masuk 03 Des 2026 -> masak 04 Des 2026): 17 bahan, 34 mutasi, 474 item master. Verbatim OCR nota: `BERAS` 100 KG, `MINYAK GORENG` 54 L, `AYAM FILLET` 63 KG, `TAHU KUNING` 1.579 `PCS`, `KELENGKENG` 6 `KRAT`, `SEREH` 20 `BATANG`, `HOUSE KARI JAPAI` 1 KG. Menu 04 Des belum terbit.
- `Batch 24` (masuk 02 Des 2026 -> masak 03 Des 2026): 24 bahan, 48 mutasi, 457 item master. Verbatim nota: `SC TOMAT` 1 `JERIGEN`, `MUSHROOM SOY SC` 2 `BOTOL`, `BAWANG MERAH GORENG` 1 KG (nama 2 baris di nota), `BOMBAY`, `UNCLANG`, `TEMPE` 62 `PAPAN`, `PISANG` 1.238 `PCS`. Menu 03 Des belum terbit.
- `Batch 23` (masuk 01 Des 2026 -> masak 02 Des 2026): 17 bahan, 34 mutasi, 433 item master. Nama bahan verbatim nota (`SC TIRAM`, `IKAN DORRY GILING`), satuan `L`/`KG`/`PCS`; menu 02 Des belum terbit sehingga catatan batch tanpa nama menu.
- `Batch 22` (masuk 30 Nov 2026 -> masak 01 Des 2026): 17 bahan, 34 mutasi, 416 item master. Menu resmi 01 Des belum terbit sehingga catatan batch tidak menyebut menu.
- `WEEK_OUT` and `MONTH_OUT` now show detailed BA-BOM outgoing cooking reports grouped by recorded usage date, one A4 page for each date.
- Download each date as a separate PDF or batch-download all dated PDFs in a ZIP; printing all preview pages inserts page breaks. The period range counts actual cooking dates, excludes dates with no outgoing usage, and reports an empty period without exporting files.
- From 17 Nov onward the daily-production portion count is 1,541 (not the 1,553 master-service count); prior dates retain their historical production count. Period BA headers, narratives, menu/BOM text, batch OUT notes, and migrated saved movement notes reflect the correction; the stock roster itself remains 1,553.
- Daily PDFs retain the BGN header/logo, Security Andrie (Petugas Timbangan / Security), three other signatories, physical-only quantities, and per-unit totals.
- `pnpm test:stock-period` verifies cutoff dates, migrated notes, generated PDFs/ZIPs, and signatories.
