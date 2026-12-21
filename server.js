const express = require("express");
const { Pool } = require("pg");
const crypto = require("crypto");
const path = require("path");

const app = express();
const PORT = process.env.PORT || 3000;

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL is missing");
}

if (!process.env.ADMIN_PASSWORD) {
  throw new Error("ADMIN_PASSWORD is missing");
}

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false }
});

async function initializeDatabase() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS visitors (
      visitor_id UUID PRIMARY KEY,
      first_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
}

function readCookie(req, name) {
  const cookies = (req.headers.cookie || "").split(";");

  for (const cookie of cookies) {
    const part = cookie.trim();
    const separator = part.indexOf("=");

    if (separator < 0) continue;

    if (part.slice(0, separator) === name) {
      return decodeURIComponent(part.slice(separator + 1));
    }
  }

  return null;
}

function requireAdmin(req, res, next) {
  const header = req.headers.authorization || "";
  const match = header.match(/^Basic\s+(.+)$/i);

  if (match) {
    try {
      const credentials = Buffer.from(match[1], "base64").toString("utf8");
      const separator = credentials.indexOf(":");
      const username = credentials.slice(0, separator);
      const password = credentials.slice(separator + 1);

      if (username === "admin" && password === process.env.ADMIN_PASSWORD) {
        return next();
      }
    } catch (error) {
      // Invalid login
    }
  }

  res.set("WWW-Authenticate", 'Basic realm="Website Admin"');
  return res.status(401).send("Please log in.");
}

app.get("/", async (req, res, next) => {
  try {
    let visitorId = readCookie(req, "visitor_id");

    if (!visitorId || !/^[0-9a-f-]{36}$/i.test(visitorId)) {
      visitorId = crypto.randomUUID();

      res.cookie("visitor_id", visitorId, {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        maxAge: 365 * 24 * 60 * 60 * 1000,
        path: "/"
      });
    }

    await pool.query(
      `INSERT INTO visitors (visitor_id)
       VALUES ($1)
       ON CONFLICT (visitor_id) DO NOTHING`,
      [visitorId]
    );

    res.sendFile(path.join(__dirname, "public", "index.html"));
  } catch (error) {
    next(error);
  }
});

app.get("/admin.html", (req, res) => {
  res.sendStatus(404);
});

app.get("/admin", requireAdmin, (req, res) => {
  res.type("html").send(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Website Admin</title>
  <style>
    body { font-family: Arial, sans-serif; max-width: 600px; margin: 60px auto; padding: 20px; }
    .number { font-size: 42px; font-weight: bold; margin: 10px 0 30px; }
  </style>
</head>
<body>
  <h1>Website Statistics</h1>
  <p>Total unique visitors</p>
  <div class="number" id="total">Loading...</div>
  <p>New visitors today (UTC)</p>
  <div class="number" id="today">Loading...</div>
  <script>
    fetch("/api/admin/stats")
      .then(response => {
        if (!response.ok) throw new Error("Could not load statistics");
        return response.json();
      })
      .then(data => {
        document.getElementById("total").textContent = data.total;
        document.getElementById("today").textContent = data.today;
      })
      .catch(() => {
        document.getElementById("total").textContent = "Error";
        document.getElementById("today").textContent = "Please refresh";
      });
  </script>
</body>
</html>`);
});

app.get("/api/admin/stats", requireAdmin, async (req, res, next) => {
  try {
    const result = await pool.query(`
      SELECT
        COUNT(*) AS total,
        COUNT(*) FILTER (
          WHERE first_seen_at >= date_trunc('day', NOW() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'
        ) AS today
      FROM visitors
    `);

    res.json({
      total: Number(result.rows[0].total),
      today: Number(result.rows[0].today)
    });
  } catch (error) {
    next(error);
  }
});

app.use(express.static(path.join(__dirname, "public")));

app.use((error, req, res, next) => {
  console.error(error);
  res.status(500).send("Something went wrong. Please try again later.");
});

initializeDatabase()
  .then(() => {
    app.listen(PORT, () => {
      console.log(`Website running on port ${PORT}`);
    });
  })
  .catch(error => {
    console.error("Could not initialize database:", error);
    process.exit(1);
  });
