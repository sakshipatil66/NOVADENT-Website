import { apiUrl } from "../../config/api";

let memoryToken = "";

export function setAuthToken(token) {
  memoryToken = token || "";
}

export function getAuthToken() {
  return memoryToken;
}

export async function apiRequest(path, options = {}) {
  const headers = {
    "X-Requested-With": "XMLHttpRequest",
    ...(options.headers || {}),
  };

  if (options.body && !(options.body instanceof FormData)) {
    headers["Content-Type"] = "application/json";
  }

  if (memoryToken) {
    headers.Authorization = `Bearer ${memoryToken}`;
  }

  const response = await fetch(apiUrl(path), {
    ...options,
    headers,
    credentials: "include",
    body:
      options.body && typeof options.body !== "string" && !(options.body instanceof FormData)
        ? JSON.stringify(options.body)
        : options.body,
  });

  if (response.status === 204) return null;

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const err = new Error(data.error || data.message || "Request failed.");
    err.status = response.status;
    err.data = data;
    throw err;
  }
  return data;
}

export async function downloadCsv(path, filename) {
  const headers = {
    "X-Requested-With": "XMLHttpRequest",
  };
  if (memoryToken) {
    headers.Authorization = `Bearer ${memoryToken}`;
  }

  const response = await fetch(apiUrl(path), {
    headers,
    credentials: "include",
  });

  if (!response.ok) {
    throw new Error("Unable to export CSV right now.");
  }

  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
