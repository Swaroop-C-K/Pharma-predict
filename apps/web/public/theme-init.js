// Runs before first paint (loaded in <head>, same origin, so the strict CSP allows it): applies a saved light or dark choice with no flash.
try {
  var t = localStorage.getItem("pgx-theme");
  if (t === "light" || t === "dark") document.documentElement.setAttribute("data-theme", t);
} catch (e) {}
