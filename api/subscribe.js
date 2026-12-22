// Newsletter sign-up: emails the submitted address to the owner through Resend.
// Only accepts requests from this site and claude.ai, and limits each IP address to 15 sign-ups per hour.
import { cors, clientIp, overLimit } from "../lib/guard.js";
import { sendEmail } from "../lib/mail.js";

const OWNER_EMAIL = "jesse.paul.reyes@gmail.com";
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

export default async function handler(req, res) {
  const allowed = cors(req, res);
  if (req.method === "OPTIONS") return allowed ? res.status(204).end() : res.status(403).json({ ok: false, error: "Forbidden" });
  if (req.method !== "POST") return res.status(405).json({ ok: false, error: "Method not allowed" });
  if (!allowed) return res.status(403).json({ ok: false, error: "Forbidden" });

  const body = req.body && typeof req.body === "object" ? req.body : {};
  const email = String(body.email || "").trim().slice(0, 200);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ ok: false, error: "Enter a valid email address." });
  }
  if (overLimit(clientIp(req))) {
    return res.status(429).json({ ok: false, error: "Too many requests. Please try again later." });
  }

  const sent = await sendEmail({
    to: OWNER_EMAIL,
    subject: "The Wealth Orienteer Subscriber",
    html: `<p>${esc(email)}</p>`,
  });
  if (!sent) return res.status(502).json({ ok: false, error: "Subscription could not be submitted. Please try again." });
  return res.status(200).json({ ok: true });
}
