import crypto from "node:crypto";

const SESSION_FALLBACK_SECRET = crypto.randomBytes(32).toString("hex");

export function getSessionSecret(): string {
  const configured = String(process.env.ADMIN_SESSION_SECRET || "").trim();
  return configured || SESSION_FALLBACK_SECRET;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `scrypt$${salt}$${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  if (!password || !storedHash) return false;
  const parts = storedHash.split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt") {
    return false;
  }
  const [, salt, hexHash] = parts;
  try {
    const expected = Buffer.from(hexHash, "hex");
    const actual = crypto.scryptSync(password, salt, 64);
    if (expected.length !== actual.length) return false;
    return crypto.timingSafeEqual(expected, actual);
  } catch {
    return false;
  }
}

export function generateSessionToken(): { tokenId: string; rawToken: string } {
  const tokenId = crypto.randomUUID();
  const payload = `${tokenId}.${crypto.randomBytes(24).toString("hex")}`;
  const sig = crypto
    .createHmac("sha256", getSessionSecret())
    .update(payload)
    .digest("hex");
  return {
    tokenId,
    rawToken: `${payload}.${sig}`,
  };
}

export function verifySessionTokenFormat(rawToken: string): string | null {
  if (!rawToken || typeof rawToken !== "string") return null;
  const parts = rawToken.split(".");
  if (parts.length !== 3) return null;
  const [tokenId, nonce, providedSig] = parts;
  if (!tokenId || !nonce || !providedSig) return null;
  const payload = `${tokenId}.${nonce}`;
  const expectedSig = crypto
    .createHmac("sha256", getSessionSecret())
    .update(payload)
    .digest("hex");
  try {
    const a = Buffer.from(providedSig, "hex");
    const b = Buffer.from(expectedSig, "hex");
    if (a.length !== b.length) return null;
    return crypto.timingSafeEqual(a, b) ? tokenId : null;
  } catch {
    return null;
  }
}
