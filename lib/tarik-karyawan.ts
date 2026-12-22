import { q, sql } from "./db";
import { alamatBawaan } from "./api-bawaan";

/**
 * Karyawan dari dua API: employee-assignments (orang & jabatan) dan
 * getAllListCollectionGroup (kode_cg → BranchID). Orang yang belum punya
 * akun dibuatkan baris app_user tanpa login; akun yang sudah ada tidak
 * diubah sama sekali.
 */
export type HasilKaryawan = {
  berhasil: boolean; pesan: string | null; terbaca: number; karyawan: number;
  baru: number; sudahAda: number; tinjau: number; dilewati: string[];
};

const rapi = (v: unknown) => String(v ?? "").replace(/\s+/g, " ").trim().toUpperCase();
const kunciNama = (v: unknown) => rapi(v).replace(/^CG[_ ]/, "").replace(/[^A-Z0-9]/g, "");

const KODE: Record<string, string> = {
  "FIELD COLLECTION SA": "FC SA", "FIELD COLLECTION TT": "FC TT", "FIELD COLLECTOR": "FC F",
  "FIELD ACCOUNT RECEIVABLE": "FAR", "RECOVERY": "RE",
  "END BUCKET SPECIALIST": "EBS", "MIDDLE BUCKET SPECIALIST": "MBS", "MIDDLE END BUCKET SPECIALIST": "MEBS",
  "BRANCH COLLECTION SUPERVISOR TAGIHAN TURUN": "BCS TT",
  "BRANCH COLLECTION FRONT": "BCH F", "BRANCH COLLECTION FRONTEND": "BCH FE", "BRANCH COLLECTION MIDDLE END": "BCH ME",
};

/** "FIELD COLLECTION SA R2" → "FC SA R2". Yang tidak dikenal dibiarkan apa adanya. */
export function kodeJabatan(asli: unknown): string | null {
  const s = rapi(asli);
  if (!s) return null;
  const kurung = s.match(/\(([^)]+)\)$/);
  if (kurung) return kurung[1].trim();
  const m = s.match(/^(.*?)(?: (R2|R4|MIX))?$/)!;
  const k = KODE[m[1]];
  return k ? [k, m[2]].filter(Boolean).join(" ") : s;
}

async function ambil(url: string, nama: string): Promise<any> {
  let galat: unknown;
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(url, { headers: { accept: "application/json" }, cache: "no-store", signal: AbortSignal.timeout(60_000) });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return await r.json();
    } catch (e) { galat = e; await new Promise((s) => setTimeout(s, 800 * (i + 1))); }
  }
  throw new Error(`${nama} gagal ditarik: ${galat instanceof Error ? galat.message : String(galat)}`);
}

