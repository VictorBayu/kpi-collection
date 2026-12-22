import { tarikKaryawan } from "@/lib/tarik-karyawan";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Penarikan karyawan terjadwal. 200 walau gagal, supaya jadwal cron tidak dimatikan. */
export async function GET(req: Request) {
  const rahasia = process.env.CRON_SECRET;
  if (!rahasia) return Response.json({ error: "CRON_SECRET belum diset di Environment Variables." }, { status: 500 });
  const dibawa = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? new URL(req.url).searchParams.get("token") ?? "";
  if (dibawa !== rahasia) return Response.json({ error: "Token tidak cocok." }, { status: 401 });
  const { dilewati, ...h } = await tarikKaryawan();
  return Response.json({ ...h, dilewati: dilewati.length });
}
