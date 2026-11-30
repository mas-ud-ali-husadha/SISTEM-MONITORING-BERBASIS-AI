import { createContext, useContext } from 'react';
import type { ReactNode } from 'react';

/**
 * Kontrak notifikasi global. Dipisah dari komponennya supaya berkas
 * NotifikasiProvider hanya mengekspor komponen (aturan react-refresh) dan
 * supaya halaman cukup mengimpor hook, bukan detail penyimpanannya.
 */

export type JenisNotifikasi = 'sukses' | 'galat';

export type NotifikasiInput = {
  jenis: JenisNotifikasi;
  /** Baris kecil di atas judul, mis. "Unggahan selesai". */
  label?: string;
  /** Baris utama, biasanya nama berkas. */
  judul: string;
  /** Isi tambahan: badge prioritas, kata kunci, atau pesan galat. */
  isi?: ReactNode;
  tautan?: { ke: string; label: string };
};

export const KonteksNotifikasi = createContext<{ tampilkan: (n: NotifikasiInput) => void } | null>(null);

export function useNotifikasi() {
  const ctx = useContext(KonteksNotifikasi);
  if (!ctx) throw new Error('useNotifikasi dipakai di luar NotifikasiProvider.');
  return ctx;
}
