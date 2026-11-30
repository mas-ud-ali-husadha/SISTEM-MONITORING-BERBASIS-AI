import type {
  DeteksiResult,
  FilterRiwayat,
  KategoriIndikasi,
  KoordinatSimulasi,
  MetrikEvaluasi,
  Peran,
  Prioritas,
  RingkasanDashboard,
  SesiPengguna,
  StatusTinjauan,
} from '../types/detection';
import { ApiError, saranUntukStatus } from './errors';

/**
 * Lapisan adapter ke backend Go yang SUDAH ADA, tanpa mengubah backend.
 *
 * Aturan mainnya: nilai dan bentuk data mengikuti backend apa adanya, lalu
 * diterjemahkan ke model frontend (camelCase, DeteksiResult) di sini saja.
 * Tidak ada komponen yang boleh tahu soal snake_case atau nama endpoint Go.
 *
 * Peta endpoint yang dipakai (lihat laporan_temuan_integrasi.txt):
 *   GET   /api/incidents                    -> riwayat, detail, ringkasan
 *   PATCH /api/incidents/:id/status         -> ubah status peninjauan
 *   GET   /api/incidents/export             -> unduh CSV
 *   POST  /api/audio/upload (field "audio") -> unggah + STT
 *
 * Endpoint yang TIDAK ada di backend dan tidak boleh ditambahkan:
 *   /me, /auth/login, /auth/logout, /dashboard/ringkasan, /riwayat/:id,
 *   /evaluasi/metrik. Konsekuensinya dicatat di komentar masing-masing fungsi.
 */

const BASE = '/api';

/** Satu baris `audio_transcripts` apa adanya dari backend (snake_case). */
type InsidenBackend = {
  id: number;
  audio_path: string;
  transcript_text: string;
  threat_level: string;
  keywords_detected: string;
  latitude: number;
  longitude: number;
  review_status: string;
  created_at: string;
};

/**
 * Backend mengembalikan `{"data": null}` kalau tabel kosong (nil slice di Go),
 * bukan array kosong. Tipe ini sengaja mengizinkan null supaya adapter wajib
 * menanganinya — kalau tidak, `.map()` akan meledak di halaman dashboard.
 */
type ResponsDaftar = { data: InsidenBackend[] | null };

type ResponsUnggah = {
  message: string;
  data: {
    id: number;
    transcript: string;
    threat_level: string;
    keywords: string;
    trigger_siren: boolean;
  };
};

async function panggil<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    // Backend belum memakai cookie, tapi ini menyiapkan jalan saat auth ada.
    credentials: 'include',
    ...init,
  });

  if (!res.ok) {
    // Backend membalas { "error": "..." }, bukan { kode, pesan, tindakan }.
    const body = (await res.json().catch(() => null)) as { error?: string } | null;
    throw new ApiError({
      kode: `HTTP_${res.status}`,
      pesan: body?.error ?? `Permintaan gagal (${res.status}).`,
      tindakan: saranUntukStatus(res.status),
    });
  }

  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

/* ------------------------------------------------------------------ */
/* Penerjemah nilai                                                    */
/* ------------------------------------------------------------------ */

/**
 * threat_level backend berbahasa Indonesia dan tidak punya nilai "tidak
 * diketahui". "Aman" dipetakan ke prioritas "rendah" karena UI butuh empat
 * tingkat dan "Aman" berarti tidak ada indikasi, bukan data hilang.
 */
const PRIORITAS_DARI_BACKEND: Record<string, Prioritas> = {
  aman: 'rendah',
  sedang: 'sedang',
  tinggi: 'tinggi',
  ekstrem: 'ekstrem',
};

const PRIORITAS_KE_BACKEND: Record<Prioritas, string | undefined> = {
  rendah: 'Aman',
  sedang: 'Sedang',
  tinggi: 'Tinggi',
  ekstrem: 'Ekstrem',
  'tidak-diketahui': undefined,
};

/**
 * review_status backend hanya punya dua nilai. Empat status frontend tetap
 * disimpan di types/detection.ts untuk saat backend punya enum sungguhan,
 * tetapi di sini hanya dua yang bisa bolak-balik tanpa kehilangan informasi.
 */
