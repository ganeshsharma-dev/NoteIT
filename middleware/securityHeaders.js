const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

// The pages keep their scripts inline, so each one is allowed by the hash of its exact text.
// The hashes are read at startup: restart the app after changing an inline script.
function inlineScriptHashes(directory) {
  const hashes = new Set();
  for (const file of fs.readdirSync(directory).filter((name) => name.endsWith(".html"))) {
    const html = fs.readFileSync(path.join(directory, file), "utf8").replace(/\r\n?/g, "\n");
    for (const [, code] of html.matchAll(/<script>([\s\S]*?)<\/script>/g)) {
      hashes.add(`'sha256-${crypto.createHash("sha256").update(code).digest("base64")}'`);
    }
  }
  return [...hashes];
}

function securityHeaders({ publicDir, https }) {
  const headers = {
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "same-origin",
    "Content-Security-Policy": [
      "default-src 'self'",
      // Cloudflare Web Analytics is added to pages by Cloudflare, in front of this app.
      ["script-src 'self' https://static.cloudflareinsights.com", ...inlineScriptHashes(publicDir)].join(" "),
      "connect-src 'self' https://cloudflareinsights.com",
      "img-src 'self' data:",
      "object-src 'none'",
      "base-uri 'none'",
      "form-action 'self'",
      "frame-ancestors 'none'",
    ].join("; "),
  };
  // Tells browsers to use HTTPS for this host for a year, without asking over plain HTTP first.
  if (https) headers["Strict-Transport-Security"] = "max-age=31536000";

  return (req, res, next) => {
    res.set(headers);
    next();
  };
}

module.exports = securityHeaders;
