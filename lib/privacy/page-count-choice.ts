import { consentMaxAge, privacyConfig, privacyReviewed, productionHostname } from "./config";

// Remember a versioned local choice only. Invalid or expired choices never grant permission.
const key = "nelson-page-count-v1";
const changed = "page-count-change";
let blocked = false;

export function pageCountChoice() {
  if (blocked || !privacyReviewed(privacyConfig) || location.origin !== `https://${productionHostname}`) return "unavailable";
  try {
    const saved = localStorage.getItem(key)?.match(/^(on|off):(\d+)$/);
    const age = Date.now() - Number(saved?.[2]);
    const choice = saved && age >= 0 && age < consentMaxAge ? saved[1] : "pending";
    const nav = navigator as Navigator & { globalPrivacyControl?: boolean };
    if (nav.globalPrivacyControl || /^(1|yes)$/i.test(nav.doNotTrack ?? "") ||
        nav.webdriver || /bot|crawler|spider|headless|lighthouse|preview/i.test(nav.userAgent)) {
      return choice === "on" ? "paused" : "unavailable";
    }
    return choice;
  } catch { return "unavailable"; }
}

export function setPageCountChoice(allow: boolean) {
  try {
    const choice = pageCountChoice();
    if (choice === "unavailable" || (choice === "paused" && allow)) return;
    localStorage.setItem(key, `${allow ? "on" : "off"}:${Date.now()}`);
  } catch { blocked = true; }
  window.dispatchEvent(new Event(changed));
}

export function watchChoice(callback: () => void) {
  function storage(event: StorageEvent) {
    if (event.key === key || event.key === null) callback();
  }
  window.addEventListener(changed, callback);
  window.addEventListener("storage", storage);
  return () => {
    window.removeEventListener(changed, callback);
    window.removeEventListener("storage", storage);
  };
}

export function subscribePageCount(callback: () => void) {
  const unsubscribe = watchChoice(callback);
  window.addEventListener("pageshow", callback);
  window.addEventListener("focus", callback);
  return () => {
    unsubscribe();
    window.removeEventListener("pageshow", callback);
    window.removeEventListener("focus", callback);
  };
}
