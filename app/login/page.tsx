import { redirect } from "next/navigation";
import { readSession } from "@/lib/auth";
import LoginForm from "./LoginForm";
import Sorotan from "./Sorotan";

export const metadata = { title: "Masuk — KPI Collection" };

const Merek = () => (
  <div className="msk-merek"><span className="mark" aria-hidden>KC</span><b>Smart Multi Finance</b></div>
);

/**
 * Halaman ini sengaja tidak menyentuh database sama sekali supaya HTML-nya
 * bisa dikirim langsung. Panel kiri hanya ILUSTRASI, bukan data siapa pun.
 */
export default async function LoginPage() {
  const s = await readSession();
  if (s) redirect(s.peran === "admin" ? "/admin/analitik" : "/dashboard");

  return (
    <div className="msk">
      <aside className="msk-panel" aria-label="Isi sistem"><Merek /><Sorotan /></aside>
      <main className="msk-isi">
        <div className="msk-kotak">
          <Merek />
          <div className="msk-judul">
            <h1>Masuk</h1>
            <p>Gunakan NIK dan password kepegawaian Anda.</p>
          </div>
          <LoginForm />
          <div className="msk-bantu">
            <p>Lupa password atau NIK bermasalah? <b>Hubungi Tim Collection Head Office.</b></p>
            <p>Sesi berlaku 8 jam. Kami tidak pernah meminta password lewat WhatsApp, telepon, atau email.</p>
          </div>
        </div>
      </main>
    </div>
  );
}
