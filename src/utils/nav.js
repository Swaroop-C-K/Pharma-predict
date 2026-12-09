/**
 * Tiny router. Keeps the route in memory and mirrors it to location.hash
 * when the host allows it (some sandboxed frames ignore hash changes).
 */
const listeners = new Set();
const readHash = () => {
  try { return window.location.hash.replace(/^#/, ''); } catch { return ''; }
};
let current = readHash() || '/dashboard';

export function getRoute() {
  const [path, qs] = current.split('?');
  return { path, params: new URLSearchParams(qs || '') };
}

export function subscribe(fn) {
  listeners.add(fn);
  const onHash = () => { const h = readHash(); if (h) { current = h; fn(); } };
  window.addEventListener('hashchange', onHash);
  return () => { listeners.delete(fn); window.removeEventListener('hashchange', onHash); };
}

export function navigate(to) {
  current = to;
  try { window.location.hash = to; } catch { /* ignore */ }
  listeners.forEach((f) => f());
}
