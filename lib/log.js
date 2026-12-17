// Sends each successful sign-in to a Google Sheet through an Apps Script web app.
// Requires LOG_WEBHOOK_URL (the web app URL) and LOG_SECRET (the same secret set in the script).
export async function logSignIn({ name, email }) {
  const url = process.env.LOG_WEBHOOK_URL;
  const secret = process.env.LOG_SECRET;
  if (!url || !secret) return false;
  try {
    const r = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ secret, timestamp: new Date().toISOString(), name, email }),
    });
    return r.ok;
  } catch {
    return false;
  }
}
