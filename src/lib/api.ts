import { deteksiDummy, metrikDummy, ringkasanDummy, sesiDummy } from '../mocks/fixtures';
import {
  ambilDeteksiBackend,
  ambilRiwayatBackend,
  ambilSesiDemo,
  eksporBackend,
  keluarDemo,
  masukDemo,
  metrikBackend,
  ringkasanBackend,
  ubahStatusBackend,
  unggahBackend,
} from './backend';
import type { KoordinatUnggah } from './backend';
export type { KoordinatUnggah };
export { KOORDINAT_DEMO } from './backend';
import { ApiError } from './errors';
import type {
  DeteksiResult,
  FilterRiwayat,
  MetrikEvaluasi,
  Peran,
  RingkasanDashboard,
  SesiPengguna,
  StatusTinjauan,
} from '../types/detection';

/**
 * Lapisan API. Komponen tidak memanggil fetch langsung, hanya fungsi di file ini,
 * supaya perpindahan fixture -> backend asli tidak menyentuh UI.
 *
 * Dua mode:
 *  - integrasi (DEFAULT, tanpa .env): semua panggilan diteruskan ke
 *    lib/backend.ts, adapter untuk API Go yang sudah ada.
 *  - fixture (VITE_USE_FIXTURES=true): data dummy, backend tidak perlu hidup.
 *    Berguna untuk mengerjakan UI tanpa menjalankan Docker.
 *
 * Default sengaja dibuat "integrasi": clone baru langsung terhubung ke backend
 * tanpa perlu membuat .env lebih dulu. Konsekuensinya, kalau backend mati,
 * halaman menampilkan pesan gagal memuat, bukan data contoh.
 *
 * Catatan penting soal mode integrasi:
 *  - Backend TIDAK punya endpoint autentikasi. Sesi di mode ini adalah penanda
 *    peran di sessionStorage, bukan verifikasi kredensial (FR-01 belum terpenuhi).
 *  - Backend TIDAK punya /dashboard/ringkasan, /riwayat/:id, /evaluasi/metrik.
 *    Fungsi terkait menyusun hasilnya dari endpoint yang memang ada.
 */

export { ApiError };

export const PAKAI_FIXTURE = import.meta.env.VITE_USE_FIXTURES === 'true';

/** Delay buatan supaya state "memproses" terlihat saat mode fixture. */
function simulasiLatensi<T>(value: T, ms = 220): Promise<T> {
  return new Promise((resolve) => setTimeout(() => resolve(value), ms));
}

function saring(rows: DeteksiResult[], f: FilterRiwayat): DeteksiResult[] {
  return rows.filter((r) => {
    if (f.q) {
      const q = f.q.toLowerCase();
      if (!r.namaFile.toLowerCase().includes(q) && !r.transkrip.toLowerCase().includes(q)) return false;
    }
    if (f.kategori && r.kategori !== f.kategori) return false;
    if (f.prioritas && r.prioritas !== f.prioritas) return false;
    if (f.statusTinjauan && r.statusTinjauan !== f.statusTinjauan) return false;
    if (f.dari && r.waktu < f.dari) return false;
    if (f.sampai && r.waktu > f.sampai) return false;
    return true;
  });
}

/**
 * Mode fixture saja: menyimpan peran yang sedang dipakai demo supaya halaman
 * admin-only (FR-11) tetap bisa dibuka setelah refresh.
 */
const KUNCI_PERAN_DEMO = 'demo-peran';

function peranDemo(): Peran {
  return sessionStorage.getItem(KUNCI_PERAN_DEMO) === 'administrator' ? 'administrator' : 'operator';
}

export function ambilSesi(): Promise<SesiPengguna | null> {
  if (PAKAI_FIXTURE) return simulasiLatensi(sesiDummy[peranDemo()]);
  return ambilSesiDemo();
}

export function masuk(username: string, password: string): Promise<SesiPengguna> {
  if (PAKAI_FIXTURE) {
    const peran: Peran = username === 'admin' ? 'administrator' : 'operator';
    sessionStorage.setItem(KUNCI_PERAN_DEMO, peran);
    return simulasiLatensi(sesiDummy[peran]);
  }
  // Password sengaja tidak dikirim: backend tidak punya endpoint login.
  void password;
  return masukDemo(username);
}

export function keluar(): Promise<void> {
  if (PAKAI_FIXTURE) {
    sessionStorage.removeItem(KUNCI_PERAN_DEMO);
    return simulasiLatensi(undefined);
  }
  return keluarDemo();
}

