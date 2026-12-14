// Serves the calculator only to visitors with a valid session; everyone else sees the sign-in step.
import fs from "node:fs";
import path from "node:path";
import { hasSession } from "../lib/auth.js";
import { GATE_HTML } from "../lib/gate-page.js";

export default function handler(req, res) {
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("X-Robots-Tag", "noindex");
  if (!hasSession(req)) return res.status(200).send(GATE_HTML);
  const html = fs.readFileSync(path.join(process.cwd(), "protected", "sale-proceeds-calculator.html"), "utf8");
  return res.status(200).send(html);
}
