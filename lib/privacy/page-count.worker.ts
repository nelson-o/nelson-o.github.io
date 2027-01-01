// Run only the bounded challenge supplied for this page view.
self.onmessage = async ({ data: { token, difficulty } }: MessageEvent<{ token: string; difficulty: number }>) => {
  const encoder = new TextEncoder();
  const start = performance.now();
  for (let proof = 0; proof < 131072 && performance.now() - start < 4000; proof++) {
    const hash = await crypto.subtle.digest("SHA-256", encoder.encode(`${token}:${proof}`));
    if (new DataView(hash).getUint16(0) >>> (16 - difficulty) === 0) {
      self.postMessage(proof);
      return;
    }
  }
  self.postMessage(null);
};

export {};
