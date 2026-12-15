// Stateless access codes and sessions. Nothing is stored: every code and session is an HMAC-signed
// token built from SESSION_SECRET, so the server can verify them without a database.
import crypto from "node:crypto";
import { isBlocked } from "./guard.js";

export const CODE_TTL_MS = 10 * 60 * 1000;
export const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
export const COOKIE = "sp_session";

function secret() {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 32) throw new Error("SESSION_SECRET is not configured");
  return s;
}

const mac = (data) => crypto.createHmac("sha256", secret()).update(data).digest("base64url");

function safeEqual(a, b) {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

function signPayload(prefix, obj) {
  const body = Buffer.from(JSON.stringify(obj)).toString("base64url");
  return `${body}.${mac(`${prefix}|${body}`)}`;
}

function readPayload(prefix, token) {
  if (typeof token !== "string") return null;
  const i = token.lastIndexOf(".");
  if (i < 0) return null;
  const body = token.slice(0, i);
  if (!safeEqual(token.slice(i + 1), mac(`${prefix}|${body}`))) return null;
  try {
    return JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
  } catch {
    return null;
  }
}

// 6 digits from an HMAC over the email, expiry and a random salt. The salt is inside the token
// (which the browser holds), but the code itself is only derivable with the secret.
function codeFor(email, exp, salt) {
  const h = crypto.createHmac("sha256", secret()).update(`code|${email}|${exp}|${salt}`).digest();
  return String(h.readUInt32BE(0) % 1000000).padStart(6, "0");
}

export function newChallenge(email, name) {
  const exp = Date.now() + CODE_TTL_MS;
  const salt = crypto.randomBytes(16).toString("base64url");
  return {
    token: signPayload("chal", { e: email, n: name, exp, s: salt }),
    code: codeFor(email, exp, salt),
  };
}

// Returns the challenge's details if the code matches and has not expired, otherwise null.
export function checkChallenge(token, code) {
  const p = readPayload("chal", token);
  if (!p || typeof p.exp !== "number" || Date.now() > p.exp) return null;
  const entered = String(code || "").replace(/[\s-]/g, "");
  return safeEqual(codeFor(p.e, p.exp, p.s), entered) ? p : null;
}

export function sessionCookie(email) {
  const value = signPayload("sess", { e: email, exp: Date.now() + SESSION_TTL_MS });
  return `${COOKIE}=${value}; Max-Age=${SESSION_TTL_MS / 1000}; Path=/; HttpOnly; Secure; SameSite=Lax`;
}

export function hasSession(req) {
  try {
    const part = (req.headers.cookie || "").split(/;\s*/).find((c) => c.startsWith(`${COOKIE}=`));
    if (!part) return false;
    const p = readPayload("sess", decodeURIComponent(part.slice(COOKIE.length + 1)));
    return !!p && typeof p.exp === "number" && Date.now() < p.exp && !isBlocked(p.e);
  } catch {
    return false;
  }
}
