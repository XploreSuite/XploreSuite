/**
 * Calls `fn` once `ms` of time the page actually ran has passed: counted in
 * slices, and a slice that fired late (the page got no CPU meanwhile) does not
 * count, so a starved page (a busy or slow device) does not run the clock out.
 * Returns a cancel.
 */
export function afterActiveTime(ms: number, fn: () => void, slice = 250): () => void {
  let active = 0;
  let last = Date.now();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const tick = () => {
    const now = Date.now();
    const took = now - last;
    last = now;
    if (took >= 0 && took <= slice * 2) active += took;
    if (active >= ms) {
      timer = undefined;
      fn();
      return;
    }
    timer = setTimeout(tick, slice);
  };
  timer = setTimeout(tick, slice);
  return () => {
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
  };
}
