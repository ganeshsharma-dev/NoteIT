const mongoose = require("mongoose");

const UserSchema = new mongoose.Schema({
  name: { type: String, required: true, unique: false },
  email: { type: String, required: true, unique: true },
  mobile: { type: Number, required: true, unique: true },
  password: { type: String, required: true },
  // Password reset: hash of the emailed token and when it stops working.
  resetTokenHash: { type: String, index: true, sparse: true },
  resetTokenExpires: { type: Date },
});

module.exports = mongoose.model("User", UserSchema);