const STATUS_DARI_BACKEND: Record<string, StatusTinjauan> = {
  unreviewed: 'belum-ditinjau',
  reviewed: 'ditinjau',
};

const STATUS_KE_BACKEND: Record<StatusTinjauan, string> = {
  'belum-ditinjau': 'Unreviewed',
  'perlu-ditinjau': 'Unreviewed',
  ditinjau: 'Reviewed',
  selesai: 'Reviewed',
};

/**
 * Kategori indikasi tidak disimpan di database, jadi diturunkan dari kata
 * kunci yang justru berasal dari kamus backend sendiri (main.go:88-89).
 * Hanya kategori yang benar-benar didukung kamus yang bisa muncul:
 * "medis" dan "penganiayaan" tidak punya kata kunci, jadi tidak akan pernah
 * dihasilkan. Urutan penting: perampokan diperiksa sebelum ancaman-keamanan.
 */
const PEMETAAN_KATEGORI: ReadonlyArray<readonly [string, KategoriIndikasi]> = [
  ['perampokan', 'perampokan'],
  ['pembegalan', 'perampokan'],
  ['pembunuhan', 'ancaman-keamanan'],
  ['penculikan', 'ancaman-keamanan'],
  ['teror', 'ancaman-keamanan'],
  ['bom', 'ancaman-keamanan'],
  ['senjata', 'ancaman-keamanan'],
  ['tawuran', 'ancaman-keamanan'],
  ['pencurian', 'ancaman-keamanan'],
  ['maling', 'ancaman-keamanan'],
  ['kebakaran', 'bencana-alam'],
];

function kePrioritas(nilai: string): Prioritas {
  return PRIORITAS_DARI_BACKEND[nilai.trim().toLowerCase()] ?? 'tidak-diketahui';
}

function keStatusTinjauan(nilai: string): StatusTinjauan {
  return STATUS_DARI_BACKEND[nilai.trim().toLowerCase()] ?? 'belum-ditinjau';
}

function keKataKunci(nilai: string): string[] {
  if (!nilai || nilai.trim() === '-' || nilai.trim() === '') return [];
  return nilai
    .split(',')
    .map((k) => k.trim())
    .filter(Boolean);
}

function keKategori(kataKunci: string[]): KategoriIndikasi {
  for (const [kata, kategori] of PEMETAAN_KATEGORI) {
    if (kataKunci.some((k) => k.toLowerCase() === kata)) return kategori;
  }
  return 'tidak-terkategori';
}

/**
 * `created_at` dikirim Go sebagai UTC (mis. "2026-10-24T03:42:00Z"), sedangkan
 * lib/format.ts membaca jam langsung dari offset di string. Tanpa konversi,
 * kejadian pukul 10:42 WIB akan tampil "03:42 WIB" tanpa error apa pun.
 */
const GESER_WIB_MS = 7 * 60 * 60 * 1000;

function keWaktuWib(nilai: string): string {
  if (!nilai) return nilai;
  // Sudah ber-offset WIB: jangan digeser dua kali.
  if (nilai.endsWith('+07:00')) return nilai;

  const waktu = new Date(nilai);
  if (Number.isNaN(waktu.getTime())) return nilai;

  return new Date(waktu.getTime() + GESER_WIB_MS).toISOString().replace('Z', '+07:00');
}

/** "uploads/1730000000_rekaman.wav" -> "rekaman.wav" */
function keNamaFile(audioPath: string): string {
  const dasar = audioPath.split(/[\\/]/).pop() ?? audioPath;
  return dasar.replace(/^\d+_/, '');
}

/**
 * latitude/longitude bernilai 0 kalau tidak dikirim. Menampilkannya apa adanya
 * akan menaruh titik di Teluk Guinea, jadi 0/0 dianggap "tidak ada koordinat".
 */
function keKoordinat(lat: number, lng: number): KoordinatSimulasi | null {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (lat === 0 && lng === 0) return null;
  return { lat, lng, labelSimulasi: 'Koordinat simulasi — bukan lokasi nyata' };
}

