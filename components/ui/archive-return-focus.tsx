"use client";

import { useLayoutEffect } from "react";

const stateKey = "archiveReturnFocus";
const rowSelector = "[data-archive-content] a[data-entry-row]";

export function ArchiveReturnFocus() {
  useLayoutEffect(() => {
    const saved = window.history.state?.[stateKey];
    // Let the router finish focusing a year fragment before resuming at the saved row.
    const restore = requestAnimationFrame(() => {
      if (saved?.document !== performance.timeOrigin || saved.url !== location.href) return;
      const active = document.activeElement;
      const onYear = active?.matches("[data-archive-content] h2[id]") &&
        location.hash === `#${active.id}`;
      if (active !== document.body && !onYear) return;
      const rows = document.querySelectorAll<HTMLAnchorElement>(rowSelector);
      const row = Array.from(rows).find(row => row.href === saved.href);
      if (!row) return;
      if (onYear) window.scrollTo({ top: saved.scrollY, behavior: "instant" });
      row.focus({ preventScroll: true });
    });

    function remember(event: MouseEvent) {
      if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = event.target instanceof Element ? event.target.closest("a") : null;
      if (!link) return;
      // Save the pre-jump position before moving focus. Next 16 scrolls to hashes
      // asynchronously and leaves keyboard focus on the link.
      if (event.detail === 0 && link === document.activeElement && link.closest("[data-archive-years]")) {
        const heading = document.getElementById(link.hash.slice(1));
        if (heading && !event.defaultPrevented) {
          event.preventDefault();
          // A jump can precede Next's history wrapper. Keep the current router state
          // so Back can restore this document and the row saved below.
          if (location.hash !== link.hash) history.pushState(history.state, "", link.hash);
          heading.scrollIntoView();
          heading.focus({ preventScroll: true });
        }
      }
      const state = { ...window.history.state };
      if (event.detail === 0 && link === document.activeElement && link.matches(rowSelector)) {
        state[stateKey] = { document: performance.timeOrigin, url: location.href, href: link.href, scrollY: window.scrollY };
      } else if (stateKey in state) {
        delete state[stateKey];
      } else {
        return;
      }
      window.history.replaceState(state, "");
    }

    document.addEventListener("click", remember, true);
    return () => {
      cancelAnimationFrame(restore);
      document.removeEventListener("click", remember, true);
    };
  }, []);

  return null;
}
