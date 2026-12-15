// Step 1: takes name and email, emails an 8-digit code, and returns a signed challenge token.
import { cors, clientIp, overLimit, isBlocked } from "../lib/guard.js";
import { newChallenge } from "../lib/auth.js";
import { sendEmail } from "../lib/mail.js";

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

export default async function handler(req, res) {
  const allowed = cors(req, res);
  if (req.method === "OPTIONS") return allowed ? res.status(204).end() : res.status(403).json({ ok: false, error: "Forbidden" });
  if (req.method !== "POST") return res.status(405).json({ ok: false, error: "Method not allowed" });
  if (!allowed) return res.status(403).json({ ok: false, error: "Forbidden" });

  const body = req.body && typeof req.body === "object" ? req.body : {};
  const name = String(body.name || "").trim().slice(0, 200);
  const email = String(body.email || "").trim().slice(0, 200);
  if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ ok: false, error: "Enter your name and a valid email address." });
  }
  if (isBlocked(email)) {
    return res.status(403).json({ ok: false, error: "This email address cannot be used to access this page." });
  }
  if (overLimit(clientIp(req))) {
    return res.status(429).json({ ok: false, error: "Too many requests. Please try again later." });
  }

  let challenge;
  try {
    challenge = newChallenge(email, name);
  } catch {
    return res.status(500).json({ ok: false, error: "Access is not configured." });
  }

  const sent = await sendEmail({
    to: email,
    subject: "Your access code",
    html: `<p>Your access code is <strong>${esc(challenge.code.slice(0, 3))}-${esc(challenge.code.slice(3))}</strong>.</p><p>It expires in 10 minutes. If you did not request it, you can ignore this email.</p>`,
  });
  if (!sent) return res.status(502).json({ ok: false, error: "The code could not be emailed. Please try again." });

  return res.status(200).json({ ok: true, token: challenge.token });
}
