/* MT StudyFlow appearance controller.
   Loads the supplied FC Vision Rounded WOFF2 from same-origin, cacheable chunks. */
(() => {
  "use strict";
  const KEY = "mt-studyflow-theme";
  const FONT_PARTS = [
    "./assets/fonts/fc-vision-rounded.part-01.bin",
    "./assets/fonts/fc-vision-rounded.part-02.bin",
    "./assets/fonts/fc-vision-rounded.part-03.bin",
    "./assets/fonts/fc-vision-rounded.part-04.bin",
    "./assets/fonts/fc-vision-rounded.part-05.bin",
    "./assets/fonts/fc-vision-rounded.part-06.bin",
    "./assets/fonts/fc-vision-rounded.part-07.bin",
    "./assets/fonts/fc-vision-rounded.part-08.bin"
  ];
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

  async function loadDisplayFont() {
    if (!("FontFace" in window) || !document.fonts) return;
    try {
      const responses = await Promise.all(
        FONT_PARTS.map((url) => fetch(url, { cache: "force-cache" }))
      );
      if (responses.some((response) => !response.ok)) {
        throw new Error("A FC Vision Rounded font segment could not be loaded.");
      }

      const buffers = await Promise.all(responses.map((response) => response.arrayBuffer()));
      const totalBytes = buffers.reduce((sum, buffer) => sum + buffer.byteLength, 0);
      const joined = new Uint8Array(totalBytes);
      let offset = 0;
      for (const buffer of buffers) {
        joined.set(new Uint8Array(buffer), offset);
        offset += buffer.byteLength;
      }

      const fontUrl = URL.createObjectURL(new Blob([joined], { type: "font/woff2" }));
      const fontFace = new FontFace(
        "FC Vision Rounded",
        'url("' + fontUrl + '")',
        { style: "normal", weight: "100 900" }
      );
      await fontFace.load();
      document.fonts.add(fontFace);
      await document.fonts.ready;
      root.classList.add("font-ready");
      window.__mtStudyFlowFontUrl = fontUrl;
    } catch (error) {
      root.classList.add("font-fallback");
      console.warn("FC Vision Rounded could not be loaded; using the configured fallback.", error);
    }
  }

  loadDisplayFont();
})();
