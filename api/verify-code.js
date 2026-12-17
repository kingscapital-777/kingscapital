// Step 2: checks the code against the challenge token. On success, sets a 12-hour session cookie
// and emails the owner the new contact, as the old form did.
import { cors, clientIp, overLimit, isBlocked } from "../lib/guard.js";
import { checkChallenge, sessionCookie } from "../lib/auth.js";
import { sendEmail } from "../lib/mail.js";
import { logSignIn } from "../lib/log.js";

const OWNER_EMAIL = "jesse.paul.reyes@gmail.com";
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

export default async function handler(req, res) {
  const allowed = cors(req, res);
  if (req.method === "OPTIONS") return allowed ? res.status(204).end() : res.status(403).json({ ok: false, error: "Forbidden" });
  if (req.method !== "POST") return res.status(405).json({ ok: false, error: "Method not allowed" });
  if (!allowed) return res.status(403).json({ ok: false, error: "Forbidden" });

  const body = req.body && typeof req.body === "object" ? req.body : {};
  const token = typeof body.token === "string" ? body.token.slice(0, 2000) : "";
  const code = String(body.code || "").trim().slice(0, 20);
  if (overLimit(clientIp(req))) {
    return res.status(429).json({ ok: false, error: "Too many attempts. Please try again later." });
  }

  let p;
  try {
    p = checkChallenge(token, code);
  } catch {
    return res.status(500).json({ ok: false, error: "Access is not configured." });
  }
  if (!p) return res.status(401).json({ ok: false, error: "That code is incorrect or has expired." });
  if (isBlocked(p.e)) return res.status(403).json({ ok: false, error: "This email address cannot be used to access this page." });

  res.setHeader("Set-Cookie", sessionCookie(p.e));
  await Promise.all([logSignIn({ name: p.n, email: p.e }), sendEmail({
    to: OWNER_EMAIL,
    subject: "Investment Example",
    html: `<p><strong>Name:</strong> ${esc(p.n)}</p><p><strong>Email:</strong> ${esc(p.e)}</p>`,
  })]);
  return res.status(200).json({ ok: true });
}