function keDeteksi(row: InsidenBackend): DeteksiResult {
  const kataKunci = keKataKunci(row.keywords_detected);

  return {
    id: String(row.id),
    namaFile: keNamaFile(row.audio_path),
    // Backend tidak menyimpan ukuran maupun durasi berkas.
    ukuranByte: 0,
    waktu: keWaktuWib(row.created_at),
    transkrip: row.transcript_text,
    kataKunciTercocok: kataKunci,
    kategori: keKategori(kataKunci),
    prioritas: kePrioritas(row.threat_level),
    statusTinjauan: keStatusTinjauan(row.review_status),
    // Baris ada di database berarti pemrosesan tuntas; kegagalan STT tidak
    // pernah menghasilkan baris (main.go menyimpan ke DB setelah STT sukses).
    statusPemrosesan: 'selesai',
    koordinat: keKoordinat(row.latitude, row.longitude),
  };
}

/* ------------------------------------------------------------------ */
/* Penyaringan di klien                                                */
/* ------------------------------------------------------------------ */

/**
 * Backend hanya mendukung filter threat_level dan review_status.
 * Pencarian teks, kategori, dan rentang tanggal disaring di sini.
 */
function saringLokal(rows: DeteksiResult[], f: FilterRiwayat): DeteksiResult[] {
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

/* ------------------------------------------------------------------ */
/* Fungsi yang dipakai lib/api.ts                                       */
/* ------------------------------------------------------------------ */

export async function ambilRiwayatBackend(filter: FilterRiwayat): Promise<DeteksiResult[]> {
  const qs = new URLSearchParams();

  const level = filter.prioritas ? PRIORITAS_KE_BACKEND[filter.prioritas] : undefined;
  if (level) qs.set('threat_level', level);
  if (filter.statusTinjauan) qs.set('review_status', STATUS_KE_BACKEND[filter.statusTinjauan]);

  const query = qs.toString();
  const body = await panggil<ResponsDaftar>(`/incidents${query ? `?${query}` : ''}`);

  // null -> [] : lihat komentar pada ResponsDaftar.
  return saringLokal((body.data ?? []).map(keDeteksi), filter);
}

/** Tidak ada endpoint detail; ambil daftar lalu cari id-nya. */
export async function ambilDeteksiBackend(id: string): Promise<DeteksiResult> {
  const body = await panggil<ResponsDaftar>('/incidents');
  const row = (body.data ?? []).find((r) => String(r.id) === id);

  if (!row) {
    throw new ApiError({
      kode: 'NOT_FOUND',
      pesan: `Sampel ${id} tidak ditemukan.`,
      tindakan: 'Muat ulang riwayat; kemungkinan data sudah berubah.',
    });
  }
  return keDeteksi(row);
}

/**
 * Backend selalu membalas 200 walau id tidak ada (tidak memeriksa rows
 * affected). Karena itu setelah PATCH kita baca ulang barisnya: kalau id
 * memang tidak ada, ambilDeteksiBackend yang akan melempar NOT_FOUND.
 */
export async function ubahStatusBackend(id: string, status: StatusTinjauan): Promise<DeteksiResult> {
  await panggil<{ message: string }>(`/incidents/${encodeURIComponent(id)}/status`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ review_status: STATUS_KE_BACKEND[status] }),
  });

  return ambilDeteksiBackend(id);
}

