import type { KoordinatUnggah } from './backend';

/**
 * Aturan pembacaan koordinat dari form unggah. Dipisah dari komponen supaya
 * bisa dipakai bersama oleh PemilihKoordinat dan UploadZone, dan supaya
 * berkas komponen hanya mengekspor komponen (aturan react-refresh).
 *
 * Backend menyimpan DECIMAL(10,8) dan DECIMAL(11,8) tanpa validasi rentang,
 * jadi pemeriksaan tanda dan batas dilakukan di sini sebelum permintaan dikirim.
 */

const LAT_MIN = -90;
const LAT_MAKS = 90;
const LNG_MIN = -180;
const LNG_MAKS = 180;

/** Menerima koma sebagai pemisah desimal, karena itu yang biasa diketik. */
export function keAngka(teks: string): number | null {
  if (teks.trim() === '') return null;
  const n = Number(teks.replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}

/** Mengembalikan pesan galat, atau null kalau koordinat sah (termasuk saat kosong). */
export function periksaKoordinat(latTeks: string, lngTeks: string): string | null {
  const lat = keAngka(latTeks);
  const lng = keAngka(lngTeks);

  if (lat === null && lng === null) return null;
  if (lat === null || lng === null) {
    return 'Isi kedua kolom, atau kosongkan keduanya untuk memakai titik contoh.';
  }
  if (lat < LAT_MIN || lat > LAT_MAKS) {
    return `Lintang harus antara ${LAT_MIN} dan ${LAT_MAKS}. Periksa kembali tandanya (selatan = negatif).`;
  }
  if (lng < LNG_MIN || lng > LNG_MAKS) {
    return `Bujur harus antara ${LNG_MIN} dan ${LNG_MAKS}. Periksa kembali tandanya (barat = negatif).`;
  }
  return null;
}

/** Koordinat siap kirim, atau null bila kolom dibiarkan kosong. */
export function bacaKoordinat(latTeks: string, lngTeks: string): KoordinatUnggah | null {
  if (periksaKoordinat(latTeks, lngTeks)) return null;
  const lat = keAngka(latTeks);
  const lng = keAngka(lngTeks);
  if (lat === null || lng === null) return null;
  return { latitude: lat, longitude: lng };
}
