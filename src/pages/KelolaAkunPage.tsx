import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { Badge } from '../components/ui/Badge';
import { Field } from '../components/ui/Field';
import { Panel } from '../components/ui/Panel';
import { useSesi } from '../hooks/useSesi';
import { ApiError, ambilAkunSemua, hapusAkun, tambahAkun, ubahAkun } from '../lib/api';
import type { PerubahanAkun } from '../lib/api';
import { peranLabel } from '../lib/displayConfig';
import { jamWib, tanggalWib } from '../lib/format';
import { useNotifikasi } from '../lib/notifikasi';
import type { AkunPengguna, Peran, StatusAkun } from '../types/detection';

/**
 * FR-11 — kelola akun dan hak akses. Hanya administrator yang sampai ke halaman
 * ini; penjagaannya ada di routes, bukan di sini.
 *
 * Semua aksi nyata ke backend (mode integrasi): GET/POST /api/users,
 * PATCH /api/users/:id, DELETE /api/users/:id — semuanya khusus admin dan
 * tercatat di audit log backend. Di mode fixture, daftar disimpan di memori
 * halaman (lihat ambilAkunSemua & kawan-kawannya di lib/api.ts).
 */

// Password minimal 6 karakter adalah kebijakan backend (createUserHandler).
const skemaTambah = z.object({
  username: z.string().trim().min(1, 'Masukkan username.'),
  password: z.string().min(6, 'Password minimal 6 karakter.'),
  peran: z.enum(['operator', 'administrator']),
  status: z.enum(['aktif', 'nonaktif']),
});

type BarisEdit = { peran: Peran; status: StatusAkun; password: string };

function pesanGalat(err: unknown): string {
  if (err instanceof ApiError) return `${err.message}${err.tindakan ? ` — ${err.tindakan}` : ''}`;
  return 'Terjadi kesalahan yang tidak dikenali. Coba lagi.';
}

