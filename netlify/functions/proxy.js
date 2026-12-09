const PROXY_TIMEOUT_MS = 25000;

function getBackendBaseUrl() {
  const raw = String(
    process.env.BACKEND_API_URL || process.env.RENDER_API_URL || ""
  )
    .trim()
    .replace(/\/+$/, "");
  if (!/^https?:\/\/[^/\s]+/i.test(raw)) return "";
  return raw;
}

function rewriteSetCookieForSameOrigin(cookieHeader, isHttpsRequest) {
  let updated = String(cookieHeader || "")
    .replace(/;\s*Domain=[^;]+/gi, "")
    .replace(/;\s*Partitioned\b/gi, "")
    .replace(/;\s*SameSite=(?:None|Lax|Strict)/gi, "; SameSite=Lax");

  if (!/;\s*SameSite=/i.test(updated)) {
    updated += "; SameSite=Lax";
  }

  if (!isHttpsRequest) {
    updated = updated.replace(/;\s*Secure\b/gi, "");
  }

  return updated;
}

export default async (req) => {
  const backendBase = getBackendBaseUrl();
  if (!backendBase) {
    return new Response(
      JSON.stringify({
        error: "Backend proxy target (BACKEND_API_URL) is not configured.",
      }),
      {
        status: 503,
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          "Cache-Control": "no-store",
        },
      }
    );
  }

  const incomingUrl = new URL(req.url);
  let targetPath = incomingUrl.pathname;

  if (targetPath.startsWith("/.netlify/functions/proxy")) {
    targetPath = targetPath.slice("/.netlify/functions/proxy".length) || "/";
  }

  // Only allow /api/* and /uploads/* to pass through the proxy
  if (
    !targetPath.startsWith("/api/") &&
    targetPath !== "/api" &&
    !targetPath.startsWith("/uploads/")
  ) {
    return new Response(JSON.stringify({ error: "Not found." }), {
      status: 404,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
      },
    });
  }

  const targetUrl = `${backendBase}${targetPath}${incomingUrl.search}`;
  const isHttpsRequest =
    incomingUrl.protocol === "https:" ||
    String(req.headers.get("x-forwarded-proto") || "").toLowerCase() ===
      "https";

  const forwardHeaders = new Headers();
  const passthroughHeaderNames = [
    "accept",
    "authorization",
    "content-type",
    "cookie",
    "origin",
    "x-requested-with",
    "user-agent",
  ];
  for (const name of passthroughHeaderNames) {
    const val = req.headers.get(name);
    if (val) forwardHeaders.set(name, val);
  }
  forwardHeaders.set("x-forwarded-host", incomingUrl.host);
  forwardHeaders.set("x-forwarded-proto", isHttpsRequest ? "https" : "http");

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), PROXY_TIMEOUT_MS);

  try {
    const method = String(req.method || "GET").toUpperCase();
    const hasBody = method !== "GET" && method !== "HEAD" && method !== "OPTIONS";
    const bodyBuffer = hasBody ? await req.arrayBuffer() : undefined;

    const upstream = await fetch(targetUrl, {
      method,
      headers: forwardHeaders,
      body: hasBody && bodyBuffer && bodyBuffer.byteLength > 0 ? bodyBuffer : undefined,
      signal: controller.signal,
      redirect: "manual",
    });

    const responseHeaders = new Headers();
    const copyHeaderNames = [
      "content-type",
      "content-disposition",
      "cache-control",
      "etag",
      "last-modified",
    ];
    for (const name of copyHeaderNames) {
      const val = upstream.headers.get(name);
      if (val) responseHeaders.set(name, val);
    }

    if (!responseHeaders.has("cache-control")) {
      responseHeaders.set(
        "cache-control",
        targetPath.startsWith("/uploads/") ? "public, max-age=3600" : "no-store"
      );
    }

    const setCookies =
      typeof upstream.headers.getSetCookie === "function"
        ? upstream.headers.getSetCookie()
        : upstream.headers.get("set-cookie")
        ? [upstream.headers.get("set-cookie")]
        : [];

    for (const rawCookie of setCookies) {
      if (rawCookie) {
        responseHeaders.append(
          "set-cookie",
          rewriteSetCookieForSameOrigin(rawCookie, isHttpsRequest)
        );
      }
    }

    const payload = await upstream.arrayBuffer();
    return new Response(payload, {
      status: upstream.status,
      headers: responseHeaders,
    });
  } catch (err) {
    const isTimeout = controller.signal.aborted;
    console.error("NOVADENT proxy error:", err?.message || err);
    return new Response(
      JSON.stringify({
        error: isTimeout
          ? "Backend request timed out. Please try again."
          : "Unable to reach the NOVADENT backend server.",
      }),
      {
        status: isTimeout ? 504 : 502,
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          "Cache-Control": "no-store",
        },
      }
    );
  } finally {
    clearTimeout(timer);
  }
};
