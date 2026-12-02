/**
 * Lightweight client-side concurrency queue for `/api/curio/preview` image loads.
 * Prevents 20+ waterfall cards from saturating the browser's 6 HTTP/1.1 sockets per host
 * while backend headless Chrome captures new screenshots.
 */
const MAX_CONCURRENT = 4;
let activeCount = 0;
const waiters = [];

export function acquirePreviewSlot(onGranted) {
  let released = false;
  let granted = false;
  let cancelled = false;

  const release = () => {
    if (released) return;
    released = true;
    if (!granted) {
      cancelled = true;
      const idx = waiters.indexOf(entry);
      if (idx !== -1) waiters.splice(idx, 1);
      return;
    }
    activeCount = Math.max(0, activeCount - 1);
    while (activeCount < MAX_CONCURRENT && waiters.length > 0) {
      const next = waiters.shift();
      if (next && !next.isCancelled()) {
        next.grant();
        break;
      }
    }
  };

  const entry = {
    isCancelled: () => cancelled,
    grant: () => {
      if (cancelled || granted) return;
      granted = true;
      activeCount += 1;
      onGranted(release);
    },
  };

  if (activeCount < MAX_CONCURRENT) {
    entry.grant();
  } else {
    waiters.push(entry);
  }

  return release;
}
