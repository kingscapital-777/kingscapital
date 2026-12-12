// Sends a notification email to the owner via Resend when the page form is submitted.
// Requires the RESEND_API_KEY environment variable set in Vercel.
const OWNER_EMAIL = "jesse.paul.reyes@gmail.com";

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ ok: false, error: "Method not allowed" });

  const key = process.env.RESEND_API_KEY;
  if (!key) return res.status(500).json({ ok: false, error: "Email is not configured" });

  const body = req.body && typeof req.body === "object" ? req.body : {};
  const name = String(body.name || "").trim().slice(0, 200);
  const email = String(body.email || "").trim().slice(0, 200);
  if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ ok: false, error: "Name and a valid email are required" });
  }

  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: "Sale Proceeds Page <onboarding@resend.dev>",
      to: [OWNER_EMAIL],
      subject: "New visitor on Preserving and Growing Your Sale Proceeds",
      html: `<p><strong>Name:</strong> ${esc(name)}</p><p><strong>Email:</strong> ${esc(email)}</p>`,
    }),
  });

  if (!r.ok) return res.status(502).json({ ok: false, error: "Email could not be sent" });
  return res.status(200).json({ ok: true });
}
