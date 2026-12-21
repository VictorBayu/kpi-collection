"use client";

import { useRouter, useSearchParams } from "next/navigation";
import DataApiClient from "./DataApiClient";
import LkhPanel from "./LkhPanel";
import WoPanel from "./WoPanel";

/** Menu Data API: tab LOC (kontrak aktif), WO (LOC khusus WO), dan LKH. */
export default function TabDataApi() {
  const sp = useSearchParams();
  const router = useRouter();
  const t0 = sp.get("tab");
  const tab = t0 === "lkh" || t0 === "wo" ? t0 : "loc";
  const pilih = (t: string) => router.replace(t === "loc" ? "?" : `?tab=${t}`, { scroll: false });
  return (
    <>
      <div className="seg-tab" role="tablist" aria-label="Sumber penarikan">
        <button role="tab" aria-selected={tab === "loc"} className={tab === "loc" ? "aktif" : ""} onClick={() => pilih("loc")}>LOC</button>
        <button role="tab" aria-selected={tab === "wo"} className={tab === "wo" ? "aktif" : ""} onClick={() => pilih("wo")}>WO</button>
        <button role="tab" aria-selected={tab === "lkh"} className={tab === "lkh" ? "aktif" : ""} onClick={() => pilih("lkh")}>LKH</button>
      </div>
      {tab === "lkh" ? <LkhPanel /> : tab === "wo" ? <WoPanel /> : <DataApiClient />}
    </>
  );
}
