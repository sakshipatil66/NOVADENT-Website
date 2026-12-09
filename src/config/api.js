const RAW_BASE_URL = String(import.meta.env.VITE_API_BASE_URL || "")
  .trim()
  .replace(/\/+$/, "");

export function getApiBaseUrl() {
  return RAW_BASE_URL;
}

export function apiUrl(path) {
  const target = String(path || "");
  if (!target) return RAW_BASE_URL || "/";
  if (/^https?:\/\//i.test(target)) return target;
  const normalized = target.startsWith("/") ? target : `/${target}`;
  return RAW_BASE_URL ? `${RAW_BASE_URL}${normalized}` : normalized;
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
