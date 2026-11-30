import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { cx } from '../../lib/cx';

/**
 * Kartu notifikasi. Satu kartu = satu pesan; penempatan dan penumpukan diatur
 * oleh NotifikasiProvider, jadi komponen ini tidak memakai posisi fixed.
 *
 * Menutup sendiri setelah `durasi` milidetik, dan bisa ditutup manual.
 * role="status" + aria-live="polite" supaya pembaca layar mengumumkannya
 * tanpa memotong apa pun yang sedang dibaca.
 */
export function Notifikasi({
  label = 'Pemberitahuan',
  judul,
  jenis = 'sukses',
  children,
  tautan,
  onTutup,
  durasi = 12000,
}: {
  label?: string;
  judul: string;
  jenis?: 'sukses' | 'galat';
  children?: ReactNode;
  tautan?: { ke: string; label: string };
  onTutup: () => void;
  durasi?: number;
}) {
  // Callback disimpan di ref supaya timer tidak direset setiap induk render.
  const tutupRef = useRef(onTutup);

  useEffect(() => {
    tutupRef.current = onTutup;
  }, [onTutup]);

  useEffect(() => {
    const t = setTimeout(() => tutupRef.current(), durasi);
    return () => clearTimeout(t);
  }, [durasi, judul]);

  const galat = jenis === 'galat';

  return (
    <div
      role="status"
      aria-live="polite"
      className={cx(
        'border border-line-strong bg-surface p-4',
        galat ? 'border-l-2 border-l-priority-ekstrem' : 'border-l-2 border-l-ink'
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <p
          className={cx(
            'font-mono text-[10px] uppercase tracking-widest',
            galat ? 'text-priority-ekstrem' : 'text-ink-muted'
          )}
        >
          {label}
        </p>
        <button
          type="button"
          onClick={onTutup}
          aria-label="Tutup notifikasi"
          className="-mr-1 -mt-1 grid size-6 shrink-0 place-items-center text-ink-muted hover:text-ink"
        >
          <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden>
            <path d="M2 2l8 8M10 2l-8 8" stroke="currentColor" strokeWidth="1.4" />
          </svg>
        </button>
      </div>

      <p className="mt-1 break-all font-mono text-[13px] font-medium">{judul}</p>
      {children ? <div className="mt-2 text-[13px] text-ink-muted">{children}</div> : null}

      {tautan ? (
        <Link
          to={tautan.ke}
          className="mt-3 inline-block text-[13px] underline decoration-line underline-offset-4 hover:decoration-ink"
        >
          {tautan.label}
        </Link>
      ) : null}
    </div>
  );
}
