import { useLayoutEffect, useRef } from "react";

const rowSelector = "main a[data-entry-row]";

// The site navigation stays mounted across routes, so it knows which URL we left.
export function useLandingReturnFocus(pathname: string | undefined, home: string) {
  const previous = useRef<string>(undefined);

  useLayoutEffect(() => {
    const from = previous.current;
    previous.current = location.href;
    if (pathname !== home) return;

    const saved = history.state?.landingReturn;
    const frame = requestAnimationFrame(() => {
      if (saved?.document !== performance.timeOrigin || saved.url !== location.href ||
        saved.href !== from || document.activeElement !== document.body) return;
      const row = Array.from(document.querySelectorAll<HTMLAnchorElement>(rowSelector))
        .find(link => link.href === saved.href);
      if (!row?.getClientRects().length) return;
      // Next may have just scrolled to the original fragment instead of the row.
      window.scrollTo({ top: saved.y, behavior: "instant" });
      row.focus({ preventScroll: true });
    });

    function remember(event: MouseEvent) {
      if (event.defaultPrevented || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = event.target instanceof Element ? event.target.closest("a") : null;
      if (!link || link.target || link.hasAttribute("download")) return;
      const keyboard = event.isTrusted && event.detail === 0 && link === document.activeElement && link.matches(rowSelector);
      if (!keyboard && !history.state?.landingReturn) return;
      const landingReturn = keyboard
        ? { document: performance.timeOrigin, url: location.href, href: link.href, y: scrollY }
        : null;
      history.replaceState({ ...history.state, landingReturn }, "");
    }

    document.addEventListener("click", remember, true);
    return () => {
      document.removeEventListener("click", remember, true);
      cancelAnimationFrame(frame);
    };
  }, [pathname, home]);
}
