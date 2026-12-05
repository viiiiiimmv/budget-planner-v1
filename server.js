require("dotenv").config();
const path = require("path");
const express = require("express");
const mongoose = require("mongoose");

const authRoutes = require("./routes/auth");
const budgetRoutes = require("./routes/budget");

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const MONGODB_URI = process.env.MONGODB_URI;

if (!MONGODB_URI) {
  console.error("ERROR: MONGODB_URI is not set in .env");
  process.exit(1);
}
if (!process.env.JWT_SECRET) {
  console.error("ERROR: JWT_SECRET is not set in .env");
  process.exit(1);
}

app.use(express.json({ limit: "2mb" }));

// Block direct HTTP access to server/config files in the project root
const BLOCKED_PREFIXES = ["/models", "/routes", "/middleware", "/node_modules"];
const BLOCKED_EXACT = new Set([
  "/.env",
  "/.env.example",
  "/.gitignore",
  "/package.json",
  "/package-lock.json",
  "/server.js",
]);

app.use((req, res, next) => {
  const reqPath = req.path.toLowerCase();
  if (
    BLOCKED_EXACT.has(reqPath) ||
    BLOCKED_PREFIXES.some((prefix) => reqPath === prefix || reqPath.startsWith(`${prefix}/`))
  ) {
    return res.status(404).send("Not found");
  }
  return next();
});

// API routes
app.get("/api/health", (_req, res) => {
  res.json({
    ok: true,
    dbConnected: mongoose.connection.readyState === 1,
  });
});

app.use("/api/auth", authRoutes);
app.use("/api/budget", budgetRoutes);

// Serve static frontend (index.html, styles.css, app.js)
app.use(express.static(__dirname));

app.get("*", (_req, res) => {
  res.sendFile(path.join(__dirname, "index.html"));
});

async function startServer() {
  try {
    await mongoose.connect(MONGODB_URI);
    console.log("Connected to MongoDB cluster.");
    app.listen(PORT, () => {
      console.log(`Budget Plan server running at http://localhost:${PORT}`);
    });
  } catch (err) {
    console.error("Failed to connect to MongoDB:", err.message);
    process.exit(1);
  }
}

startServer();
