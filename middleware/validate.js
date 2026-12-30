const isObjectId = (value) => typeof value === "string" && /^[a-f0-9]{24}$/i.test(value);

// Returns the trimmed value only when it is a non-empty string within the limit.
// Objects such as { "$ne": null } are refused, which blocks query operator injection.
function text(value, max = 200) {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed && trimmed.length <= max ? trimmed : null;
}

function email(value) {
  const result = text(value, 254);
  return result && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(result) ? result : null;
}

// Mobile numbers are stored as numbers, so a numeric JSON value is accepted as well.
function mobile(value) {
  const result = text(typeof value === "number" ? String(value) : value, 15);
  return result && /^\d{6,15}$/.test(result) ? result : null;
}

// bcrypt only reads the first 72 bytes of a password.
const password = (value) =>
  typeof value === "string" && value.length > 0 && Buffer.byteLength(value) <= 72 ? value : null;

const newPassword = (value) => (password(value) && value.length >= 8 ? value : null);
const PASSWORD_RULE = "Password must be at least 8 characters (at most 72 bytes)";

module.exports = { isObjectId, text, email, mobile, password, newPassword, PASSWORD_RULE };
