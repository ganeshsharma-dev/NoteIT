const crypto = require("crypto");
const Session = require("../models/session");
const User = require("../models/user");
const { errorResponse } = require("../utils/apiResponse");

const COOKIE_NAME = "noteit_session";
const SESSION_MS = 30 * 24 * 60 * 60 * 1000;

const sha256 = (value) => crypto.createHash("sha256").update(value).digest("hex");
const newToken = () => crypto.randomBytes(32).toString("base64url");

function cookieOptions(req) {
  return {
    httpOnly: true,
    sameSite: "lax",
    secure: req.secure || process.env.NODE_ENV === "production",
    path: "/",
  };
}

function readCookie(req, name) {
  for (const part of (req.headers.cookie || "").split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) return rest.join("=");
  }
  return null;
}

// Web pages send the HttpOnly cookie; native clients send "Authorization: Bearer <token>".
function readToken(req) {
  const header = req.headers.authorization || "";
  if (header.startsWith("Bearer ")) return { token: header.slice(7).trim(), fromCookie: false };
  return { token: readCookie(req, COOKIE_NAME), fromCookie: true };
}

async function createSession(req, res, userId) {
  const token = newToken();
  await Session.create({ tokenHash: sha256(token), userId, expiresAt: new Date(Date.now() + SESSION_MS) });
  res.cookie(COOKIE_NAME, token, { ...cookieOptions(req), maxAge: SESSION_MS });
  return token;
}

async function destroySession(req, res) {
  const { token } = readToken(req);
  if (token) await Session.deleteOne({ tokenHash: sha256(token) });
  res.clearCookie(COOKIE_NAME, cookieOptions(req));
}

// A browser request that changes data and relies on the cookie must come from this site.
function isForeignOrigin(req) {
  const origin = req.headers.origin;
  if (!origin || ["GET", "HEAD", "OPTIONS"].includes(req.method)) return false;
  if ((req.app.get("corsOrigins") || []).includes(origin)) return false;
  try {
    return new URL(origin).host !== req.headers.host;
  } catch {
    return true;
  }
}

async function requireAuth(req, res, next) {
  try {
    const { token, fromCookie } = readToken(req);
    if (!token) return errorResponse(res, "Please log in", 401);
    if (fromCookie && isForeignOrigin(req)) return errorResponse(res, "Cross-site request refused", 403);

    const session = await Session.findOne({ tokenHash: sha256(token), expiresAt: { $gt: new Date() } });
    const user = session && (await User.findById(session.userId));
    if (!user) return errorResponse(res, "Please log in", 401);

    req.user = user;
    req.userId = user._id.toString();
    req.tokenHash = session.tokenHash;
    next();
  } catch (err) {
    next(err);
  }
}

// Older clients still put the user id in the URL. It must match the logged-in user.
function sameUser(req, res, next, value) {
  if (value !== req.userId) return errorResponse(res, "You don't have permission to do that", 403);
  next();
}

module.exports = { requireAuth, createSession, destroySession, sameUser, sha256, newToken };
