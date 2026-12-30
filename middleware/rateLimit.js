const { rateLimit, ipKeyGenerator } = require("express-rate-limit");

const TOO_MANY = "Too many attempts. Please wait a few minutes and try again.";

function limiter({ minutes, limit, ...options }) {
  return rateLimit({
    windowMs: minutes * 60 * 1000,
    limit,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    handler: (req, res) => res.status(429).json({ status: "error", message: TOO_MANY }),
    ...options,
  });
}

module.exports = {
  // Login counts failed attempts only, per address and per account.
  loginByIp: limiter({ minutes: 15, limit: 30, skipSuccessfulRequests: true }),
  loginByAccount: limiter({
    minutes: 15,
    limit: 8,
    skipSuccessfulRequests: true,
    keyGenerator: (req) => `${ipKeyGenerator(req.ip)}|${String(req.body.identifier).toLowerCase().slice(0, 254)}`,
  }),
  register: limiter({ minutes: 60, limit: 10 }),
  forgotPassword: limiter({ minutes: 60, limit: 5 }),
  resetPassword: limiter({ minutes: 15, limit: 10 }),
  // Endpoints that check the current password.
  passwordCheck: limiter({ minutes: 15, limit: 10, skipSuccessfulRequests: true }),
  share: limiter({ minutes: 15, limit: 30 }),
  support: limiter({ minutes: 60, limit: 10 }),
};