export default function KelolaAkunPage() {
  const qc = useQueryClient();
  const { tampilkan } = useNotifikasi();
  const sesi = useSesi();
  const daftar = useQuery({ queryKey: ['akun'], queryFn: ambilAkunSemua });

  const [form, setForm] = useState({ username: '', password: '', peran: 'operator' as Peran, status: 'aktif' as StatusAkun });
  const [galatForm, setGalatForm] = useState<string | null>(null);
  const [galatUmum, setGalatUmum] = useState<string | null>(null);
  const [edit, setEdit] = useState<Record<string, BarisEdit>>({});

  // State edit per baris BARU dibuat saat pengguna mengubah kontrolnya;
  // selama belum disentuh, nilai baris diturunkan langsung dari data server
  // (fallback `?? { ...akun }` saat render), jadi tidak perlu sinkronisasi
  // state lewat effect.
  function segarkan() {
    void qc.invalidateQueries({ queryKey: ['akun'] });
    void qc.invalidateQueries({ queryKey: ['sesi'] });
  }

  const tambah = useMutation({
    mutationFn: tambahAkun,
    onSuccess: (akun) => {
      tampilkan({ jenis: 'sukses', label: 'Akun dibuat', judul: akun.username, isi: peranLabel[akun.peran] });
      setForm((f) => ({ ...f, username: '', password: '' }));
      segarkan();
    },
    onError: (err) => setGalatForm(pesanGalat(err)),
  });

  const ubah = useMutation({
    mutationFn: ({ id, perubahan }: { id: string; perubahan: PerubahanAkun }) => ubahAkun(id, perubahan),
    onSuccess: (_data, { id }) => {
      tampilkan({ jenis: 'sukses', label: 'Akun diperbarui', judul: 'Perubahan tersimpan' });
      setEdit((prev) => (prev[id] ? { ...prev, [id]: { ...prev[id], password: '' } } : prev));
      segarkan();
    },
    onError: (err) => {
      setGalatUmum(pesanGalat(err));
      tampilkan({ jenis: 'galat', label: 'Gagal menyimpan', judul: 'Perubahan akun ditolak', isi: pesanGalat(err) });
    },
  });

  const hapus = useMutation({
    mutationFn: hapusAkun,
    onSuccess: (_data, id) => {
      tampilkan({ jenis: 'sukses', label: 'Akun dihapus', judul: 'Pengguna telah dihapus' });
      setEdit((prev) => {
        const next = { ...prev };
        delete next[id];
        return next;
      });
      segarkan();
    },
    onError: (err) => {
      setGalatUmum(pesanGalat(err));
      tampilkan({ jenis: 'galat', label: 'Gagal menghapus', judul: 'Akun tidak terhapus', isi: pesanGalat(err) });
    },
  });

  async function kirimTambah(e: React.FormEvent) {
    e.preventDefault();
    const hasil = skemaTambah.safeParse(form);
    if (!hasil.success) {
      setGalatForm(hasil.error.issues[0]?.message ?? 'Periksa isian form.');
      return;
    }
    setGalatForm(null);
    await tambah.mutateAsync(hasil.data).catch(() => undefined);
  }

  async function simpanBaris(akun: AkunPengguna) {
    const baris = edit[akun.id];
    if (!baris) return;
    if (baris.password && baris.password.length < 6) {
      setGalatUmum('Password baru minimal 6 karakter — kosongkan kolomnya bila tidak ingin mengganti password.');
      return;
    }
    setGalatUmum(null);
    await ubah
      .mutateAsync({
        id: akun.id,
        perubahan: { peran: baris.peran, status: baris.status, password: baris.password || undefined },
      })
      .catch(() => undefined);
  }

  async function hapusBaris(akun: AkunPengguna) {
    if (!window.confirm(`Hapus akun "${akun.username}"? Akun ini tidak bisa login lagi.`)) return;
    setGalatUmum(null);
    await hapus.mutateAsync(akun.id).catch(() => undefined);
  }

  return (
    <>
      <Panel nomor="05" judul="Tambah Akun" keterangan="Buat akun operator atau administrator baru. Khusus administrator.">
        <form onSubmit={(e) => void kirimTambah(e)} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5" noValidate>
          <Field
            label="Username"
            placeholder="mis. operator2"
            autoComplete="off"
            value={form.username}
            onChange={(e) => setForm((f) => ({ ...f, username: e.target.value }))}
          />
          <Field
            label="Password"
            type="password"
            placeholder="Minimal 6 karakter"
            autoComplete="new-password"
            value={form.password}
            onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))}
          />
          <SelectField
            label="Peran"
            value={form.peran}
            onChange={(v) => setForm((f) => ({ ...f, peran: v as Peran }))}
            options={[
              ['operator', peranLabel.operator],
              ['administrator', peranLabel.administrator],
            ]}
          />
          <SelectField
            label="Status"
            value={form.status}
            onChange={(v) => setForm((f) => ({ ...f, status: v as StatusAkun }))}
            options={[
              ['aktif', 'Aktif'],
              ['nonaktif', 'Nonaktif'],
            ]}
          />
          <button
            type="submit"
            disabled={tambah.isPending}
            className="self-end bg-ink px-4 py-3 text-[14px] font-medium text-paper hover:bg-ink-soft disabled:opacity-50"
          >
            {tambah.isPending ? 'Menyimpan…' : 'Tambah Akun'}
          </button>
        </form>
        {galatForm ? (
          <p role="alert" className="mt-4 border border-priority-ekstrem px-4 py-3 text-[13px] text-priority-ekstrem">
            {galatForm}
          </p>
        ) : null}
      </Panel>

      <Panel
        nomor="06"
        judul="Kelola Akun"
        keterangan="Ubah peran, status, atau reset password tiap akun. Kosongkan kolom password bila tidak diganti."
      >
        {galatUmum ? (
          <p role="alert" className="mb-4 border border-priority-ekstrem px-4 py-3 text-[13px] text-priority-ekstrem">
            {galatUmum}
          </p>
        ) : null}

        {daftar.isPending ? (
          <p className="py-10 text-center text-sm text-ink-muted">Memuat daftar akun…</p>
        ) : daftar.isError ? (
          <p role="alert" className="border border-priority-ekstrem px-4 py-3 text-[13px] text-priority-ekstrem">
            Gagal memuat daftar akun{daftar.error instanceof ApiError && daftar.error.tindakan ? ` — ${daftar.error.tindakan}` : '.'}
          </p>
        ) : daftar.data.length === 0 ? (
          <p className="py-10 text-center text-sm text-ink-muted">Belum ada akun.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] border-collapse text-left">
              <thead>
                <tr className="border-b border-line-strong">
                  {['Username', 'Peran', 'Status', 'Password baru', 'Dibuat', 'Aksi'].map((k) => (
                    <th key={k} className="eyebrow py-3 pr-4 font-normal">
                      {k}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {daftar.data.map((akun) => {
                  const baris = edit[akun.id] ?? { peran: akun.peran, status: akun.status, password: '' };
                  const akunSendiri = sesi.data?.id === akun.id;
                  const sibuk = ubah.isPending || hapus.isPending;
                  return (
                    <tr key={akun.id} className="border-b border-line align-top">
                      <td className="py-4 pr-4 font-mono text-[13px]">
                        {akun.username}
                        {akunSendiri ? <span className="mt-1 block font-sans text-[11px] text-ink-muted">(akun Anda)</span> : null}
                      </td>
                      <td className="py-3 pr-4">
                        <select
                          aria-label={`Peran ${akun.username}`}
                          disabled={akunSendiri}
                          value={baris.peran}
                          onChange={(e) =>
                            setEdit((prev) => ({ ...prev, [akun.id]: { ...baris, peran: e.target.value as Peran } }))
                          }
                          className="border border-line-strong bg-paper px-3 py-2 text-[13px] focus:outline-none disabled:opacity-50"
                        >
                          <option value="operator">{peranLabel.operator}</option>
                          <option value="administrator">{peranLabel.administrator}</option>
                        </select>
                      </td>
                      <td className="py-3 pr-4">
                        <select
                          aria-label={`Status ${akun.username}`}
                          disabled={akunSendiri}
                          value={baris.status}
                          onChange={(e) =>
                            setEdit((prev) => ({ ...prev, [akun.id]: { ...baris, status: e.target.value as StatusAkun } }))
                          }
                          className="border border-line-strong bg-paper px-3 py-2 text-[13px] focus:outline-none disabled:opacity-50"
                        >
                          <option value="aktif">Aktif</option>
                          <option value="nonaktif">Nonaktif</option>
                        </select>
                        <Badge kelas={akun.status === 'nonaktif' ? 'mt-2 border-priority-ekstrem text-priority-ekstrem' : 'mt-2'}>
                          {akun.status}
                        </Badge>
                      </td>
                      <td className="py-3 pr-4">
                        <input
                          type="password"
                          aria-label={`Password baru ${akun.username}`}
                          placeholder="Tidak diubah"
                          autoComplete="new-password"
                          value={baris.password}
                          onChange={(e) =>
                            setEdit((prev) => ({ ...prev, [akun.id]: { ...baris, password: e.target.value } }))
                          }
                          className="w-40 border border-line-strong bg-paper px-3 py-2 text-[13px] placeholder:text-ink-faint focus:outline-none"
                        />
                      </td>
                      <td className="py-4 pr-4 whitespace-nowrap text-[13px] text-ink-muted">
                        {akun.dibuatPada ? `${tanggalWib(akun.dibuatPada)} · ${jamWib(akun.dibuatPada)}` : '—'}
                      </td>
                      <td className="py-3">
                        <div className="flex gap-2">
                          <button
                            type="button"
                            disabled={sibuk}
                            onClick={() => void simpanBaris(akun)}
                            className="border border-line-strong bg-surface px-3 py-2 text-[13px] hover:bg-surface-sunken disabled:opacity-50"
                          >
                            Simpan
                          </button>
                          <button
                            type="button"
                            disabled={sibuk || akunSendiri}
                            title={akunSendiri ? 'Akun yang sedang dipakai tidak bisa dihapus' : undefined}
                            onClick={() => void hapusBaris(akun)}
                            className="border border-priority-ekstrem px-3 py-2 text-[13px] text-priority-ekstrem hover:bg-surface-sunken disabled:opacity-50"
                          >
                            Hapus
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        <p className="mt-6 text-[13px] text-ink-muted">
          Backend menolak admin menghapus, menurunkan peran, atau menonaktifkan akunnya sendiri. Menonaktifkan
          akun mencabut semua sesi aktifnya. Setiap aksi di halaman ini tercatat di audit log backend (NFR-04).
        </p>
      </Panel>
    </>
  );
}

function SelectField({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: [string, string][];
}) {
  return (
    <label className="block">
      <span className="block font-mono text-[13px] font-bold">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="mt-2 w-full border border-line-strong bg-paper px-4 py-3 text-[15px] focus:outline-none"
      >
        {options.map(([k, teks]) => (
          <option key={k} value={k}>
            {teks}
          </option>
        ))}
      </select>
    </label>
  );
}
