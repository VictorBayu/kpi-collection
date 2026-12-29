import { NextResponse, type NextRequest } from "next/server";
import { jwtVerify } from "jose";
import { COOKIE } from "./lib/session-const";
import { menuSesi, bolehBuka, berandaUntuk } from "./lib/menu";

const secret = () => new TextEncoder().encode(process.env.JWT_SECRET!);

export async function middleware(req: NextRequest) {
  const token = req.cookies.get(COOKIE)?.value;
  const url = req.nextUrl;

  if (!token) return redirect(req, "/login");

  let peran = "";
  let menu: string[] | undefined;
  try {
    const { payload } = await jwtVerify(token, secret());
    peran = String(payload.peran ?? "");
    if (Array.isArray(payload.menu)) menu = payload.menu.map(String);
  } catch {
    return redirect(req, "/login");
  }

  /**
   * Penjagaan rute mengikuti hak menu, bukan lagi nama peran.
   *
   * Sejak peran bisa dikelola admin, "/admin/*" tidak lagi identik dengan
   * peran 'admin' — manager dan manajemen HO pun berhak membuka sebagian
   * halaman di sana. Hak menu ikut dibawa di token, jadi pemeriksaan ini
   * tetap tanpa panggilan database. Peran 'admin' selalu lolos agar salah
   * konfigurasi tidak pernah mengunci admin keluar.
   */
  // /harian memeriksa haknya sendiri di halamannya; di sini hanya diteruskan alamatnya.
  if (peran !== "admin" && !/^\/harian(\/|$)/.test(url.pathname)) {
    const izin = menuSesi(peran, menu);
    if (!bolehBuka(url.pathname, izin)) {
      return NextResponse.redirect(new URL(berandaUntuk(izin), req.url));
    }
  }

  /**
   * Halaman ini berisi data pribadi (KPI dan insentif per orang), jadi
   * jangan sampai tersimpan di cache browser atau proxy. Tanpa ini,
   * menekan tombol Kembali setelah keluar masih bisa menampilkan halaman
   * milik akun sebelumnya dari memori browser.
   */
  // Alamat diteruskan supaya AppShell tahu menu mana yang sedang dibuka
  // (menu nonaktif di Master Menu ditutup di sana).
  const kepala = new Headers(req.headers);
  kepala.set("x-alamat", url.pathname);
  const res = NextResponse.next({ request: { headers: kepala } });
  res.headers.set("Cache-Control", "no-store, no-cache, must-revalidate, private");
  res.headers.set("Pragma", "no-cache");
  return res;
}

function redirect(req: NextRequest, to: string) {
  const url = new URL(to, req.url);
  url.searchParams.set("next", req.nextUrl.pathname);
  return NextResponse.redirect(url);
}

export const config = {
  matcher: ["/dashboard/:path*", "/harian/:path*", "/request/:path*", "/tim/:path*", "/rpk/:path*", "/admin/:path*"],
};
