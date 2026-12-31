const express = require("express");
const router = express.Router();
const bcrypt = require("bcryptjs");
const User = require("../models/user");
const Support = require("../models/support");
const Session = require("../models/session");
const Note = require("../models/note");
const SharedNote = require("../models/sharedNotes");
const Credential = require("../models/credential");
const ChatMessage = require("../models/chatMessage");
const limits = require("../middleware/rateLimit");
const v = require("../middleware/validate");
const { requireAuth, createSession, destroySession, sha256, newToken } = require("../middleware/session");
const { sendPasswordReset } = require("../services/mailer");
const { successResponse, errorResponse } = require("../utils/apiResponse");

const RESET_MINUTES = 30;
const BAD_LINK = "This reset link is invalid or has expired";
// Compared against when no account matches, so both cases take about the same time.
const DUMMY_HASH = bcrypt.hashSync("no-such-account", 10);

const profile = (user) => ({ id: user._id, name: user.name, email: user.email, mobile: user.mobile });

// Logs the reason without request data and answers without internal details.
const handle = (label, fn) => async (req, res) => {
  try {
    await fn(req, res);
  } catch (error) {
    if (error.code === 11000) {
      const field = Object.keys(error.keyPattern)[0];
      const message = field === "email" ? "Email already registered"
        : field === "mobile" ? "Mobile number already registered" : "Duplicate value";
      return errorResponse(res, message, 400, field);
    }
    console.error(`${label}:`, error.message);
    errorResponse(res, "Something went wrong. Please try again.", 500);
  }
};

router.post("/register", limits.register, handle("Registration error", async (req, res) => {
  const name = v.text(req.body.name, 100);
  const email = v.email(req.body.email);
  const mobile = v.mobile(req.body.mobile);
  const password = v.newPassword(req.body.password);

  if (!name) return errorResponse(res, "Name is required", 400, "name");
  if (!email) return errorResponse(res, "Invalid email address", 400, "email");
  if (!mobile) return errorResponse(res, "Invalid mobile number", 400, "mobile");
  if (!password) return errorResponse(res, v.PASSWORD_RULE, 400, "password");

  const user = await User.create({ name, email, mobile: Number(mobile), password: await bcrypt.hash(password, 10) });

  return successResponse(res, "User registered successfully!",
    { name: user.name, email: user.email, mobile: user.mobile }, 201);
}));

router.post("/login", limits.loginByIp, limits.loginByAccount, handle("Login error", async (req, res) => {
  const identifier = v.text(req.body.identifier, 254);
  const password = v.password(req.body.password);
  if (!identifier || !password) return errorResponse(res, "Email/Mobile and Password are required", 400);

  const query = /^\d+$/.test(identifier) ? { mobile: Number(identifier) } : { email: identifier };
  const user = await User.findOne(query);
  const isMatch = await bcrypt.compare(password, user ? user.password : DUMMY_HASH);
  if (!user || !isMatch) return errorResponse(res, "Invalid credentials", 400);

  const token = await createSession(req, res, user._id);
  return successResponse(res, "Login successful", { ...profile(user), token });
}));

router.post("/logout", handle("Logout error", async (req, res) => {
  await destroySession(req, res);
  return successResponse(res, "Logged out");
}));

async function issueResetLink(email, appUrl) {
  const user = await User.findOne({ email });
  if (!user) return;

  const token = newToken();
  user.resetTokenHash = sha256(token);
  user.resetTokenExpires = new Date(Date.now() + RESET_MINUTES * 60 * 1000);
  await user.save();

  // The token sits after "#", so it is never sent to the server or written to access logs.
  await sendPasswordReset(user.email, user.name, `${appUrl}/reset-password.html#token=${token}`, RESET_MINUTES);
}

router.post("/forgot-password", limits.forgotPassword, handle("Forgot password error", async (req, res) => {
  const email = v.email(req.body.email);
  if (!email) return errorResponse(res, "A valid email is required", 400);

  // Built from configuration only. A link built from the Host header could point anywhere.
  const appUrl = (process.env.APP_URL || "").replace(/\/+$/, "");
  if (!appUrl || !process.env.EMAIL_USER || !process.env.EMAIL_PASS) {
    console.error("Password reset is not configured: set APP_URL, EMAIL_USER and EMAIL_PASS");
    return errorResponse(res, "Password reset is not available right now", 503);
  }

  // Not awaited: the answer and its timing are the same whether or not the account exists.
  issueResetLink(email, appUrl).catch((err) => console.error("Password reset email failed:", err.message));

  return successResponse(res, "If an account exists for this email, a reset link has been sent.");
}));

