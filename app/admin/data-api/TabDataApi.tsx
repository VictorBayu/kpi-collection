"use client";

import { useRouter, useSearchParams } from "next/navigation";
import DataApiClient from "./DataApiClient";
import LkhPanel from "./LkhPanel";

/** Menu Data API dibagi dua tab: LOC (data mentah collection) dan LKH. */
export default function TabDataApi() {
  const sp = useSearchParams();
  const router = useRouter();
  const tab = sp.get("tab") === "lkh" ? "lkh" : "loc";
  const pilih = (t: string) => router.replace(t === "lkh" ? "?tab=lkh" : "?", { scroll: false });
  return (
    <>
      <div className="seg-tab" role="tablist" aria-label="Sumber penarikan">
        <button role="tab" aria-selected={tab === "loc"} className={tab === "loc" ? "aktif" : ""} onClick={() => pilih("loc")}>LOC</button>
        <button role="tab" aria-selected={tab === "lkh"} className={tab === "lkh" ? "aktif" : ""} onClick={() => pilih("lkh")}>LKH</button>
      </div>
      {tab === "lkh" ? <LkhPanel /> : <DataApiClient />}
    </>
  );
}
