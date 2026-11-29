import type { KesalahanApi } from '../types/detection';

/**
 * NFR-08 — error yang membawa `tindakan`, bukan sekadar pesan.
 *
 * Dipisah ke modul sendiri supaya lapisan adapter (lib/backend.ts) bisa
 * melempar error yang sama tanpa impor melingkar ke lib/api.ts.
 */
export class ApiError extends Error {
  kode: string;
  tindakan?: string;

  constructor(e: KesalahanApi) {
    super(e.pesan);
    this.name = 'ApiError';
    this.kode = e.kode;
    this.tindakan = e.tindakan;
  }
}

/** Saran tindakan per status HTTP, dipakai saat backend membalas tanpa `error`. */
export function saranUntukStatus(status: number): string {
  if (status === 400) return 'Periksa kelengkapan data yang dikirim.';
  if (status === 401) return 'Sesi tidak valid, masuk ulang.';
  if (status === 404) return 'Data yang diminta tidak ditemukan.';
  if (status >= 500) return 'Periksa log backend: docker compose logs go-backend.';
  return 'Coba lagi beberapa saat.';
}