router.post("/reset-password", limits.resetPassword, handle("Reset password error", async (req, res) => {
  const token = v.text(req.body.token, 100);
  const password = v.newPassword(req.body.password);
  if (!token) return errorResponse(res, BAD_LINK, 400);
  if (!password) return errorResponse(res, v.PASSWORD_RULE, 400, "password");

  // Matching and clearing the token in one operation makes the link single use.
  const user = await User.findOneAndUpdate(
    { resetTokenHash: sha256(token), resetTokenExpires: { $gt: new Date() } },
    { $set: { password: await bcrypt.hash(password, 10) }, $unset: { resetTokenHash: 1, resetTokenExpires: 1 } }
  );
  if (!user) return errorResponse(res, BAD_LINK, 400);

  await Session.deleteMany({ userId: user._id });
  return successResponse(res, "Password changed. You can now log in.");
}));

router.post("/change-password", requireAuth, limits.passwordCheck, handle("Change password error", async (req, res) => {
  const current = v.password(req.body.currentPassword);
  const next = v.newPassword(req.body.newPassword);
  if (!current) return errorResponse(res, "Current password is required", 400, "currentPassword");
  if (!next) return errorResponse(res, v.PASSWORD_RULE, 400, "newPassword");
  if (req.body.confirmPassword !== undefined && req.body.confirmPassword !== next) {
    return errorResponse(res, "Passwords do not match", 400, "confirmPassword");
  }
  if (!(await bcrypt.compare(current, req.user.password))) {
    return errorResponse(res, "Current password is incorrect", 400, "currentPassword");
  }

  req.user.password = await bcrypt.hash(next, 10);
  req.user.resetTokenHash = undefined;
  req.user.resetTokenExpires = undefined;
  await req.user.save();
  // Sign out every other device.
  await Session.deleteMany({ userId: req.userId, tokenHash: { $ne: req.tokenHash } });

  return successResponse(res, "Password changed successfully");
}));

// Email and mobile are login identifiers, and the email receives reset links, so changing
// either one needs the current password. A name change alone does not.
router.post("/update-profile", requireAuth, limits.passwordCheck, handle("Profile update error", async (req, res) => {
  const name = v.text(req.body.name, 100);
  const email = v.email(req.body.email);
  const mobile = v.mobile(req.body.mobile);
  if (!name || !email || !mobile) return errorResponse(res, "A name, valid email and mobile number are required", 400);

  if (email !== req.user.email || Number(mobile) !== req.user.mobile) {
    const password = v.password(req.body.currentPassword);
    if (!password) {
      return errorResponse(res, "Enter your current password to change your email or mobile number", 400, "currentPassword");
    }
    if (!(await bcrypt.compare(password, req.user.password))) {
      return errorResponse(res, "Current password is incorrect", 400, "currentPassword");
    }
    // A reset link already sent to the old address must stop working.
    req.user.resetTokenHash = undefined;
    req.user.resetTokenExpires = undefined;
  }

  req.user.name = name;
  req.user.email = email;
  req.user.mobile = Number(mobile);
  await req.user.save();

  return successResponse(res, "User Profile Updated Sucessfully", profile(req.user));
}));

router.post("/delete-account", requireAuth, limits.passwordCheck, handle("Delete account error", async (req, res) => {
  const password = v.password(req.body.password);
  if (!password) return errorResponse(res, "Password is required", 400, "password");
  if (!(await bcrypt.compare(password, req.user.password))) {
    return errorResponse(res, "Incorrect password", 400, "password");
  }

  const userId = req.user._id;
  const noteIds = await Note.find({ userId }).distinct("_id");
  await SharedNote.deleteMany({ $or: [{ sharedBy: userId }, { sharedTo: userId }, { noteId: { $in: noteIds } }] });
  await Promise.all([
    Note.deleteMany({ userId }),
    Support.deleteMany({ userId }),
    Credential.deleteMany({ userId }),
    ChatMessage.deleteMany({ userId }),
  ]);
  await destroySession(req, res);
  await Session.deleteMany({ userId });
  await User.deleteOne({ _id: userId });

  return successResponse(res, "Account deleted successfully");
}));

router.post("/help-support", requireAuth, limits.support, handle("Help support error", async (req, res) => {
  const message = v.text(req.body.message, 5000);
  if (!message) return errorResponse(res, "A message is required", 400);

  const ticket = await Support.create({ userId: req.userId, message });
  return successResponse(res, "Support request submitted successfully",
    { ticketId: ticket._id, status: ticket.status, message: ticket.message });
}));

module.exports = router;
