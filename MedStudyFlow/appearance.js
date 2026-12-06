/* MT StudyFlow appearance controller.
   The theme preference is stored locally on the current device. */
(() => {
  "use strict";
  const KEY = "mt-studyflow-theme";
  const root = document.documentElement;
  const meta = document.querySelector('meta[name="theme-color"]');
  let theme = root.classList.contains("dark") ? "dark" : "light";
  const icon = document.getElementById("themeToggleIcon");
  const label = document.getElementById("themeToggleLabel");
  const button = document.getElementById("themeToggle");

  function apply(value) {
    theme = value === "dark" ? "dark" : "light";
    root.classList.toggle("dark", theme === "dark");
    root.dataset.theme = theme;
    if (meta) meta.content = theme === "dark" ? "#263B52" : "#F5F7FB";
    if (button) {
      button.setAttribute("aria-pressed", String(theme === "dark"));
      button.setAttribute("aria-label", theme === "dark" ? "เปลี่ยนเป็น Light Mode" : "เปลี่ยนเป็น Dark Mode");
    }
    if (icon) icon.textContent = theme === "dark" ? "☀" : "☾";
    if (label) label.textContent = theme === "dark" ? "Light mode" : "Dark mode";
  }

  try { apply(localStorage.getItem(KEY) === "dark" ? "dark" : "light"); }
  catch (_) { apply(theme); }

  if (button) button.addEventListener("click", () => {
    apply(theme === "dark" ? "light" : "dark");
    try { localStorage.setItem(KEY, theme); } catch (_) {}
  });
})();
