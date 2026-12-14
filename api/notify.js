// Sends a notification email to the owner via Resend when the page form is submitted.
// Requires the RESEND_API_KEY environment variable set in Vercel.
// Only accepts requests from this site and claude.ai, and limits each IP address to 15 sends per hour.
const OWNER_EMAIL = "jesse.paul.reyes@gmail.com";
const ALLOWED_ORIGINS = ["https://investmentexample.vercel.app", "https://www.thewealthorienteer.com", "https://thewealthorienteer.com"];
const MAX_PER_HOUR = 15;
const WINDOW_MS = 60 * 60 * 1000;

// Best-effort limit: this lives in memory, so each serverless instance keeps its own count.
const hits = new Map();

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

function originAllowed(origin) {
  if (!origin) return false;
  let url;
  try { url = new URL(origin); } catch { return false; }
  if (url.protocol !== "https:") return false;
  if (ALLOWED_ORIGINS.includes(origin)) return true;
  return url.hostname === "claude.ai" || url.hostname.endsWith(".claude.ai") || url.hostname.endsWith(".claudeusercontent.com");
}

function overLimit(ip) {
  const now = Date.now();
  if (hits.size > 10000) hits.clear();
  const recent = (hits.get(ip) || []).filter((t) => now - t < WINDOW_MS);
  if (recent.length >= MAX_PER_HOUR) {
    hits.set(ip, recent);
    return true;
  }
  recent.push(now);
  hits.set(ip, recent);
  return false;
}

export default async function handler(req, res) {
  const origin = req.headers.origin;
  const allowed = originAllowed(origin);
  if (allowed) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");
    res.setHeader("Vary", "Origin");
  }
  if (req.method === "OPTIONS") return allowed ? res.status(204).end() : res.status(403).json({ ok: false, error: "Forbidden" });
  if (req.method !== "POST") return res.status(405).json({ ok: false, error: "Method not allowed" });
  if (!allowed) return res.status(403).json({ ok: false, error: "Forbidden" });

  const key = process.env.RESEND_API_KEY;
  if (!key) return res.status(500).json({ ok: false, error: "Email is not configured" });

  const body = req.body && typeof req.body === "object" ? req.body : {};
  const name = String(body.name || "").trim().slice(0, 200);
  const email = String(body.email || "").trim().slice(0, 200);
  if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ ok: false, error: "Name and a valid email are required" });
  }

  const ip = String(req.headers["x-forwarded-for"] || req.socket?.remoteAddress || "unknown").split(",")[0].trim();
  if (overLimit(ip)) {
    return res.status(429).json({ ok: false, error: "Too many requests. Please try again later." });
  }

  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: "New Form Fill <onboarding@resend.dev>",
      to: [OWNER_EMAIL],
      subject: "Investment Example",
      html: `<p><strong>Name:</strong> ${esc(name)}</p><p><strong>Email:</strong> ${esc(email)}</p>`,
    }),
  });

  if (!r.ok) return res.status(502).json({ ok: false, error: "Email could not be sent" });
  return res.status(200).json({ ok: true });
}
