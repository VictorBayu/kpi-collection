import Link from "next/link";
import { Suspense } from "react";
import { readSession } from "@/lib/auth";
import LogoutButton from "./LogoutButton";
import AccessBeacon from "./AccessBeacon";
import NavLoading from "./NavLoading";
import NavBadge from "./NavBadge";
import PilTarikan from "./PilTarikan";
import Ikon from "./Ikon";
import Remah from "./Remah";
import NavMenu, { type Entri } from "./NavMenu";
import { headers } from "next/headers";
import { MENU, PETA_MENU, menuSesi, berandaUntuk } from "@/lib/menu";
import { petaSusunan, MENU_WAJIB, type ItemSusunan } from "@/lib/menu-susunan";
import { muatSusunan } from "@/lib/menu-db";
import { PenyediaNamaMenu } from "./JudulMenu";

/** Nama peran yang ditampilkan di pil status topbar. */
const LABEL_PERAN: Record<string, string> = {
  admin: "Admin Data",
  manajemen_ho: "Manajemen HO",
  manager: "Branch Manager",
  atasan: "Atasan",
  karyawan: "Karyawan",
  approval_ho: "Approval HO",
};

/** Dua huruf awal nama untuk monogram avatar. */
function inisial(nama?: string | null) {
  const kata = (nama ?? "").trim().split(/\s+/).filter(Boolean);
  if (!kata.length) return "KC";
  return ((kata[0][0] ?? "") + (kata.length > 1 ? kata[kata.length - 1][0] : kata[0][1] ?? "")).toUpperCase();
}

/**
 * Bilah atas yang sama di semua halaman, menu menyesuaikan peran.
 * Mengikuti spesifikasi "Topbar Navigation Master Spec" (DS NAV-01):
 * tinggi 64px, lengket di atas, latar navy #091024, menu aktif berupa
 * tombol indigo solid, utilitas (kunci, lonceng, keluar) di kanan.
 *
 * Sengaja TIDAK melakukan kueri database langsung di sini (susunan menu
 * dibaca dari cache, lihat lib/menu-db.ts): jumlah notifikasi
 * diambil setelah halaman tampil (NavBadge), supaya perpindahan menu
 * tidak menunggu perjalanan bolak-balik ke database.
 */
export default async function AppShell({ children }: { children: React.ReactNode }) {
  const s = await readSession();

  /**
   * Navigasi dirakit dari katalog menu (lib/menu.ts) disaring dengan hak
   * akses peran, bukan ditulis ulang per peran. Nama, letak, urutan, dan
   * status aktifnya mengikuti Master Menu. Grup dropdown hanya muncul bila
   * ada isinya.
   */
  const susunan = await muatSusunan();
  const peta = petaSusunan(susunan);
  const hak = menuSesi(s?.peran ?? "karyawan", s?.menu);
  // Admin selalu bisa membuka Master Menu, termasuk dari sesi lama.
  if (s?.peran === "admin" && !hak.includes(MENU_WAJIB)) hak.push(MENU_WAJIB);
  const kode = hak.filter((k) => peta.get(k)?.aktif);
  const izin = new Set(kode);

  const tautan = (x: ItemSusunan) => {
    const m = PETA_MENU.get(x.kode)!;
    return { href: m.href, label: x.label, lencana: m.lencana, ikon: m.ikon };
  };

  // Menu nonaktif tertutup juga lewat alamat langsung, bukan cuma hilang dari bilah.
  const path = (await headers()).get("x-alamat") ?? "";
  const kini = MENU.filter((m) => path === m.href || path.startsWith(m.href + "/")).sort((a, b) => b.href.length - a.href.length)[0];
  const tertutup = !!kini && peta.get(kini.kode)?.aktif === false;
  const namaBaru = Object.fromEntries(MENU.filter((m) => peta.get(m.kode)!.label !== m.label).map((m) => [m.href, peta.get(m.kode)!.label]));

  const entri: Entri[] = susunan.flatMap((e): Entri[] => {
    if (e.jenis === "menu") return izin.has(e.kode) ? [tautan(e)] : [];
    const isi = e.isi.filter((x) => izin.has(x.kode));
    return isi.length ? [{ label: e.label, grup: isi.map(tautan) }] : [];
  });

  // Lonceng mengarah ke kotak request yang berhak dibuka sesi ini.
  const kotakRequest = izin.has("admin_request") ? "/admin/request"
    : izin.has("request") ? "/request" : null;

  return (
    <>
      <header className="topbar">
        <div className="topbar-in">
          <div className="topbar-kiri">
            <Link href={berandaUntuk(kode)} className="brand" title="KPI Collection — beranda">
              <span className="mark">KC</span>
              <span className="brand-teks">
                <b>KPI Collection</b>
                <small>PT Smart Multi Finance</small>
              </span>
            </Link>
            <span className="tb-pill" title="Peran sesi yang sedang masuk">
              <span className="tb-dot" aria-hidden />
              <span>Peran: <strong>{LABEL_PERAN[s?.peran ?? ""] ?? s?.peran ?? "-"}</strong></span>
            </span>
            <PilTarikan />
          </div>

          <NavMenu entri={entri} />

          <div className="who">
            <div className="tb-alat">
              <Link href="/ganti-password" className="icobtn" title="Ganti password" aria-label="Ganti password">
                <Ikon nama="key" ukuran={17} />
              </Link>
              {kotakRequest && (
                <Link href={kotakRequest} className="icobtn" title="Request & notifikasi" aria-label="Request & notifikasi">
                  <Ikon nama="bell" ukuran={17} />
                  <NavBadge />
                </Link>
              )}
              <LogoutButton />
            </div>
            <span className="txt">
              <b>{s?.nama}</b>
              <small className="num">NIK {s?.nik}</small>
            </span>
            <span className="avatar" aria-hidden>{inisial(s?.nama)}</span>
          </div>
        </div>
      </header>
      <Remah susunan={Object.fromEntries(peta)} />
      <AccessBeacon />
      <Suspense fallback={null}><NavLoading /></Suspense>
      {tertutup ? (
        <main className="shell">
          <div className="sd-kosong">
            <Ikon nama="lock" ukuran={28} />
            <b>Menu {peta.get(kini.kode)!.label} sedang dinonaktifkan</b>
            <span className="muted">Hubungi admin bila Anda masih membutuhkannya.</span>
          </div>
        </main>
      ) : <PenyediaNamaMenu nama={namaBaru}>{children}</PenyediaNamaMenu>}
    </>
  );
}
