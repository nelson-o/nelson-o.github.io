// This function runs verbatim in a blank Chromium page and in Bun.
export function pilot() {
  const check = (ok, label) => { if (!ok) throw new Error(label); };
  const sentinel = 0xcc;
  const guarded = (length) => new Uint8Array(length + 4).fill(sentinel).subarray(2, -2);
  function assertBytes(view, bytes) {
    check(view.length === bytes.length, "wrong length");
    for (let i = 0; i < bytes.length; i++) check(view[i] === bytes[i], "wrong byte");
  }
  function guards(view) {
    const all = new Uint8Array(view.buffer);
    for (const i of [0, 1, all.length - 2, all.length - 1])
      check(all[i] === sentinel, "guard changed");
  }
  function attempt(fn) {
    try { return fn(); } catch (e) { return e.name; }
  }

  // Expected prefix, return/error, and untouched tail are independent checks.
  const strict = "strict", syntax = "SyntaxError", partial = "stop-before-partial";
  const cases = [
    ["", 3, strict, "", [0, 0]],
    ["QUJDRA==", 6, strict, "ABCD", [8, 4]],
    ["QUJD RA==", 5, strict, "ABCD", [9, 4]],
    ["QUJDRA", 6, "loose", "ABCD", [6, 4]],
    ["QUJDRA", 6, strict, "ABC", syntax],
    ["QUJDRA", 6, partial, "ABC", [4, 3]],
    ["QUJDRB==", 6, "loose", "ABCD", [8, 4]],
    ["QUJDRB==", 6, strict, "ABC", syntax],
    ["!UJDRA==", 6, strict, "", syntax],
    ["QUJD!!!!", 6, strict, "ABC", syntax],
    ["QUJDREVG!", 9, "loose", "ABCDEF", syntax],
    ["QUJDREVG", 4, strict, "ABC", [4, 3]],
    ["QUJDREVG", 3, strict, "ABC", [4, 3]],
    ["QUJDREVG!", 3, strict, "ABC", [4, 3]],
    // Capacity boundary diagnostic. Do not silently accept a difference from the standard.
    ["QUJD!!!!", 3, strict, "ABC", [4, 3]],
  ];
  const semantics = cases.map(([input, capacity, lastChunkHandling, prefix, expected]) => {
    const out = guarded(capacity);
    const options = { lastChunkHandling };
    const result = attempt(() => {
      const { read, written } = out.setFromBase64(input, options);
      return [read, written];
    });
    const bytes = new Uint8Array(capacity).fill(sentinel);
    bytes.set(Array.from(prefix, (c) => c.charCodeAt(0)));
    assertBytes(out, bytes);
    guards(out);
    const matchesSpec = JSON.stringify(result) === JSON.stringify(expected);
    if (!matchesSpec) check(input === "QUJD!!!!" && capacity === 3 && result === syntax, input);
    const from = attempt(() => Array.from(Uint8Array.fromBase64(input, options)));
    const fallback = attempt(() => Array.from(atob(input), (c) => c.charCodeAt(0)));
    if (capacity >= 6) {
      const expectedFrom = expected === syntax ? syntax : Array.from(bytes.slice(0, prefix.length));
      check(JSON.stringify(from) === JSON.stringify(expectedFrom), "fromBase64: " + input);
    }
    return { input, capacity, lastChunkHandling, expected, result, matchesSpec, bytes: [...out], from, fallback };
  });

  function copy(binary, out) {
    for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
    return out;
  }
  const methods = {
    atobNew(s) {
      const binary = atob(s);
      return copy(binary, new Uint8Array(binary.length));
    },
    fromNew: (s) => Uint8Array.fromBase64(s),
    atobReuse: (s, out) => copy(atob(s), out),
    setReuse(s, out) {
      const { read, written } = out.setFromBase64(s);
      check(read === s.length && written === out.length, "short decode");
      return out;
    },
  };
  const order = Object.keys(methods);
  function random(seed) {
    return () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed;
    };
  }
  const next = random(0xb64);
  function workload([size, iterations]) {
    const out = guarded(size);
    const inputs = Array.from({ length: 4 }, () => {
      const bytes = Uint8Array.from({ length: size }, () => next() >>> 24);
      let binary = "";
      for (let i = 0; i < size; i += 8192)
        binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
      const text = btoa(binary);
      for (const name of order) {
        out.fill(sentinel);
        const value = methods[name](text, out);
        check((value === out) === name.endsWith("Reuse"), "ownership");
        assertBytes(value, bytes);
        guards(out);
      }
      return { bytes, text };
    });
    let expected = 0;
    for (let i = 0; i < iterations; i++) expected += inputs[i & 3].bytes[(i * 313) % size];
    return (name) => {
      const decode = methods[name];
      let checksum = 0;
      const start = performance.now();
      for (let i = 0; i < iterations; i++) {
        const value = decode(inputs[i & 3].text, out);
        checksum += value[(i * 313) % size];
      }
      const elapsedMs = performance.now() - start;
      check(checksum === expected && elapsedMs > 0, "batch validation");
      guards(out);
      return { size, iterations, name, elapsedMs, checksum };
    };
  }
  // Finish all gates before starting any timer. Every four rounds balance order positions.
  const batches = [[64, 131072], [4097, 8192], [262143, 128]].map(workload);
  const draw = random(0x261214);
  function shuffle(values) {
    const items = values.slice();
    for (let i = items.length - 1; i > 0; i--) {
      const j = Math.floor(draw() / 2 ** 32 * (i + 1));
      [items[i], items[j]] = [items[j], items[i]];
    }
    return items;
  }
  for (let i = 0; i < 2; i++)
    for (const batch of shuffle(batches)) for (const name of shuffle(order)) batch(name);
  const samples = [];
  for (let block = 0; block < 4; block++) {
    const layouts = batches.map(() => shuffle(order));
    for (const offset of shuffle([0, 1, 2, 3])) {
      for (const index of shuffle([0, 1, 2])) {
        const names = layouts[index];
        for (let i = 0; i < names.length; i++)
          samples.push(batches[index](names[(i + offset) % names.length]));
      }
    }
  }
  return { semantics, samples };
}
