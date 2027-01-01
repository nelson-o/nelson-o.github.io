"use client";

import { useLayoutEffect } from "react";
import { bindArchiveFilters } from "./archive-filter-controls";

const stateKey = "archiveReturnFocus";
const rowSelector = "[data-archive-content] a[data-entry-row]";

export function ArchiveReturnFocus() {
  useLayoutEffect(() => {
    const root = document.querySelector<HTMLElement>("[data-archive-content]")!;
    const unbind = bindArchiveFilters(root);
    const filters = root.querySelector<HTMLDetailsElement>("[data-archive-filters]")!;
    const saved = window.history.state?.[stateKey];
    if (saved?.document === performance.timeOrigin && saved.url === location.href) filters.open = saved.open;
    // Let the router finish focusing a year fragment before resuming at the saved row.
    const restore = requestAnimationFrame(() => {
      if (saved?.document !== performance.timeOrigin || saved.url !== location.href) return;
      const active = document.activeElement;
      const onYear = active?.matches("[data-archive-content] h2[id]") &&
        location.hash === `#${active.id}`;
      if (active !== document.body && !onYear) return;
      window.scrollTo({ top: saved.scrollY, behavior: "instant" });
      if (!saved.href) return; // Pointer activations preserve layout without moving focus.
      const rows = root.querySelectorAll<HTMLAnchorElement>(rowSelector);
      const row = Array.from(rows).find(row => row.href === saved.href);
      if (!row?.getClientRects().length) {
        filters.querySelector("summary")!.focus();
        return;
      }
      row.focus({ preventScroll: true });
      const bounds = row.getBoundingClientRect();
      if (bounds.bottom <= 0 || bounds.top >= innerHeight) row.scrollIntoView({ block: "nearest" });
    });

    function remember(event: MouseEvent) {
      if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = event.target instanceof Element ? event.target.closest("a") : null;
      if (!link) return;
      // Save the pre-jump position before moving focus. Next 16 scrolls to hashes
      // asynchronously and leaves keyboard focus on the link.
      if (link.closest("[data-archive-years]")) {
        const heading = document.getElementById(link.hash.slice(1));
        if (heading && !event.defaultPrevented) {
          event.preventDefault();
          // A jump can precede Next's history wrapper. Keep the current router state
          // so Back can restore this document and the row saved below.
          if (location.hash !== link.hash) {
            const state = { ...history.state, archiveControl: link.hash, archiveOpen: filters.open };
            delete state[stateKey];
            history.replaceState(state, "");
            history.pushState(state, "", link.hash);
          }
          heading.scrollIntoView();
          heading.focus({ preventScroll: true });
        }
      }
      const state = { ...window.history.state };
      if (link.matches(rowSelector)) {
        state[stateKey] = {
          document: performance.timeOrigin, url: location.href, scrollY: window.scrollY, open: filters.open,
          href: event.detail === 0 && link === document.activeElement ? link.href : null,
        };
      } else if (stateKey in state) {
        delete state[stateKey];
      } else {
        return;
      }
      window.history.replaceState(state, "");
    }

    document.addEventListener("click", remember, true);
    return () => {
      unbind();
      cancelAnimationFrame(restore);
      document.removeEventListener("click", remember, true);
    };
  }, []);

  return null;
}
