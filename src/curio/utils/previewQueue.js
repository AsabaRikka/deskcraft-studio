/**
 * Lightweight client-side concurrency queue for uncached `/api/curio/preview` captures.
 * Keeps uncached captures to max 2 concurrent HTTP/1.1 sockets so the remaining 4 sockets
 * per host stay wide open for instant (5-15ms) cached screenshots & API requests!
 */
const MAX_CONCURRENT = 2;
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
