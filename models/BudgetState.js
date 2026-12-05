const mongoose = require("mongoose");

const budgetStateSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      unique: true,
      index: true,
    },
    theme: {
      type: String,
      enum: ["dark", "light"],
      default: "dark",
    },
    activeMonth: {
      type: String,
      default: "",
    },
    profile: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
    months: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
  },
  {
    timestamps: true,
    minimize: false,
  }
);

module.exports = mongoose.model("BudgetState", budgetStateSchema);
