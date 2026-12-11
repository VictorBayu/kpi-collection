import { tarikLkh } from "@/lib/tarik-lkh";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Tarikan LKH terjadwal; token sama dengan /api/cron/tarik (CRON_SECRET). */
export async function GET(req: Request) {
  const rahasia = process.env.CRON_SECRET;
  if (!rahasia) return Response.json({ error: "CRON_SECRET belum diset." }, { status: 500 });
  const url = new URL(req.url);
  const dibawa = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? url.searchParams.get("token") ?? "";
  if (dibawa !== rahasia) return Response.json({ error: "Token tidak cocok." }, { status: 401 });
  const rym = url.searchParams.get("rym") ?? undefined;
  return Response.json(await tarikLkh("cron", rym && /^\d{6}$/.test(rym) ? rym : undefined));
}
