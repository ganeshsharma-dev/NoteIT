const { errorResponse } = require("../utils/apiResponse");

// Only the accounts listed in AGENT_ALLOWED_EMAILS may use the agent and its vault.
function requireAgentUser(req, res, next) {
  const allowed = (process.env.AGENT_ALLOWED_EMAILS || "").split(",").map((e) => e.trim().toLowerCase()).filter(Boolean);
  if (!allowed.includes(req.user.email.toLowerCase())) {
    return errorResponse(res, "The AI assistant is not enabled for this account", 403);
  }
  next();
}

module.exports = { requireAgentUser };
