// Pass this self-contained function to either page.evaluate or the JS shell.
export function benchmark(seed) {
  const zones = ["America/New_York", "Asia/Taipei", "Asia/Kathmandu", "Pacific/Kiritimati"];
  const parsers = zones.map(timeZone => new Intl.DateTimeFormat("sv-SE", {
    timeZone, calendar: "iso8601", numberingSystem: "latn",
    year: "numeric", month: "2-digit", day: "2-digit"
  }));
  const methods = {
    temporal(ms, i) {
      return Temporal.Instant.fromEpochMilliseconds(ms)
        .toZonedDateTimeISO(zones[i]).toPlainDate().toString();
    },
    parts(ms, i) {
      let year, month, day;
      for (const part of parsers[i].formatToParts(ms)) {
        if (part.type === "year") year = part.value;
        if (part.type === "month") month = part.value;
        if (part.type === "day") day = part.value;
      }
      return year + "-" + month + "-" + day;
    },
    // Conditional shortcut only. Abort if the locale pattern differs on this corpus.
    display(ms, i) {
      return parsers[i].format(ms);
    }
  };
  const names = Object.keys(methods);
  function equal(a, b) {
    if (a !== b) throw new Error(JSON.stringify({ actual: a, expected: b }));
  }
  function check(ms, i, expected) {
    for (const f of Object.values(methods)) equal(f(ms, i), expected);
  }
  const controls = [
    ["2024-01-01T04:59:59.999Z", 0, "2023-12-31"],
    ["2024-01-01T05:00:00Z", 0, "2024-01-01"],
    ["2024-03-10T04:59:59.999Z", 0, "2024-03-09"],
    ["2024-03-10T05:00:00Z", 0, "2024-03-10"],
    ["2024-03-11T03:59:59.999Z", 0, "2024-03-10"],
    ["2024-03-11T04:00:00Z", 0, "2024-03-11"],
    ["2024-11-03T01:30:00-04:00", 0, "2024-11-03"],
    ["2024-11-03T01:30:00-05:00", 0, "2024-11-03"],
    ["2024-11-04T04:59:59.999Z", 0, "2024-11-03"],
    ["2024-11-04T05:00:00Z", 0, "2024-11-04"],
    ["2024-02-29T15:59:59.999Z", 1, "2024-02-29"],
    ["2024-03-01T00:00:00+08:00", 1, "2024-03-01"],
    ["2024-02-29T16:00:00Z", 0, "2024-02-29"],
    ["2024-02-29T18:14:59.999Z", 2, "2024-02-29"],
    ["2024-02-29T18:15:00Z", 2, "2024-03-01"],
    ["2024-12-31T09:59:59.999Z", 3, "2024-12-31"],
    ["2024-12-31T10:00:00Z", 3, "2025-01-01"]
  ];
  for (const [s, i, date] of controls) check(Date.parse(s), i, date);
  const utcDay = ms => new Date(ms).toISOString().slice(0, 10);
  const utcErrors = controls.filter(([s,, day]) => utcDay(Date.parse(s)) !== day).length;
  if (!utcErrors) throw new Error("UTC control did not fail");
  // Independent date oracle restricted to these four zones and UTC year 2024.
  const start = Date.UTC(2024, 0, 1);
  const spring = Date.UTC(2024, 2, 10, 7), fall = Date.UTC(2024, 10, 3, 6);
  const offsets = [0, 480, 345, 840];
  const rows = 4096;
  const times = Array.from({ length: rows }, (_, k) =>
    start + Math.floor(k * 366 * 86400000 / rows));
  const cases = [1, 4].map(width => {
    const indices = times.map((_, k) => k % width);
    const expected = times.map((ms, k) => {
      const i = indices[k];
      const minutes = i ? offsets[i] : ms >= spring && ms < fall ? -240 : -300;
      const day = utcDay(ms + minutes * 60000);
      check(ms, i, day);
      return day;
    });
    return { width, indices, expected };
  });
  const samples = [];
  let state = seed;
  function shuffle(items) {
    const list = items.slice();
    for (let i = list.length - 1; i > 0; i--) {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      const j = Math.floor((state / 4294967296) * (i + 1));
      [list[i], list[j]] = [list[j], list[i]];
    }
    return list;
  }
  for (let round = -3; round < 15; round++) {
    for (const { width, indices, expected } of shuffle(cases)) {
      for (const name of shuffle(names)) {
        const fn = methods[name];
        const result = new Array(rows);
        const t = performance.now();
        for (let j = 0; j < rows; j++) result[j] = fn(times[j], indices[j]);
        const ms = performance.now() - t;
        for (let j = 0; j < rows; j++) equal(result[j], expected[j]);
        samples.push({ round, width, name, ms });
      }
    }
  }
  return { seed, rows, zones, controls, utcErrors, samples };
}
