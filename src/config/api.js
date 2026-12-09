const RAW_BASE_URL = String(import.meta.env.VITE_API_BASE_URL || "")
  .trim()
  .replace(/\/+$/, "");

function isLoopbackUrl(url) {
  return /^https?:\/\/(localhost|127\.0\.0\.1|0\.0\.0\.0)(:\d+)?(\/|$)/i.test(
    String(url || "").trim()
  );
}

export function getApiBaseUrl() {
  if (!RAW_BASE_URL) return "";

  if (import.meta.env.PROD) {
    if (isLoopbackUrl(RAW_BASE_URL)) {
      return "";
    }
    if (typeof window !== "undefined") {
      try {
        const parsed = new URL(RAW_BASE_URL);
        if (parsed.origin !== window.location.origin) {
          return "";
        }
      } catch {
        return "";
      }
    }
  }

  return RAW_BASE_URL;
}

export function apiUrl(path) {
  const baseUrl = getApiBaseUrl();
  const target = String(path || "");
  if (!target) return baseUrl || "/";
  if (/^https?:\/\//i.test(target)) return target;
  const normalized = target.startsWith("/") ? target : `/${target}`;
  return baseUrl ? `${baseUrl}${normalized}` : normalized;
}

export function assetUrl(path) {
  const target = String(path || "");
  if (!target) return target;
  if (/^https?:\/\//i.test(target)) return target;
  if (target.startsWith("/uploads/")) {
    return apiUrl(target);
  }
  return target;
}
