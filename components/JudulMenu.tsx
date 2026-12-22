"use client";

import { createContext, useContext } from "react";
import { usePathname } from "next/navigation";

const Nama = createContext<Record<string, string>>({});

/** Nama menu yang diganti di Master Menu: alamat → nama baru. */
export function PenyediaNamaMenu({ nama, children }: { nama: Record<string, string>; children: React.ReactNode }) {
  return <Nama.Provider value={nama}>{children}</Nama.Provider>;
}

/** Judul halaman utama sebuah menu mengikuti nama barunya. */
export default function JudulMenu({ asli }: { asli: string }) {
  const nama = useContext(Nama);
  return <>{nama[usePathname() ?? ""] ?? asli}</>;
}