export async function eksporBackend(): Promise<void> {
  const res = await fetch(`${BASE}/incidents/export`, {
    method: 'GET',
    credentials: 'include',
    headers: { Accept: 'text/csv' },
  });

  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { error?: string } | null;
    throw new ApiError({
      kode: `HTTP_${res.status}`,
      pesan: body?.error ?? 'Ekspor gagal.',
      tindakan: saranUntukStatus(res.status),
    });
  }

  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `riwayat-deteksi-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

/**
 * Titik awal form unggah: koordinat contoh yang sama dengan tester.html milik
 * backend sendiri. Dipakai sebagai nilai bawaan supaya operator tidak wajib
 * mengisi apa pun, tetapi tetap bisa diganti lewat isian manual atau klik peta.
 *
 * Backend tidak punya endpoint geolokasi, jadi koordinat selalu berasal dari
 * apa yang dikirim pemanggil — tidak pernah dari posisi perangkat.
 */
export const KOORDINAT_DEMO = { latitude: -6.917464, longitude: 107.619123 } as const;

/** Koordinat yang dikirim bersama berkas audio. Boleh kosong. */
export type KoordinatUnggah = { latitude: number; longitude: number };

export async function unggahBackend(
  file: File,
  koordinat?: KoordinatUnggah | null
): Promise<DeteksiResult> {
  const lat = koordinat?.latitude ?? KOORDINAT_DEMO.latitude;
  const lng = koordinat?.longitude ?? KOORDINAT_DEMO.longitude;

  const form = new FormData();
  // Nama field WAJIB "audio" (backend: c.FormFile("audio")).
  form.append('audio', file);
  form.append('latitude', String(lat));
  form.append('longitude', String(lng));

  const hasil = await panggil<ResponsUnggah>('/audio/upload', { method: 'POST', body: form });
  const kataKunci = keKataKunci(hasil.data.keywords);

  // Respons unggah tidak memuat audio_path, created_at, atau review_status,
  // jadi bagian itu disusun dari data yang kita punya. Dashboard akan
  // me-refetch riwayat setelah ini, sehingga tampilan akhirnya tetap dari DB.
  return {
    id: String(hasil.data.id),
    namaFile: file.name,
    ukuranByte: file.size,
    waktu: keWaktuWib(new Date().toISOString()),
    transkrip: hasil.data.transcript,
    kataKunciTercocok: kataKunci,
    kategori: keKategori(kataKunci),
    prioritas: kePrioritas(hasil.data.threat_level),
    statusTinjauan: 'belum-ditinjau',
    statusPemrosesan: 'selesai',
    koordinat: keKoordinat(lat, lng),
  };
}

/**
 * Tidak ada endpoint ringkasan. Angka dihitung dari daftar insiden, jadi
 * dashboard memanggil /api/incidents dua kali (ringkasan + tabel). Dapat
 * diterima pada skala demo; kalau nanti jadi masalah, pindahkan perhitungan
 * ke DashboardPage agar memakai satu query yang sama.
 */
export async function ringkasanBackend(): Promise<RingkasanDashboard> {
  const body = await panggil<ResponsDaftar>('/incidents');
  const rows = (body.data ?? []).map(keDeteksi);

  return {
    totalSampel: rows.length,
    indikasiTerdeteksi: rows.filter((r) => r.prioritas !== 'rendah' && r.prioritas !== 'tidak-diketahui').length,
    menungguTinjauan: rows.filter((r) => r.statusTinjauan === 'belum-ditinjau').length,
    statusSistem: 'siap',
  };
}

/** FR-13 tidak punya endpoint maupun dataset berlabel di backend. */
export function metrikBackend(): Promise<MetrikEvaluasi> {
  return Promise.resolve({
    precision: null,
    recall: null,
    falsePositive: 0,
    falseNegative: 0,
    jumlahSampelBerlabel: 0,
    catatan: 'Backend belum menyediakan endpoint metrik evaluasi (FR-13).',
  });
}

/* ------------------------------------------------------------------ */
/* Sesi demo                                                           */
/* ------------------------------------------------------------------ */

/**
 * FR-01 TIDAK terpenuhi: backend tidak punya /me, /auth/login, /auth/logout.
 * Sesi di bawah ini murni penanda peran di sessionStorage — bukan kredensial,
 * dan password tidak pernah diperiksa. UI wajib menyatakannya terang-terangan.
 */
const KUNCI_PERAN = 'demo-peran';

const SESI_DEMO: Record<Peran, SesiPengguna> = {
  operator: { id: 'u-1', username: 'operator', peran: 'operator' },
  administrator: { id: 'u-2', username: 'admin', peran: 'administrator' },
};

export function ambilSesiDemo(): Promise<SesiPengguna | null> {
  const peran = sessionStorage.getItem(KUNCI_PERAN);
  if (peran === 'administrator' || peran === 'operator') return Promise.resolve(SESI_DEMO[peran]);
  return Promise.resolve(null);
}

export function masukDemo(username: string): Promise<SesiPengguna> {
  const peran: Peran = username.trim().toLowerCase() === 'admin' ? 'administrator' : 'operator';
  sessionStorage.setItem(KUNCI_PERAN, peran);
  return Promise.resolve(SESI_DEMO[peran]);
}

export function keluarDemo(): Promise<void> {
  sessionStorage.removeItem(KUNCI_PERAN);
  return Promise.resolve();
}
