"use client";

import { lazy, Suspense, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import Link from "next/link";
import { privacyConfig } from "@/lib/privacy/config";
import { consentAvailable, renewConsent, subscribeConsent } from "@/lib/privacy/consent";
import { consentCulture, privacyCopy, privacyLocale } from "@/lib/privacy/copy";
import { cancelCount, countPage } from "@/lib/privacy/page-count";
import { startPrivacy } from "@/lib/privacy/runtime";
import { pageCountChoice, subscribePageCount } from "@/lib/privacy/page-count-choice";
import styles from "./privacy.module.css";

const PageCountPrompt = lazy(() => import("./page-count-prompt"));

export function PrivacyControls({ paths }: { paths: string[] }) {
  const pathname = usePathname();
  const locale = privacyLocale(pathname ?? "/");
  const copy = privacyCopy[locale];
  const initialLocale = useRef(locale);
  const initialPaths = useRef(paths);
  const runtime = useRef<ReturnType<typeof startPrivacy> | null>(null);
  const previous = useRef("");
  const ready = useSyncExternalStore(subscribeConsent, consentAvailable, () => false);
  const choice = useSyncExternalStore(subscribePageCount, pageCountChoice, () => "unavailable");
  const [message, setMessage] = useState(false);

  useEffect(() => {
    runtime.current = startPrivacy(privacyConfig, initialPaths.current, consentCulture(initialLocale.current));
    function restore(event: PageTransitionEvent) {
      if (event.persisted) void countPage(initialPaths.current, true);
    }
    window.addEventListener("pageshow", restore);
    window.addEventListener("pagehide", cancelCount);
    return () => {
      cancelCount();
      window.removeEventListener("pageshow", restore);
      window.removeEventListener("pagehide", cancelCount);
      runtime.current?.stop();
    };
  }, []);

  useEffect(() => {
    if (ready && locale !== initialLocale.current) {
      // Cookiebot culture is chosen when its SDK initializes.
      location.reload();
      return;
    }
    runtime.current?.pageView();
    if (pathname && previous.current !== pathname) {
      void countPage(initialPaths.current, !!previous.current);
      previous.current = pathname;
    }
  }, [pathname, locale, ready]);

  return (
    <>
      <aside className={styles.controls} aria-label={copy.title} data-privacy-controls>
        <Link href={`/${locale}/privacy/`}>{copy.title}</Link>
        {!ready && choice !== "unavailable" ? (
          <Link prefetch={false} href={`/${locale}/privacy/#page-counts`}>{copy.settings}</Link>
        ) : (
          <button type="button" onClick={() => { if (ready) renewConsent(); else setMessage(!message); }}>
            {copy.settings}
          </button>
        )}
        {message && !ready && <p role="status">{copy.unavailable}</p>}
      </aside>
      {choice === "pending" && !pathname?.includes("/privacy") && paths.includes(pathname?.endsWith("/") ? pathname : pathname + "/")
        && <Suspense fallback={null}><PageCountPrompt locale={locale} /></Suspense>}
    </>
  );
}
