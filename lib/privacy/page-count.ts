import { activeProfileVersion } from "@/lib/profile-versions";
import { productionHostname } from "./config";
import { pageCountChoice, watchChoice } from "./page-count-choice";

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

function solve(token: string, difficulty: number, signal: AbortSignal) {
  if (difficulty === 0) return 0;
  return new Promise<number | null>((resolve) => {
    const worker = new Worker(new URL("./page-count.worker.ts", import.meta.url));
    const start = performance.now();
    function finish(value: number | null) {
      clearTimeout(timer);
      signal.removeEventListener("abort", stop);
      worker.terminate();
      resolve(performance.now() - start < 4000 ? value : null);
    }
    const stop = () => finish(null);
    const timer = setTimeout(stop, 4000);
    signal.addEventListener("abort", stop, { once: true });
    worker.onerror = stop;
    worker.onmessage = ({ data }) => finish(data);
    worker.postMessage({ token, difficulty });
  });
}

function inactive() {
  return document.visibilityState !== "visible" || ("prerendering" in document && document.prerendering);
}

let pending: AbortController | undefined;
export function cancelCount() {
  pending?.abort();
}

export async function countPage(paths: readonly string[], internal: boolean) {
  cancelCount();
  if (inactive() || pageCountChoice() !== "on") return;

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
  const event = { version: 1, path, source, device };
  const controller = new AbortController();
  pending = controller;
  const abort = () => controller.abort();
  const unsubscribe = watchChoice(abort);
  document.addEventListener("visibilitychange", abort);
  const timer = setTimeout(abort, 8000);
  const stale = () => controller.signal.aborted || inactive()
    || location.pathname !== current || pageCountChoice() !== "on";
  const post = (data: object) => fetch(endpoint, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data), signal: controller.signal,
    credentials: "omit", referrerPolicy: "no-referrer", redirect: "error", cache: "no-store",
  });
  try {
    const response = await post(event);
    if (response.status !== 200) return;
    const { token, difficulty } = await response.json();
    if (typeof token !== "string" || !/^[!-~]{1,4096}$/.test(token)) return;
    if (!Number.isInteger(difficulty) || difficulty < 0 || difficulty > 14 || stale()) return;
    const proof = await solve(token, difficulty, controller.signal);
    if (proof === null || !Number.isInteger(proof) || proof < 0 || proof > 131071 || stale()) return;
    const result = await post({ ...event, token, proof });
    return result.status === 204;
  } catch {
    // Optional counts never block navigation or retry.
  } finally {
    clearTimeout(timer);
    document.removeEventListener("visibilitychange", abort);
    unsubscribe();
    if (pending === controller) pending = undefined;
  }
}
