import { deteksiDummy, metrikDummy, ringkasanDummy, sesiDummy } from '../mocks/fixtures';
import {
  ambilAkunSemuaBackend,
  ambilDeteksiBackend,
  ambilRiwayatBackend,
  ambilSesiBackend,
  eksporBackend,
  hapusAkunBackend,
  keluarBackend,
  masukBackend,
  metrikBackend,
  ringkasanBackend,
  tambahAkunBackend,
  ubahAkunBackend,
  ubahStatusBackend,
  unggahBackend,
} from './backend';
import type { AkunBaru, KoordinatUnggah, PerubahanAkun } from './backend';
export type { AkunBaru, KoordinatUnggah, PerubahanAkun };
export { KOORDINAT_DEMO } from './backend';
import { ApiError } from './errors';
import type {
  AkunPengguna,
  DeteksiResult,
  FilterRiwayat,
  MetrikEvaluasi,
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
 *  - Login/logout/sesi memakai endpoint auth backend asli (FR-01): cookie
 *    HttpOnly `ht_session` yang menyetel sesi, bukan penanda sessionStorage.
 *    Di mode fixture saja sesi berupa penanda peran demo.
 *  - Backend TIDAK punya /dashboard/ringkasan dan /evaluasi/metrik. Ringkasan
 *    dihitung dari daftar insiden; metrik masih stub (FR-13).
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
 * Mode fixture saja: menyimpan identitas demo yang sedang dipakai supaya
 * halaman admin-only (FR-11) tetap bisa dibuka setelah refresh tanpa backend.
 */
const KUNCI_SESI_DEMO = 'demo-sesi';

/** Akun fixture (bisa berubah selama halaman hidup, mis. ditambah halaman Kelola Akun). */
let akunFixture: AkunPengguna[] = [
  { id: 'u-1', username: 'operator', peran: 'operator', status: 'aktif' },
  { id: 'u-2', username: 'admin', peran: 'administrator', status: 'aktif' },
];

function sesiFixture(): SesiPengguna | null {
  const tersimpan = sessionStorage.getItem(KUNCI_SESI_DEMO);
  if (tersimpan) {
    try {
      const parsed = JSON.parse(tersimpan) as SesiPengguna;
      if (parsed && typeof parsed.username === 'string') return parsed;
    } catch {
      // Penanda rusak: anggap belum masuk.
    }
  }
  return null;
}

function simpanSesiFixture(sesi: SesiPengguna): void {
  sessionStorage.setItem(KUNCI_SESI_DEMO, JSON.stringify(sesi));
}

export function ambilSesi(): Promise<SesiPengguna | null> {
  if (PAKAI_FIXTURE) return simulasiLatensi(sesiFixture());
  // Integrasi: tanya backend lewat cookie ht_session (GET /auth/me).
  return ambilSesiBackend();
}

export function masuk(username: string, password: string): Promise<SesiPengguna> {
  if (PAKAI_FIXTURE) {
    // Fixture tidak memeriksa password; username akun fixture dipakai apa
    // adanya, username tak dikenal jatuh ke operator seperti perilaku lama.
    const ditemukan = akunFixture.find((a) => a.username.toLowerCase() === username.trim().toLowerCase());
    const sesi: SesiPengguna = ditemukan
      ? { id: ditemukan.id, username: ditemukan.username, peran: ditemukan.peran }
      : sesiDummy[username.trim().toLowerCase() === 'admin' ? 'administrator' : 'operator'];
    simpanSesiFixture(sesi);
    return simulasiLatensi(sesi);
  }
  return masukBackend(username, password);
}

export function keluar(): Promise<void> {
  if (PAKAI_FIXTURE) {
    sessionStorage.removeItem(KUNCI_SESI_DEMO);
    return simulasiLatensi(undefined);
  }
  return keluarBackend();
}

/* ---------------------- FR-11: kelola akun (admin) ---------------------- */

function galatAkunFixture(kode: string, pesan: string, tindakan?: string): ApiError {
  return new ApiError({ kode, pesan, tindakan });
}

export function ambilAkunSemua(): Promise<AkunPengguna[]> {
  if (PAKAI_FIXTURE) return simulasiLatensi(akunFixture.map((a) => ({ ...a })));
  return ambilAkunSemuaBackend();
}

export function tambahAkun(input: AkunBaru): Promise<AkunPengguna> {
  if (PAKAI_FIXTURE) {
    if (akunFixture.some((a) => a.username.toLowerCase() === input.username.trim().toLowerCase())) {
      return Promise.reject(galatAkunFixture('HTTP_409', 'Username sudah digunakan akun lain.'));
    }
    const baru: AkunPengguna = {
      id: `u-${Date.now()}`,
      username: input.username.trim(),
      peran: input.peran,
      status: input.status,
      dibuatPada: new Date().toISOString(),
    };
    akunFixture = [...akunFixture, baru];
    return simulasiLatensi(baru);
  }
  return tambahAkunBackend(input);
}

export function ubahAkun(id: string, perubahan: PerubahanAkun): Promise<AkunPengguna> {
  if (PAKAI_FIXTURE) {
    const idx = akunFixture.findIndex((a) => a.id === id);
    if (idx === -1) {
      return Promise.reject(galatAkunFixture('NOT_FOUND', `Akun ${id} tidak ditemukan.`));
    }
    akunFixture[idx] = {
      ...akunFixture[idx],
      ...(perubahan.peran ? { peran: perubahan.peran } : {}),
      ...(perubahan.status ? { status: perubahan.status } : {}),
    };
    // Peran/status akun yang sedang masuk ikut diselaraskan di sesi demo.
    const sesi = sesiFixture();
    if (sesi && sesi.id === id) {
      simpanSesiFixture({ ...sesi, peran: akunFixture[idx].peran });
    }
    return simulasiLatensi(akunFixture[idx]);
  }
  return ubahAkunBackend(id, perubahan);
}

export function hapusAkun(id: string): Promise<void> {
  if (PAKAI_FIXTURE) {
    const ada = akunFixture.some((a) => a.id === id);
    if (!ada) {
      return Promise.reject(galatAkunFixture('NOT_FOUND', `Akun ${id} tidak ditemukan.`));
    }
    akunFixture = akunFixture.filter((a) => a.id !== id);
    return simulasiLatensi(undefined);
  }
  return hapusAkunBackend(id);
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
 * Backend mencatat aksi ekspor ke audit log (NFR-04) — itu sebabnya ekspor
 * selalu lewat endpoint backend, termasuk saat pengguna adalah administrator
 * satu-satunya yang boleh mengaksesnya (403 untuk operator).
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
