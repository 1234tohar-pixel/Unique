require("dotenv").config();

const express = require("express");
const cookieParser = require("cookie-parser");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const Database = require("better-sqlite3");
const crypto = require("crypto");
const path = require("path");

const app = express();
const PORT = Number(process.env.PORT || 3000);
const COOKIE_SECRET = process.env.COOKIE_SECRET || "";
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || "";
const TARGET_URL = process.env.TARGET_URL || "https://example.com";
const COOKIE_SECURE = process.env.COOKIE_SECURE === "true";

if (COOKIE_SECRET.length < 32) {
  console.error("Please set COOKIE_SECRET to a random string of at least 32 characters in .env");
  process.exit(1);
}
if (!ADMIN_PASSWORD || ADMIN_PASSWORD === "change-this-password") {
  console.error("Please set a private ADMIN_PASSWORD in .env before starting.");
  process.exit(1);
}

let target;
try {
  target = new URL(TARGET_URL);
  if (!["http:", "https:"].includes(target.protocol)) throw new Error();
} catch {
  console.error("TARGET_URL must be a valid http:// or https:// URL.");
  process.exit(1);
}

const db = new Database(path.join(__dirname, "visitors.sqlite"));
db.pragma("journal_mode = WAL");
db.exec(`
  CREATE TABLE IF NOT EXISTS visitors (
    visitor_id TEXT PRIMARY KEY,
    first_seen TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
`);

app.use(helmet());
app.use(express.json({ limit: "10kb" }));
app.use(express.urlencoded({ extended: false, limit: "10kb" }));
app.use(cookieParser(COOKIE_SECRET));

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: "Too many login attempts. Please try again later."
});

const cookieOptions = {
  httpOnly: true,
  secure: COOKIE_SECURE,
  signed: true,
  sameSite: "lax",
  path: "/",
  maxAge: 365 * 24 * 60 * 60 * 1000
};

function isAdmin(req) {
  return req.signedCookies && req.signedCookies.admin === "yes";
}

function requireAdmin(req, res, next) {
  if (!isAdmin(req)) return res.status(401).json({ error: "Unauthorized" });
  next();
}

// Public landing page with the shareable tracking link.
app.get("/", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "index.html"));
});

// Each browser is counted once while its signed cookie remains available.
// A new cookie is created for first-time visitors.
app.get("/visit", (req, res) => {
  let visitorId = req.signedCookies.visitor;

  if (!visitorId) {
    visitorId = crypto.randomUUID();
    res.cookie("visitor", visitorId, cookieOptions);
    db.prepare("INSERT OR IGNORE INTO visitors (visitor_id) VALUES (?)").run(visitorId);
  }

  return res.redirect(302, TARGET_URL);
});

app.get("/admin", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "admin.html"));
});

app.post("/api/login", loginLimiter, (req, res) => {
  const password = String(req.body.password || "");
  const a = Buffer.from(password);
  const b = Buffer.from(ADMIN_PASSWORD);
  const valid = a.length === b.length && crypto.timingSafeEqual(a, b);

  if (!valid) return res.status(401).json({ error: "Incorrect password" });

  res.cookie("admin", "yes", {
    httpOnly: true,
    secure: COOKIE_SECURE,
    signed: true,
    sameSite: "strict",
    path: "/",
    maxAge: 8 *  60 * 60 * 1000
  });
  res.json({ ok: true });
});

app.post("/api/logout", (req, res) => {
  res.clearCookie("admin", { httpOnly: true, secure: COOKIE_SECURE, sameSite: "strict", path: "/" });
  res.json({ ok: true });
});

app.get("/api/stats", requireAdmin, (req, res) => {
  const total = db.prepare("SELECT COUNT(*) AS count FROM visitors").get().count;
  const today = db.prepare(
    "SELECT COUNT(*) AS count FROM visitors WHERE date(first_seen) = date('now')"
  ).get().count;
  res.json({ totalUniqueVisitors: total, newVisitorsToday: today });
});

app.use((req, res) => res.status(404).send("Page not found"));

app.listen(PORT, () => {
  console.log(`Unique Visitor Counter running at http://localhost:${PORT}`);
  console.log(`Share this tracking link: http://localhost:${PORT}/visit`);
  console.log(`Private dashboard: http://localhost:${PORT}/admin`);
});