export function ambilRingkasan(): Promise<RingkasanDashboard> {
  if (PAKAI_FIXTURE) return simulasiLatensi(ringkasanDummy);
  return ringkasanBackend();
}

export function ambilRiwayat(filter: FilterRiwayat): Promise<DeteksiResult[]> {
  if (PAKAI_FIXTURE) return simulasiLatensi(saring(deteksiDummy, filter));
  return ambilRiwayatBackend(filter);
}

export function ambilDeteksi(id: string): Promise<DeteksiResult> {
  if (PAKAI_FIXTURE) {
    const found = deteksiDummy.find((d) => d.id === id);
    if (!found) return Promise.reject(new ApiError({ kode: 'NOT_FOUND', pesan: `Sampel ${id} tidak ditemukan.` }));
    return simulasiLatensi(found);
  }
  return ambilDeteksiBackend(id);
}

export function ambilMetrik(): Promise<MetrikEvaluasi> {
  if (PAKAI_FIXTURE) return simulasiLatensi(metrikDummy);
  return metrikBackend();
}

/** FR-14 — operator/admin mencatat bahwa peringatan sudah ditinjau. */
export function ubahStatusTinjauan(id: string, statusBaru: StatusTinjauan): Promise<DeteksiResult> {
  if (PAKAI_FIXTURE) {
    const idx = deteksiDummy.findIndex((d) => d.id === id);
    if (idx === -1) {
      return Promise.reject(new ApiError({ kode: 'NOT_FOUND', pesan: `Sampel ${id} tidak ditemukan.` }));
    }
    deteksiDummy[idx] = { ...deteksiDummy[idx], statusTinjauan: statusBaru };
    return simulasiLatensi(deteksiDummy[idx]);
  }
  return ubahStatusBackend(id, statusBaru);
}

/**
 * FR-12 + NFR-04: ekspor HARUS lewat backend supaya aksinya tercatat di audit log.
 * Jangan diganti jadi pembuatan Blob dari data yang sudah ada di browser.
 *
 * Catatan mode integrasi: backend belum punya audit log, jadi klaim "tercatat
 * pada log" di EksporPage belum bisa dibuktikan.
 */
export async function eksporCsv(): Promise<void> {
  if (PAKAI_FIXTURE) {
    await simulasiLatensi(undefined);
    throw new ApiError({
      kode: 'FIXTURE_NO_EXPORT',
      pesan: 'Ekspor CSV tidak tersedia di mode fixture.',
      tindakan: 'Set VITE_USE_FIXTURES=false dan jalankan backend untuk menguji FR-12.',
    });
  }

  return eksporBackend();
}

/** FR-02 — unggah sampel WAV. Batas ukuran dan durasi ditegakkan di sini dan di backend. */
export const BATAS_UKURAN_MB = 50;

export function unggahAudio(file: File, koordinat?: KoordinatUnggah | null): Promise<DeteksiResult> {
  if (file.size > BATAS_UKURAN_MB * 1024 * 1024) {
    throw new ApiError({
      kode: 'FILE_TOO_LARGE',
      pesan: `Ukuran file ${(file.size / 1024 / 1024).toFixed(1)} MB melebihi batas ${BATAS_UKURAN_MB} MB.`,
      tindakan: 'Potong rekaman menjadi bagian yang lebih pendek, lalu unggah ulang.',
    });
  }
  if (!file.name.toLowerCase().endsWith('.wav')) {
    throw new ApiError({
      kode: 'FORMAT_INVALID',
      pesan: `Berkas ${file.name} bukan format WAV.`,
      tindakan: 'Konversi ke WAV (PCM 16-bit) sebelum diunggah.',
    });
  }

  if (PAKAI_FIXTURE) {
    const baru: DeteksiResult = {
      ...deteksiDummy[0],
      id: `d-baru-${Date.now()}`,
      namaFile: file.name,
      ukuranByte: file.size,
      waktu: new Date().toISOString(),
      statusPemrosesan: 'memproses',
      statusTinjauan: 'belum-ditinjau',
      // Mode fixture meniru perilaku adapter: koordinat yang dikirim dipakai,
      // kalau kosong kembali ke titik contoh.
      koordinat: koordinat
        ? {
            lat: koordinat.latitude,
            lng: koordinat.longitude,
            labelSimulasi: 'Koordinat simulasi — bukan lokasi nyata',
          }
        : deteksiDummy[0].koordinat,
    };
    return simulasiLatensi(baru, 400);
  }

  return unggahBackend(file, koordinat);
}
