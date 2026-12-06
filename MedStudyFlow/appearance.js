/* MT StudyFlow Appearance
 * Theme and typography preferences are presentation-only, stored locally,
 * and never written to Supabase or shared through Cloud Sync.
 */
(() => {
  "use strict";

  const STORAGE_KEY = "mt-studyflow-theme";
  const FONT_STORAGE_KEY = "mt-studyflow-font";
  const VALID_THEMES = new Set(["light", "dark", "system"]);
  const VALID_FONTS = new Set(["ibm", "prompt", "sarabun"]);
  const root = document.documentElement;
  const meta = document.querySelector('meta[name="theme-color"]');
  const media = typeof window.matchMedia === "function"
    ? window.matchMedia("(prefers-color-scheme: dark)")
    : null;

  let preference = "system";
  let fontPreference = "ibm";
  let resolvedTheme = "light";

  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (VALID_THEMES.has(saved)) preference = saved;
    else {
      const legacy = localStorage.getItem("mt-studyflow-theme-mode");
      if (VALID_THEMES.has(legacy)) preference = legacy;
    }
    const savedFont = localStorage.getItem(FONT_STORAGE_KEY);
    if (VALID_FONTS.has(savedFont)) fontPreference = savedFont;
  } catch (error) {
    console.warn("Appearance preferences are unavailable in this browser:", error);
  }

  function resolveTheme(value = preference) {
    if (value === "system") return media?.matches ? "dark" : "light";
    return value === "dark" ? "dark" : "light";
  }

  function applyFontPreference() {
    root.dataset.fontPreset = fontPreference;
  }

  function updateAppearanceControls() {
    const button = document.getElementById("themeToggle");
    const icon = document.getElementById("themeToggleIcon");
    const label = document.getElementById("themeToggleLabel");
    if (button) {
      const nextTheme = resolvedTheme === "dark" ? "light" : "dark";
      button.setAttribute("aria-pressed", String(resolvedTheme === "dark"));
      button.setAttribute("aria-label", `เปลี่ยนเป็น ${nextTheme === "dark" ? "Dark" : "Light"} Mode`);
      button.title = `สลับเป็น ${nextTheme === "dark" ? "Dark" : "Light"} Mode`;
    }
    if (icon) icon.textContent = resolvedTheme === "dark" ? "☀" : "☾";
    if (label) label.textContent = resolvedTheme === "dark" ? "Light mode" : "Dark mode";

    const selector = document.getElementById("appearancePreference");
    if (selector && selector.value !== preference) selector.value = preference;
    const fontSelector = document.getElementById("fontPreference");
    if (fontSelector && fontSelector.value !== fontPreference) fontSelector.value = fontPreference;

    const description = document.getElementById("appearanceCurrentMode");
    if (description) {
      const modeLabel = resolvedTheme === "dark" ? "Dark Mode" : "Light Mode";
      const source = preference === "system" ? "ตามการตั้งค่าของอุปกรณ์" : "ตามค่าที่เลือกไว้";
      const nextDescription = `กำลังใช้ ${modeLabel} · ${source}`;
      if (description.textContent !== nextDescription) description.textContent = nextDescription;
    }
  }

  function applyResolvedTheme() {
    resolvedTheme = resolveTheme();
    root.classList.toggle("dark", resolvedTheme === "dark");
    root.classList.toggle("light", resolvedTheme === "light");
    root.dataset.theme = resolvedTheme;
    if (meta) meta.content = resolvedTheme === "dark" ? "#101827" : "#F5F6FC";
    applyFontPreference();
    updateAppearanceControls();
  }

  function setPreference(value) {
    if (!VALID_THEMES.has(value)) return false;
    preference = value;
    try {
      localStorage.setItem(STORAGE_KEY, preference);
    } catch (error) {
      console.warn("Could not save appearance preference:", error);
    }
    applyResolvedTheme();
    return true;
  }

  function setFontPreference(value) {
    if (!VALID_FONTS.has(value)) return false;
    fontPreference = value;
    try {
      localStorage.setItem(FONT_STORAGE_KEY, fontPreference);
    } catch (error) {
      console.warn("Could not save template font preference:", error);
    }
    applyFontPreference();
    updateAppearanceControls();
    return true;
  }

  window.MedStudyFlowAppearance = Object.freeze({
    getPreference: () => preference,
    getResolvedTheme: () => resolvedTheme,
    setPreference,
    getFontPreference: () => fontPreference,
    setFontPreference
  });

  applyResolvedTheme();

  const toggle = document.getElementById("themeToggle");
  toggle?.addEventListener("click", () => {
    setPreference(resolvedTheme === "dark" ? "light" : "dark");
  });

  // Settings is rendered dynamically; keep theme and font controls delegated.
  document.addEventListener("change", (event) => {
    if (event.target?.id === "appearancePreference") {
      setPreference(event.target.value);
    } else if (event.target?.id === "fontPreference") {
      setFontPreference(event.target.value);
    }
  });

  const handleSystemChange = () => {
    if (preference === "system") applyResolvedTheme();
  };
  if (media?.addEventListener) media.addEventListener("change", handleSystemChange);
  else if (media?.addListener) media.addListener(handleSystemChange);

  // The selector is mounted dynamically when Settings is opened.
  const page = document.getElementById("pageContent");
  if (page && typeof MutationObserver !== "undefined") {
    let lastAppearanceSelector = null;
    const observer = new MutationObserver(() => {
      const selector = page.querySelector("#appearancePreference");
      if (!selector) {
        lastAppearanceSelector = null;
        return;
      }
      if (selector !== lastAppearanceSelector) {
        lastAppearanceSelector = selector;
        updateAppearanceControls();
      }
    });
    observer.observe(page, { childList: true, subtree: true });
  }
})();
