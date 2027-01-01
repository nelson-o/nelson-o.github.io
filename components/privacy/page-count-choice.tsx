"use client";

import { useSyncExternalStore } from "react";
import { pageCountChoice, setPageCountChoice, subscribePageCount } from "@/lib/privacy/page-count-choice";
import styles from "./privacy.module.css";

export function PageCountChoice({ label, unavailable }: { label: string; unavailable: string }) {
  const choice = useSyncExternalStore(subscribePageCount, pageCountChoice, () => "unavailable" as const);
  return (
    <>
      <label className={styles.count}>
        <input type="checkbox" checked={choice === "on" || choice === "paused"}
          disabled={choice === "unavailable"} onChange={(event) => setPageCountChoice(event.target.checked)} />
        {label}
      </label>
      {choice === "unavailable" || choice === "paused" ? <p aria-live="polite">{unavailable}</p> : null}
    </>
  );
}
