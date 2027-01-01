import { activeProfileVersion } from "@/lib/profile-versions";
import { productionHostname } from "./config";

const origin = `https://${productionHostname}`;
const endpoint = "https://website-metrics-receiver.pro-bono-elf.chatgpt.site/v1/collect";

export function sourceGroup(referrer: string) {
  if (!referrer) return "direct";
  try {
    const url = new URL(referrer);
    if (url.origin === origin) return "internal";
    if (/(^|\.)(google\.(com|com\.tw|co\.jp)|bing\.com|duckduckgo\.com|search\.yahoo\.com)$/.test(url.hostname)) return "search";
    if (/(^|\.)(facebook\.com|instagram\.com|linkedin\.com|reddit\.com|x\.com|t\.co|twitter\.com)$/.test(url.hostname)) return "social";
  } catch { return "direct"; }
  return "referral";
}

export function countPage(paths: readonly string[], internal: boolean) {
  const nav = navigator as Navigator & { globalPrivacyControl?: boolean };
  if (location.origin !== origin || nav.globalPrivacyControl || /^(1|yes)$/i.test(nav.doNotTrack ?? "")
    || nav.webdriver || /bot|crawler|spider|headless|lighthouse|preview/i.test(nav.userAgent)) return;

  // Next can replace head links after a client navigation. Use the published
  // route list and the same active edition as the profile metadata.
  const current = location.pathname;
  if (!paths.includes(current)) return;
  const path = (current.endsWith(`/profile/${activeProfileVersion}/`)
    ? current.slice(0, -activeProfileVersion.length - 2)
    : current.slice(0, -1)) || "/";
  if (path.length > 160 || !/^\/(?:[a-z0-9-]+(?:\/[a-z0-9-]+)*)?$/.test(path)) return;

  const source = internal ? "internal" : sourceGroup(document.referrer);
  const device = innerWidth < 600 ? "small" : innerWidth < 1024 ? "medium" : "large";
  void fetch(endpoint, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ version: 1, path, source, device }),
    credentials: "omit", referrerPolicy: "no-referrer", redirect: "error",
  }).catch(() => {});
}
