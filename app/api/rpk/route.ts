import { handler, HttpError } from "@/lib/auth";
import { q } from "@/lib/db";
import { aksesRpk, daftarKelompok, daftarKolomRpk, kelompokAkses, muatLembar, periodeRpk, perubahanIsian, pilihKelompok, SQL_CABANG } from "@/lib/rpk-db";
import { bacaIsian, gabungTata, hariIniJakarta, type Sel } from "@/lib/rpk";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAKS_SEL = 5000;

/** Cabang yang dibuka: BCH selalu cabangnya sendiri, peran lain memilih. */
function cabangDiminta(a: Awaited<ReturnType<typeof aksesRpk>>, minta: string | null): string {
  const c = a.bolehIsi ? a.cabang : a.pilihan.find((x) => x === minta) ?? null;
  if (!c) throw new HttpError(400, a.bolehIsi ? "Cabang akun Anda belum diatur. Hubungi admin." : "Pilih cabang.");
  return c;
}

/** Seluruh lembar, atau dengan `sejak` hanya rencana yang berubah. */
export const GET = handler(async (req) => {
  const p = new URL(req.url).searchParams;
  const a = await aksesRpk();
  const cabang = cabangDiminta(a, p.get("cabang"));
  const sejak = p.get("sejak");
  if (sejak) {
    if (Number.isNaN(Date.parse(sejak))) throw new HttpError(400, "Waktu tidak sah.");
    const [{ kini }] = await q<any>(`SELECT now() AS kini`);
    return Response.json({ periode: periodeRpk(), waktu: new Date(kini).toISOString(), isian: await perubahanIsian(cabang, periodeRpk(), sejak) });
  }
  return Response.json(await muatLembar(cabang, pilihKelompok(kelompokAkses(a, await daftarKelompok()), p.get("rpk"))));
});

/**
 * Menyimpan sel yang berubah. Yang dikirim hanya selnya, bukan seluruh baris,
 * supaya dua BCH yang mengisi kolom berbeda pada kontrak yang sama tidak
 * saling menimpa. Barisnya dikunci menurut urutan nomor kontrak (ORDER BY)
 * supaya dua simpanan besar di cabang yang sama saling menunggu, bukan
 * saling mengunci sampai salah satunya digagalkan database.
 */
export const POST = handler(async (req) => {
  const a = await aksesRpk();
  if (!a.bolehIsi) throw new HttpError(403, "Hanya BCH cabang yang bisa mengisi rencana.");
  const cabang = cabangDiminta(a, null);
  const b = await req.json().catch(() => ({}));
  const periode = periodeRpk();
  if (b.periode !== periode) throw new HttpError(409, "Bulan sudah berganti. Muat ulang halaman ini.");
  if (!Array.isArray(b.sel) || !b.sel.length) return Response.json({ ok: true, ditolak: [] });
  if (b.sel.length > MAKS_SEL) throw new HttpError(400, `Maksimal ${MAKS_SEL.toLocaleString("id-ID")} sel sekali simpan.`);

  const [master, semuaRpk] = await Promise.all([daftarKolomRpk(), daftarKelompok()]);
  const kolom = new Map(gabungTata(master, kelompokAkses(a, semuaRpk), 0).kolom.filter((k) => k.asal === "isian" && k.tampil).map((k) => [k.kode, k]));
  const hariIni = hariIniJakarta();
  const ditolak: { a: string; k: string; pesan: string }[] = [];
  const kontrak = new Map<string, Record<string, Sel>>();
  for (const s of b.sel) {
    const no = String(s?.a ?? ""), kode = String(s?.k ?? ""), k = kolom.get(kode);
    const h = k ? bacaIsian(k, s.v, hariIni) : { ok: false as const, pesan: "Kolom ini sudah tidak bisa diisi. Muat ulang halaman." };
    if (!h.ok) { ditolak.push({ a: no, k: kode, pesan: h.pesan }); continue; }
    kontrak.set(no, { ...kontrak.get(no), [kode]: h.nilai });
  }
  if (kontrak.size) {
    const masuk = await q<{ agreement_no: string }>(
      `INSERT INTO rpk_isian (periode, agreement_no, cabang, nilai, diubah_oleh)
       SELECT $2::date, x.a, $1, x.n, $3 FROM jsonb_to_recordset($4::jsonb) AS x(a text, n jsonb)
        WHERE EXISTS (SELECT 1 FROM data_mentah d WHERE d.agreement_no = x.a AND ${SQL_CABANG(1)})
        ORDER BY x.a
       ON CONFLICT (periode, agreement_no) DO UPDATE
         SET nilai = jsonb_strip_nulls(rpk_isian.nilai || EXCLUDED.nilai), cabang = EXCLUDED.cabang,
             diubah_oleh = EXCLUDED.diubah_oleh, diubah_pada = now()
       RETURNING agreement_no`,
      [cabang, periode, a.nik, JSON.stringify([...kontrak].map(([no, n]) => ({ a: no, n })))]);
    const ok = new Set(masuk.map((r) => r.agreement_no));
    for (const [no, n] of kontrak) if (!ok.has(no)) for (const k of Object.keys(n)) ditolak.push({ a: no, k, pesan: `Kontrak ${no} sudah tidak ada di data LOC cabang ini.` });
  }
  return Response.json({ ok: true, ditolak });
});
