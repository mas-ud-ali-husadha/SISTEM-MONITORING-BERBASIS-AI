import { useCallback, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { Notifikasi } from './Notifikasi';
import { KonteksNotifikasi } from '../../lib/notifikasi';
import type { NotifikasiInput } from '../../lib/notifikasi';

/**
 * Penyedia notifikasi global (NFR-09: jangan biarkan pengguna menebak keadaan).
 *
 * Dipasang di App, di atas router, supaya notifikasi tidak ikut mati ketika
 * pengguna berpindah halaman. Ini penting untuk unggahan audio yang butuh
 * 40–70 detik: pengguna biasanya pindah ke Riwayat atau Peta sambil menunggu,
 * dan hasilnya harus tetap diberitahukan di halaman mana pun ia berada.
 *
 * Maksimal tiga kartu ditampilkan; kartu tertua dibuang lebih dulu.
 */

type Item = NotifikasiInput & { id: string };

let urut = 0;

export function NotifikasiProvider({ children }: { children: ReactNode }) {
  const [daftar, setDaftar] = useState<Item[]>([]);

  const tutup = useCallback((id: string) => {
    setDaftar((d) => d.filter((n) => n.id !== id));
  }, []);

  const tampilkan = useCallback((n: NotifikasiInput) => {
    urut += 1;
    const id = `notif-${urut}`;
    setDaftar((d) => [...d.slice(-2), { ...n, id }]);
  }, []);

  const nilai = useMemo(() => ({ tampilkan }), [tampilkan]);

  return (
    <KonteksNotifikasi.Provider value={nilai}>
      {children}

      <div className="pointer-events-none fixed inset-x-4 bottom-4 z-50 flex flex-col gap-3 sm:inset-x-auto sm:right-6 sm:bottom-6 sm:w-[370px]">
        {daftar.map((n) => (
          <div key={n.id} className="pointer-events-auto">
            <Notifikasi
              label={n.label}
              judul={n.judul}
              jenis={n.jenis}
              tautan={n.tautan}
              onTutup={() => tutup(n.id)}
            >
              {n.isi}
            </Notifikasi>
          </div>
        ))}
      </div>
    </KonteksNotifikasi.Provider>
  );
}