export async function tarikKaryawan(): Promise<HasilKaryawan> {
  const kosong: HasilKaryawan = { berhasil: false, pesan: null, terbaca: 0, karyawan: 0, baru: 0, sudahAda: 0, tinjau: 0, dilewati: [] };
  try {
    const [jOrang, jCg, cabangApi, dikenal] = await Promise.all([
      alamatBawaan("karyawan").then((u) => ambil(u, "Data karyawan")),
      alamatBawaan("cg").then((u) => ambil(u, "Collection Group")),
      q<{ branch_id: string; cabang: string; area: string }>(`SELECT branch_id, upper(btrim(cabang)) AS cabang, upper(btrim(area)) AS area FROM cabang_api`),
      q<{ nama: string }>(`SELECT norm_jabatan(jabatan) AS nama FROM jabatan_level UNION SELECT norm_jabatan(alias) FROM jabatan_alias`),
    ]);
    const orang: any[] = jOrang?.data?.items ?? jOrang?.data ?? [];
    const cg: any[] = jCg?.data?.items ?? jCg?.data ?? [];
    if (!Array.isArray(orang) || !orang.length) throw new Error("API karyawan tidak mengembalikan baris.");
    if (!Array.isArray(cg) || !cg.length) throw new Error("API Collection Group tidak mengembalikan baris.");

    const cabang = new Map(cabangApi.map((c) => [String(c.branch_id), c]));
    const perNama = new Map(cabangApi.map((c) => [kunciNama(c.cabang), c]));

    // Satu CG memuat beberapa BranchID. Didahulukan cabang yang namanya sama
    // dengan CG-nya, lalu cabang yang paling banyak muncul.
    const cabangCg = new Map<string, { cabang: string; area: string }>();
    for (const g of cg) {
      const milik = (Array.isArray(g?.CollectionGroupDetail) ? g.CollectionGroupDetail : [])
        .map((d: any) => cabang.get(String(d?.Branch?.BranchID ?? d?.DataContain ?? "").trim())).filter(Boolean) as { cabang: string; area: string }[];
      const jumlah = new Map<string, number>();
      for (const c of milik) jumlah.set(c.cabang, (jumlah.get(c.cabang) ?? 0) + 1);
      const c = milik.find((x) => kunciNama(x.cabang) === kunciNama(g?.CollectionGroupAbbr))
        ?? [...milik].sort((a, b) => jumlah.get(b.cabang)! - jumlah.get(a.cabang)!)[0];
      if (c && g?.KodeCg) cabangCg.set(String(g.KodeCg).trim(), c);
    }

    const jab = new Set(dikenal.map((d) => d.nama));
    const perNik = new Map<string, any>();
    const dilewati: string[] = [];
    // Penugasan terbaru menang bila satu NIK muncul lebih dari sekali.
    for (const o of [...orang].sort((a, b) => Number(a?.employee_assignment_id ?? 0) - Number(b?.employee_assignment_id ?? 0))) {
      const nik = String(o?.employee_nik ?? "").trim(), nama = rapi(o?.employee_name);
      // NIK karyawan 8 digit; sisanya akun penampung seperti "472 UJUNGBATU RECOVERY".
      if (!/^\d{8}$/.test(nik) || nama.length < 2) { dilewati.push(`${nik || "tanpa NIK"} ${nama}`.trim()); continue; }
      const c = cabangCg.get(String(o.kode_cg ?? "").trim()) ?? perNama.get(kunciNama(o.area_tagih));
      const jabatan = kodeJabatan(o.jabatan);
      perNik.set(nik, {
        nik, nama, kode_cg: o.kode_cg ?? null, role_code: rapi(o.role_code) || null, jabatan_api: rapi(o.jabatan) || null, jabatan,
        bucket: o.bucket ?? null, product: o.product ?? null, area_tagih: o.area_tagih ?? null,
        cabang: c?.cabang ?? null, area: c?.area ?? null, tinjau: !jabatan || !jab.has(jabatan) || !c,
      });
    }
    const isi = [...perNik.values()];
    if (!isi.length) throw new Error("Tidak ada NIK yang sah di data API.");
    const json = JSON.stringify(isi);
    const bentuk = `jsonb_to_recordset($1::jsonb) AS x(nik text, nama text, kode_cg text, role_code text, jabatan_api text, jabatan text,
                      bucket text, product text, area_tagih text, cabang text, area text, tinjau boolean)`;

    const hasil: any[] = await sql.transaction([
      sql(`DELETE FROM karyawan_api WHERE nik NOT IN (SELECT nik FROM ${bentuk})`, [json]),
      sql(`INSERT INTO karyawan_api (nik, nama, kode_cg, role_code, jabatan_api, jabatan, bucket, product, area_tagih, cabang, area)
           SELECT nik, nama, kode_cg, role_code, jabatan_api, jabatan, bucket, product, area_tagih, cabang, area FROM ${bentuk}
           ON CONFLICT (nik) DO UPDATE SET nama = EXCLUDED.nama, kode_cg = EXCLUDED.kode_cg, role_code = EXCLUDED.role_code,
             jabatan_api = EXCLUDED.jabatan_api, jabatan = EXCLUDED.jabatan, bucket = EXCLUDED.bucket, product = EXCLUDED.product,
             area_tagih = EXCLUDED.area_tagih, cabang = EXCLUDED.cabang, area = EXCLUDED.area, ditarik_pada = now()`, [json]),
      sql(`UPDATE app_user SET hilang_dari_api = FALSE WHERE hilang_dari_api AND nik IN (SELECT nik FROM karyawan_api)`, []),
      sql(`INSERT INTO app_user (nik, nama, password_hash, jabatan, cabang, area, peran, aktif, must_change_password, bisa_login, sumber_akun, perlu_ditinjau)
           SELECT nik, nama, '!', jabatan, cabang, area, 'karyawan', TRUE, TRUE, FALSE, 'api', tinjau FROM ${bentuk}
           ON CONFLICT (nik) DO NOTHING RETURNING nik, perlu_ditinjau`, [json]),
    ]) as any[];
    const baru: any[] = hasil[3]?.rows ?? hasil[3] ?? [];
    return { berhasil: true, pesan: null, terbaca: orang.length, karyawan: isi.length, baru: baru.length,
      sudahAda: isi.length - baru.length, tinjau: baru.filter((b) => b.perlu_ditinjau).length, dilewati };
  } catch (e) {
    return { ...kosong, pesan: e instanceof Error ? e.message : String(e) };
  }
}
