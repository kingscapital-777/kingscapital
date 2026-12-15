// Origin check and a best-effort per-IP limit shared by the access endpoints.
const ALLOWED_ORIGINS = ["https://investmentexample.vercel.app", "https://www.thewealthorienteer.com", "https://thewealthorienteer.com"];
const MAX_PER_HOUR = 15;
const WINDOW_MS = 60 * 60 * 1000;
const hits = new Map(); // in memory: each serverless instance keeps its own count

// Email addresses that may not request codes, enter codes, or use an existing session.
// Add addresses in lowercase. Changes take effect on the next deployment.
export const BLOCKED_EMAILS = [];

export function isBlocked(email) {
  return BLOCKED_EMAILS.includes(String(email || "").trim().toLowerCase());
}

export function originAllowed(origin) {
  if (!origin) return false;
  let url;
  try { url = new URL(origin); } catch { return false; }
  if (url.protocol !== "https:") return false;
  if (ALLOWED_ORIGINS.includes(origin)) return true;
  return url.hostname === "claude.ai" || url.hostname.endsWith(".claude.ai") || url.hostname.endsWith(".claudeusercontent.com");
}

export function clientIp(req) {
  return String(req.headers["x-forwarded-for"] || req.socket?.remoteAddress || "unknown").split(",")[0].trim();
}

export function overLimit(ip) {
  const now = Date.now();
  if (hits.size > 10000) hits.clear();
  const recent = (hits.get(ip) || []).filter((t) => now - t < WINDOW_MS);
  const limited = recent.length >= MAX_PER_HOUR;
  if (!limited) recent.push(now);
  hits.set(ip, recent);
  return limited;
}

// Sets CORS headers for allowed origins. Returns true when the request may proceed.
export function cors(req, res) {
  const origin = req.headers.origin;
  const allowed = originAllowed(origin);
  if (allowed) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");
    res.setHeader("Vary", "Origin");
  }
  return allowed;
}
