export interface AkgValues {
  energyKcal: number;
  proteinG: number;
  fatG: number;
  carbsG: number;
  fiberG: number;
}

/**
 * Periksa kewajaran angka AKG sebelum menu disimpan.
 *
 * Energi hasil hitungan makro (protein 4, lemak 9, karbohidrat 4 kkal/g)
 * harus mendekati energi yang tertulis. Selisih besar hampir selalu berarti
 * salah ketik — kasus nyata 8 Des 2026: lemak dan karbohidrat tertukar
 * (lemak 97,42 g, karbo 20,17 g), dan versi portal sebelumnya lemak
 * tertulis sama persis dengan protein.
 *
 * Mengembalikan daftar peringatan (kosong = wajar). AKG kosong (0) tidak
 * diperiksa di sini; itu sudah ditangani konfirmasi AKG kosong.
 */
export function checkAkg(label: string, akg: AkgValues): string[] {
  const warnings: string[] = [];
  const { energyKcal, proteinG, fatG, carbsG } = akg;
  if (energyKcal <= 0 || proteinG <= 0 || fatG <= 0 || carbsG <= 0) return warnings;

  const computed = proteinG * 4 + fatG * 9 + carbsG * 4;
  const tolerance = Math.max(60, energyKcal * 0.12);
  if (Math.abs(computed - energyKcal) > tolerance) {
    warnings.push(
      `AKG Porsi ${label}: energi tertulis ${energyKcal} kkal, tapi hitungan protein+lemak+karbohidrat = ±${Math.round(computed)} kkal. Kemungkinan salah ketik.`
    );
    if (fatG > carbsG) {
      warnings.push(
        `Lemak Porsi ${label} (${fatG} g) lebih besar dari karbohidratnya (${carbsG} g) — lemak dan karbohidrat mungkin tertukar.`
      );
    }
  }
  return warnings;
}
