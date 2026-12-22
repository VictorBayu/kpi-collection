import { createHash, timingSafeEqual } from "crypto";
import { satuSumber } from "@/lib/sumber";
import { tarikSumber } from "@/lib/tarik-sumber";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

const sama = (a: string, b: string) => timingSafeEqual(createHash("sha256").update(a).digest(), createHash("sha256").update(b).digest());

/**
 * Penarikan terjadwal satu sumber dari Source API. Tiap sumber punya token
 * sendiri, jadi token yang bocor tidak membuka penarikan lain. CRON_SECRET
 * tetap diterima.
 */
export async function GET(req: Request, { params }: { params: Promise<{ kode: string }> }) {
  const { kode } = await params;
  const dibawa = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? new URL(req.url).searchParams.get("token") ?? "";
  const s = await satuSumber(kode);
  const sah = [s?.token_cron, process.env.CRON_SECRET].some((t) => !!t && sama(dibawa, t));
  if (!sah) return Response.json({ error: "Token tidak cocok." }, { status: 401 });
  if (!s || s.jenis !== "api") return Response.json({ error: "Sumber tidak ditemukan." }, { status: 404 });
  // 200 walau gagal: layanan cron sering mematikan jadwal yang terus menerima 500.
  if (!s.aktif) return Response.json({ berhasil: false, pesan: "Sumber sedang nonaktif." });
  return Response.json(await tarikSumber(kode, "cron"));
}
