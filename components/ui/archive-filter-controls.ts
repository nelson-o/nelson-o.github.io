// Enhance the existing server rows in place. Section and year already live in
// the permalink and date. Only topic IDs and series need extra row attributes.
export function bindArchiveFilters(root: HTMLElement) {
  const filters = root.querySelector<HTMLDetailsElement>("[data-archive-filters]")!;
  const selects = Array.from(filters.querySelectorAll("select"));
  const summary = filters.querySelector("summary")!;
  const reset = filters.querySelector("button")!;
  const years = root.querySelector<HTMLElement>("[data-archive-years]")!;
  const path = location.pathname;

  function apply() {
    const params = new URLSearchParams(location.search);
    const values = new Map<string, string>();
    const labels: string[] = [];
    for (const select of selects) {
      const ids = params.getAll(select.name);
      select.value = ids.length === 1 ? ids[0] : "";
      if (select.selectedIndex < 0) select.value = "";
      if (!select.value) continue;
      values.set(select.name, select.value);
      labels.push(select.selectedOptions[0].text.replace(/ \(\d+\)$/, ""));
    }
    const topic = values.get("topic");
    let total = 0;
    for (const link of years.querySelectorAll("a")) {
      const group = document.getElementById(link.hash.slice(1))!.parentElement!;
      let matches = 0;
      for (const row of group.querySelectorAll<HTMLAnchorElement>("[data-entry-row]")) {
        row.hidden = (values.has("section") && row.pathname.split("/")[2] !== values.get("section")) ||
          (!!topic && !row.dataset.topics?.split(" ").includes(topic)) ||
          (values.has("series") && row.dataset.series !== values.get("series")) ||
          (values.has("year") && link.textContent !== values.get("year"));
        if (!row.hidden) matches++;
      }
      group.hidden = link.parentElement!.hidden = matches === 0;
      total += matches;
    }
    years.hidden = total === 0;
    filters.querySelector<HTMLElement>("[data-no-matches]")!.hidden = total > 0;
    filters.querySelector("[data-match-count]")!.textContent = String(total);
    filters.querySelector("[data-selection]")!.textContent = labels.join(" · ");
    if (values.size) filters.open = true;
  }

  function change(event: Event) {
    const url = new URL(location.href);
    url.hash = "";
    for (const field of selects) url.searchParams.delete(field.name);
    if (event.target !== reset) {
      for (const field of selects) if (field.value) url.searchParams.set(field.name, field.value);
    }
    if (url.href !== location.href) {
      const control = event.target instanceof HTMLSelectElement ? event.target.name : "reset";
      const state = { ...history.state, archiveReturnFocus: null, archiveControl: control, archiveOpen: true };
      history.replaceState(state, "");
      history.pushState(state, "", url);
    }
    apply();
  }

  function pop() {
    if (location.pathname !== path) return;
    apply();
    const control = history.state?.archiveControl;
    if (history.state?.archiveOpen !== undefined) filters.open = history.state.archiveOpen;
    if (location.hash.startsWith("#archive-year-")) {
      const heading = document.getElementById(location.hash.slice(1));
      if (heading?.getClientRects().length) heading.focus({ preventScroll: true });
      else summary.focus();
    } else if (control?.startsWith("#archive-year-")) {
      const link = Array.from(years.querySelectorAll("a")).find(a => a.hash === control);
      if (link?.getClientRects().length) link.focus({ preventScroll: true });
      else summary.focus();
    } else if (control) {
      filters.open = true;
      (selects.find(s => s.name === control) ?? reset).focus({ preventScroll: true });
    } else if (document.activeElement?.closest("[hidden]")) {
      summary.focus();
    }
  }

  apply();
  filters.addEventListener("change", change);
  reset.addEventListener("click", change);
  window.addEventListener("popstate", pop);
  return () => {
    filters.removeEventListener("change", change);
    reset.removeEventListener("click", change);
    window.removeEventListener("popstate", pop);
  };
}
