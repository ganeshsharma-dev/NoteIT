const path = require("path");
// Loaded first so every module sees the settings. "authentication.env" is the older file name.
require("dotenv").config({ path: [path.join(__dirname, ".env"), path.join(__dirname, "authentication.env")], quiet: true });

const express = require("express");
const mongoose = require("mongoose");
const cors = require("cors");

const authRoutes = require("./routes/auth");
const noteRoutes = require("./routes/noteRoutes");
const securityHeaders = require("./middleware/securityHeaders");

const PORT = Number(process.env.PORT) || 5000;
const HOST = process.env.HOST || "127.0.0.1";
const agentEnabled = process.env.ENABLE_AGENT === "true";

const app = express();
app.disable("x-powered-by");
// Behind nginx on the same machine: take the client address and protocol from its headers.
app.set("trust proxy", "loopback");

// The proxy reports the visitor's protocol. The target comes from APP_URL, never from the Host header.
const appUrl = (process.env.APP_URL || "").replace(/\/+$/, "");
const httpsHost = appUrl.startsWith("https://") ? new URL(appUrl).hostname : null;
// Plain HTTP and the "www" name both go to APP_URL, so there is one address and one login.
app.use((req, res, next) => {
  if (httpsHost && (req.get("x-forwarded-proto") === "http" || req.hostname === `www.${httpsHost}`)) {
    return res.redirect(308, appUrl + req.originalUrl);
  }
  next();
});

app.use(securityHeaders({ publicDir: path.join(__dirname, "public"), https: appUrl.startsWith("https://") }));

// The web pages are served by this app, so other origins are refused unless listed.
const corsOrigins = (process.env.CORS_ORIGINS || "").split(",").map((o) => o.trim()).filter(Boolean);
app.set("corsOrigins", corsOrigins);
if (corsOrigins.length) app.use(cors({ origin: corsOrigins, credentials: true }));

app.use(express.static(path.join(__dirname, "public")));

app.use(express.json({ limit: "200kb" }));
app.use((req, res, next) => {
  if (req.body === undefined || req.body === null || Array.isArray(req.body)) req.body = {};
  next();
});

app.use("/", authRoutes);
app.use("/api/notes", noteRoutes);

// The AI agent runs git and SSH from this machine, so it is off unless switched on.
if (agentEnabled) {
  app.use("/api/credentials", require("./routes/credentialRoutes"));
  app.use("/api/chat", require("./routes/chatRoutes"));
}

app.use((err, req, res, next) => {
  const status = err.status || 500;
  if (status >= 500) console.error("Request failed:", err.message);
  res.status(status).json({ status: "error", message: status >= 500 ? "Server error" : "Invalid request" });
});

// Optional: use specific DNS servers when the local resolver cannot look up Atlas.
if (process.env.DNS_SERVERS) require("dns").setServers(process.env.DNS_SERVERS.split(","));

const mongoURI = process.env.MONGO_ATLAS || process.env.MONGO_URI || "mongodb://127.0.0.1:27017/noteit";
mongoose
  .connect(mongoURI)
  .then(() => console.log("MongoDB Connected"))
  .catch((err) => console.error("MongoDB connection error:", err.name));

app.listen(PORT, HOST, () => console.log(`Server running on http://${HOST}:${PORT}`));
