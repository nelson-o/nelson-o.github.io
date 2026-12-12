"use client";

import { useLayoutEffect } from "react";

const stateKey = "archiveReturnFocus";
const rowSelector = "[data-archive-content] a[data-entry-row]";

export function ArchiveReturnFocus() {
  useLayoutEffect(() => {
    const saved = window.history.state?.[stateKey];
    if (saved?.document === performance.timeOrigin && saved.url === location.href &&
        document.activeElement === document.body) {
      const rows = document.querySelectorAll<HTMLAnchorElement>(rowSelector);
      Array.from(rows).find(row => row.href === saved.href)?.focus({ preventScroll: true });
    }

    function remember(event: MouseEvent) {
      if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = event.target instanceof Element ? event.target.closest("a") : null;
      if (!link) return;
      const state = { ...window.history.state };
      if (event.detail === 0 && link === document.activeElement && link.matches(rowSelector)) {
        state[stateKey] = { document: performance.timeOrigin, url: location.href, href: link.href };
      } else if (stateKey in state) {
        delete state[stateKey];
      } else {
        return;
      }
      window.history.replaceState(state, "");
    }

    document.addEventListener("click", remember, true);
    return () => document.removeEventListener("click", remember, true);
  }, []);

  return null;
}
