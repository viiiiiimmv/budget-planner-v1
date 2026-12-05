require("dotenv").config();
const path = require("path");
const express = require("express");
const mongoose = require("mongoose");

const authRoutes = require("./routes/auth");
const budgetRoutes = require("./routes/budget");

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const PUBLIC_DIR = path.join(__dirname, "public");

let cachedConnectionPromise = null;

/**
 * Establishes and caches a MongoDB connection across serverless invocations.
 */
async function connectToDatabase() {
  if (mongoose.connection.readyState === 1) {
    return mongoose.connection;
  }

  const mongoUri = process.env.MONGODB_URI;
  if (!mongoUri) {
    throw new Error("MONGODB_URI environment variable is not configured.");
  }

  if (!cachedConnectionPromise) {
    cachedConnectionPromise = mongoose
      .connect(mongoUri, { bufferCommands: false })
      .then((conn) => conn)
      .catch((err) => {
        cachedConnectionPromise = null;
        throw err;
      });
  }

  return cachedConnectionPromise;
}

// Restore original /api/* path when Vercel rewrites to /api/index.js?__vercel_path=...
app.use((req, _res, next) => {
  try {
    const parsed = new URL(req.url, "http://localhost");
    const vercelPath = parsed.searchParams.get("__vercel_path");
    if (vercelPath !== null) {
      parsed.searchParams.delete("__vercel_path");
      const qs = parsed.searchParams.toString();
      const cleanPath = vercelPath.replace(/^\/+/, "");
      req.url = `/api/${cleanPath}${qs ? `?${qs}` : ""}`;
    }
  } catch (_) {
    // Keep original req.url if URL parsing fails
  }
  next();
});

app.use(express.json({ limit: "2mb" }));

async function requireDbAndEnv(_req, res, next) {
  if (!process.env.MONGODB_URI || !process.env.JWT_SECRET) {
    return res.status(500).json({
      error: "Server configuration is incomplete. Set MONGODB_URI and JWT_SECRET in environment variables.",
    });
  }

  try {
    await connectToDatabase();
    return next();
  } catch (err) {
    console.error("Database connection error:", err.message);
    return res.status(500).json({
      error: "Database connection failed. Check MONGODB_URI and MongoDB Atlas Network Access.",
    });
  }
}

// API routes
app.get("/api/health", async (_req, res) => {
  if (process.env.MONGODB_URI && mongoose.connection.readyState !== 1) {
    try {
      await connectToDatabase();
    } catch (err) {
      console.error("Healthcheck DB connection error:", err.message);
    }
  }

  res.json({
    ok: true,
    dbConnected: mongoose.connection.readyState === 1,
    envConfigured: {
      mongo: Boolean(process.env.MONGODB_URI),
      jwt: Boolean(process.env.JWT_SECRET),
    },
  });
});

app.use("/api/auth", requireDbAndEnv, authRoutes);
app.use("/api/budget", requireDbAndEnv, budgetRoutes);

app.use("/api", (_req, res) => {
  res.status(404).json({ error: "API route not found." });
});

// Serve static frontend from public/ (Vercel CDN serves public/ directly in production)
app.use(express.static(PUBLIC_DIR));

app.get("*", (req, res) => {
  if (path.extname(req.path)) {
    return res.status(404).send("Not found");
  }
  return res.sendFile(path.join(PUBLIC_DIR, "index.html"));
});

async function startServer() {
  if (!process.env.MONGODB_URI) {
    console.error("ERROR: MONGODB_URI is not set in .env");
    process.exit(1);
  }
  if (!process.env.JWT_SECRET) {
    console.error("ERROR: JWT_SECRET is not set in .env");
    process.exit(1);
  }

  try {
    await connectToDatabase();
    console.log("Connected to MongoDB cluster.");
    app.listen(PORT, () => {
      console.log(`Budget Plan server running at http://localhost:${PORT}`);
    });
  } catch (err) {
    console.error("Failed to connect to MongoDB:", err.message);
    process.exit(1);
  }
}

if (require.main === module) {
  startServer();
}

module.exports = app;
