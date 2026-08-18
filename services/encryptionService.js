const crypto = require("crypto");
require("dotenv").config();

// Ensure a 32-byte key is derived from ENCRYPTION_SECRET or a default fallback secret
const secret = process.env.ENCRYPTION_SECRET || "noteit-default-vault-secret-key-32bytes!!";
const ALGORITHM = "aes-256-gcm";
const KEY = crypto.createHash("sha256").update(String(secret)).digest();

/**
 * Encrypt sensitive plain text object or string
 * @param {string|object} data 
 * @returns {{ encryptedData: string, iv: string, tag: string }}
 */
function encrypt(data) {
  const text = typeof data === "object" ? JSON.stringify(data) : String(data);
  const iv = crypto.randomBytes(12); // 96-bit IV for GCM
  const cipher = crypto.createCipheriv(ALGORITHM, KEY, iv);
  
  let encrypted = cipher.update(text, "utf8", "hex");
  encrypted += cipher.final("hex");
  const tag = cipher.getAuthTag().toString("hex");

  return {
    encryptedData: encrypted,
    iv: iv.toString("hex"),
    tag: tag
  };
}

/**
 * Decrypt ciphertext
 * @param {string} encryptedHex 
 * @param {string} ivHex 
 * @param {string} tagHex 
 * @returns {string|object}
 */
function decrypt(encryptedHex, ivHex, tagHex) {
  const iv = Buffer.from(ivHex, "hex");
  const tag = Buffer.from(tagHex, "hex");
  const decipher = crypto.createDecipheriv(ALGORITHM, KEY, iv);
  
  decipher.setAuthTag(tag);
  let decrypted = decipher.update(encryptedHex, "hex", "utf8");
  decrypted += decipher.final("utf8");

  try {
    return JSON.parse(decrypted);
  } catch (e) {
    return decrypted;
  }
}

module.exports = {
  encrypt,
  decrypt
};
