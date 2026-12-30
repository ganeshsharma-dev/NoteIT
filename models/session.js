const mongoose = require("mongoose");

// Only a SHA-256 hash of the session token is stored, never the token itself.
const SessionSchema = new mongoose.Schema({
  tokenHash: { type: String, required: true, unique: true },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
  // MongoDB removes the document once this time has passed.
  expiresAt: { type: Date, required: true, expires: 0 },
});

module.exports = mongoose.model("Session", SessionSchema);
