/* Runs synchronously in <head> (see src/sidepanel/index.html): applies the saved theme before the
   first paint so there is no flash. Reads the localStorage mirror that src/lib/theme.ts keeps in
   step with chrome.storage.local. "system" (nothing stored) leaves it to prefers-color-scheme. */
try {
  var t = localStorage.getItem("tlda.theme");
  if (t === "light" || t === "dark") document.documentElement.setAttribute("data-theme", t);
} catch (e) {
  /* storage blocked: tokens.css falls back to the system scheme */
}
