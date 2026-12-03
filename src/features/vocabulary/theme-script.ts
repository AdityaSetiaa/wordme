export const storageKey = "wordme:local:v1";

export const themeScript = `try {
  const theme = JSON.parse(localStorage.getItem("${storageKey}") || "{}").theme;
  if (theme === "light" || theme === "dark") document.documentElement.dataset.theme = theme;
} catch {}`;
