import { Suspense, lazy, useState } from 'react';
import { Field } from '../ui/Field';
import { KOORDINAT_DEMO } from '../../lib/api';
import { keAngka } from '../../lib/koordinat';

/**
 * Pemilih lokasi kejadian untuk form unggah (FR-10).
 *
 * Dua cara pengisian, keduanya menulis ke state yang sama:
 *  1. ketik manual di kolom lintang/bujur;
 *  2. klik satu titik di peta.
 *
 * Yang dipilih adalah LOKASI KEJADIAN, bukan posisi perangkat pengunggah —
 * operator biasanya berada di pos komando, jauh dari tempat kejadian.
 */

// Leaflet hanya diunduh saat peta benar-benar dibuka.
const PetaPilihTitik = lazy(() => import('./PetaPilihTitik'));

export function PemilihKoordinat({
  latTeks,
  lngTeks,
  onUbah,
  galat,
}: {
  latTeks: string;
  lngTeks: string;
  onUbah: (lat: string, lng: string) => void;
  galat?: string;
}) {
  const [petaTerbuka, setPetaTerbuka] = useState(false);

  const lat = keAngka(latTeks) ?? KOORDINAT_DEMO.latitude;
  const lng = keAngka(lngTeks) ?? KOORDINAT_DEMO.longitude;

  function pilihDariPeta(la: number, ln: number) {
    // Enam angka di belakang koma cukup untuk skala gedung (±0,1 m).
    onUbah(la.toFixed(6), ln.toFixed(6));
  }

  return (
    <div className="mt-6 border-t border-line pt-5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2">
        <p className="font-mono text-[11px] uppercase tracking-widest text-ink-muted">
          Lokasi kejadian (simulasi)
        </p>
        <button
          type="button"
          onClick={() => onUbah(String(KOORDINAT_DEMO.latitude), String(KOORDINAT_DEMO.longitude))}
          className="text-[12px] text-ink-muted underline decoration-line underline-offset-4 hover:text-ink hover:decoration-ink"
        >
          Kembalikan ke titik contoh
        </button>
      </div>

      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <Field
          label="Lintang"
          inputMode="decimal"
          value={latTeks}
          onChange={(e) => onUbah(e.target.value, lngTeks)}
          placeholder={String(KOORDINAT_DEMO.latitude)}
        />
        <Field
          label="Bujur"
          inputMode="decimal"
          value={lngTeks}
          onChange={(e) => onUbah(latTeks, e.target.value)}
          placeholder={String(KOORDINAT_DEMO.longitude)}
        />
      </div>

      {galat ? (
        <p role="alert" className="mt-2 text-[13px] text-priority-ekstrem">
          {galat}
        </p>
      ) : null}

      <div className="mt-3 flex flex-wrap items-center gap-3">
        <button
          type="button"
          aria-expanded={petaTerbuka}
          onClick={() => setPetaTerbuka((v) => !v)}
          className="border border-line-strong bg-surface px-4 py-2 text-[13px] font-medium hover:bg-surface-sunken"
        >
          {petaTerbuka ? 'Tutup peta' : 'Pilih titik di peta'}
        </button>
        <p className="text-[12px] text-ink-muted">
          {petaTerbuka
            ? 'Klik satu titik pada peta untuk mengisi kedua kolom di atas.'
            : 'Atau isi manual, lalu unggah berkas.'}
        </p>
      </div>

      {petaTerbuka ? (
        <div className="mt-3 h-[260px] w-full overflow-hidden border border-line-strong">
          <Suspense
            fallback={<p className="grid h-full place-items-center text-[13px] text-ink-muted">Memuat peta…</p>}
          >
            <PetaPilihTitik lat={lat} lng={lng} onPick={pilihDariPeta} />
          </Suspense>
        </div>
      ) : null}

      <p className="mt-3 font-mono text-[10px] leading-relaxed text-ink-faint">
        Koordinat adalah data simulasi, bukan lokasi operasional sebenarnya. Yang diisi adalah lokasi
        kejadian, bukan posisi perangkat pengunggah.
      </p>
    </div>
  );
}
