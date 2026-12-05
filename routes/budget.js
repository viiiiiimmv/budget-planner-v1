const express = require("express");
const BudgetState = require("../models/BudgetState");
const { requireAuth } = require("../middleware/auth");

const router = express.Router();

router.use(requireAuth);

// GET /api/budget
router.get("/", async (req, res) => {
  try {
    const doc = await BudgetState.findOne({ userId: req.user.id }).lean();
    if (!doc) {
      return res.json({ state: null });
    }

    return res.json({
      state: {
        theme: doc.theme === "light" ? "light" : "dark",
        activeMonth: doc.activeMonth || "",
        profile: doc.profile || {},
        months: doc.months || {},
        updatedAt: doc.updatedAt,
      },
    });
  } catch (err) {
    console.error("Fetch budget error:", err);
    return res.status(500).json({ error: "Failed to load budget data." });
  }
});

// PUT /api/budget
router.put("/", async (req, res) => {
  try {
    const { theme, activeMonth, profile, months } = req.body || {};
    if (!months || typeof months !== "object" || Array.isArray(months)) {
      return res.status(400).json({ error: "Invalid budget payload: months object is required." });
    }

    const update = {
      theme: theme === "light" ? "light" : "dark",
      activeMonth: typeof activeMonth === "string" ? activeMonth : "",
      profile: profile && typeof profile === "object" ? profile : {},
      months,
    };

    const doc = await BudgetState.findOneAndUpdate(
      { userId: req.user.id },
      { $set: update, $setOnInsert: { userId: req.user.id } },
      { new: true, upsert: true, runValidators: true }
    ).lean();

    return res.json({ ok: true, updatedAt: doc.updatedAt });
  } catch (err) {
    console.error("Save budget error:", err);
    return res.status(500).json({ error: "Failed to save budget data." });
  }
});

module.exports = router;
