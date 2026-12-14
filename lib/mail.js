// Sends email through Resend. Requires RESEND_API_KEY; RESEND_FROM sets the sender address.
// Until a domain is verified in Resend, the default sender only delivers to the Resend account owner.
export async function sendEmail({ to, subject, html }) {
  const key = process.env.RESEND_API_KEY;
  if (!key) return false;
  const from = process.env.RESEND_FROM || "Investment Example <onboarding@resend.dev>";
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from, to: Array.isArray(to) ? to : [to], subject, html }),
  });
  return r.ok;
}
