(() => {
  "use strict";

  const LEGACY_STORAGE_KEY = "salary_budget_dashboard_v1";
  const STORAGE_KEY = "salary_budget_dashboard_v2";
  const AUTH_TOKEN_KEY = "budget_auth_token";
  const AUTH_USER_KEY = "budget_auth_user";

  const inrFormatter = new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  });

  const inrExactFormatter = new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  });

  function formatINR(amount, exact = false) {
    const val = Number(amount) || 0;
    return exact ? inrExactFormatter.format(val) : inrFormatter.format(Math.round(val));
  }

  function uid(prefix = "id") {
    return `${prefix}_${Math.random().toString(36).slice(2, 9)}_${Date.now().toString(36)}`;
  }

  function getCurrentMonthKey() {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, "0");
    return `${y}-${m}`;
  }

  function shiftMonthKey(monthKey, delta) {
    const [y, m] = monthKey.split("-").map(Number);
    const d = new Date(y, m - 1 + delta, 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  }

  function formatMonthLabel(monthKey) {
    const [y, m] = monthKey.split("-").map(Number);
    return new Date(y, m - 1, 1).toLocaleDateString("en-IN", {
      month: "short",
      year: "2-digit",
    });
  }

  function formatFullMonthLabel(monthKey) {
    const [y, m] = monthKey.split("-").map(Number);
    return new Date(y, m - 1, 1).toLocaleDateString("en-IN", {
      month: "long",
      year: "numeric",
    });
  }

  function escapeHtml(str) {
    return String(str ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#39;");
  }

  const DEFAULT_PROFILE = {
    name: "Rohit Dhiman",
    designation: "Senior Engineer",
    doj: "10/07/2024",
    paidDays: 30,
    lopDays: 0,
  };

  // Default monthly category limits calibrated to ₹58,889 net pay (50/30/20 split)
  const DEFAULT_CATEGORIES = [
    { id: "cat_rent", name: "Housing & Rent", limit: 14000, bucket: "Needs", color: "#3b82f6" },
    { id: "cat_food", name: "Groceries & Food", limit: 7000, bucket: "Needs", color: "#10b981" },
    { id: "cat_bills", name: "Utilities & Bills", limit: 3500, bucket: "Needs", color: "#06b6d4" },
    { id: "cat_transport", name: "Transport & Fuel", limit: 3000, bucket: "Needs", color: "#6366f1" },
    { id: "cat_health", name: "Health & Medical", limit: 2000, bucket: "Needs", color: "#ec4899" },
    { id: "cat_emi", name: "EMIs & Loans", limit: 0, bucket: "Needs", color: "#f97316" },
    { id: "cat_lifestyle", name: "Dining & Leisure", limit: 6000, bucket: "Wants", color: "#f59e0b" },
    { id: "cat_shopping", name: "Shopping", limit: 6000, bucket: "Wants", color: "#a855f7" },
    { id: "cat_sip", name: "Investments & SIPs", limit: 11889, bucket: "Savings", color: "#14b8a6" },
    { id: "cat_misc", name: "Miscellaneous", limit: 5500, bucket: "Wants", color: "#64748b" },
  ];

  // Salary structure template (all amounts & YTDs initialized to 0 for customer entry)
  function createPayslipSalaryItems(includeDecYtdAdvance = false) {
    return [
      { id: uid("sal"), name: "Basic", type: "earning", category: "Base Pay", amount: 0, ytd: 0 },
      { id: uid("sal"), name: "House Rent Allowance", type: "earning", category: "Allowance", amount: 0, ytd: 0 },
      { id: uid("sal"), name: "Conveyance Allowance", type: "earning", category: "Allowance", amount: 0, ytd: 0 },
      { id: uid("sal"), name: "FBP Balance (Adhoc Allowance)", type: "earning", category: "Allowance", amount: 0, ytd: 0 },
      { id: uid("sal"), name: "Fixed Allowance", type: "earning", category: "Allowance", amount: 0, ytd: 0 },
      { id: uid("sal"), name: "Variable Pay", type: "earning", category: "Variable", amount: 0, ytd: 0 },
      { id: uid("sal"), name: "EPF Contribution", type: "deduction", category: "Retirement", amount: 0, ytd: 0 },
      { id: uid("sal"), name: "Labour Welfare Fund", type: "deduction", category: "Statutory", amount: 0, ytd: 0 },
    ];
  }

  function createCleanSalaryMonth(templateCategories = DEFAULT_CATEGORIES, includeDecYtdAdvance = false) {
    return {
      paidDays: 30,
      lopDays: 0,
      salaryItems: createPayslipSalaryItems(includeDecYtdAdvance),
      categories: templateCategories.map((c) => ({ ...c })),
      expenses: [],
    };
  }

  function buildInitialMonths() {
    const activeMonth = getCurrentMonthKey();
    const months = {
      "2026-11": createCleanSalaryMonth(DEFAULT_CATEGORIES, false),
    };
    if (!months[activeMonth]) {
      months[activeMonth] = createCleanSalaryMonth(DEFAULT_CATEGORIES, activeMonth === "2026-12");
    }
    return months;
  }

  // Application state
  const state = {
    theme: "dark",
    activeMonth: getCurrentMonthKey(),
    activeChart: "breakdown",
    profile: { ...DEFAULT_PROFILE },
    months: {},
  };

  function applyStatePayload(parsed) {
    if (!parsed || typeof parsed !== "object" || !parsed.months) return false;
    state.theme = parsed.theme === "light" ? "light" : "dark";
    state.activeMonth = parsed.activeMonth || getCurrentMonthKey();
    state.profile = { ...DEFAULT_PROFILE, ...(parsed.profile || {}) };
    delete state.profile.employeeId;
    state.months = parsed.months;
    ensureMonth(state.activeMonth);
    return true;
  }

  function loadState() {
    // Clear any prior placeholder/sample v1 storage automatically
    try {
      localStorage.removeItem(LEGACY_STORAGE_KEY);
    } catch (_) {
      // ignore storage errors
    }

    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (applyStatePayload(parsed)) {
          return;
        }
      }
    } catch (err) {
      console.error("Failed to load saved dashboard state:", err);
    }

    state.activeMonth = getCurrentMonthKey();
    state.profile = { ...DEFAULT_PROFILE };
    state.months = buildInitialMonths();
    saveLocalState();
  }

  function saveLocalState() {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          theme: state.theme,
          activeMonth: state.activeMonth,
          profile: state.profile,
          months: state.months,
        })
      );
    } catch (err) {
      showToast("Could not save to browser storage.", true);
    }
  }

  let authToken = localStorage.getItem(AUTH_TOKEN_KEY) || "";
  let authUser = null;
  try {
    const rawUser = localStorage.getItem(AUTH_USER_KEY);
    if (rawUser) authUser = JSON.parse(rawUser);
  } catch (_) {
    authUser = null;
  }
  let syncTimer = null;

  function setSyncStatus(status, label) {
    const badge = document.getElementById("syncStatusBadge");
    if (!badge) return;
    badge.className = `sync-pill${status ? ` ${status}` : ""}`;
    badge.textContent = label;
  }

  async function apiFetch(url, options = {}) {
    const headers = { ...(options.headers || {}) };
    if (options.body && !headers["Content-Type"]) {
      headers["Content-Type"] = "application/json";
    }
    if (authToken) {
      headers.Authorization = `Bearer ${authToken}`;
    }

    const res = await fetch(url, { ...options, headers });
    const data = await res.json().catch(() => ({}));
    if (res.status === 401 && authToken) {
      clearAuthSession("Session expired. Please sign in again.");
    }
    if (!res.ok) {
      throw new Error(data.error || `Request failed (${res.status})`);
    }
    return data;
  }

  async function pushStateToServer() {
    if (!authToken) return;
    setSyncStatus("syncing", "Saving...");
    try {
      await apiFetch("/api/budget", {
        method: "PUT",
        body: JSON.stringify({
          theme: state.theme,
          activeMonth: state.activeMonth,
          profile: state.profile,
          months: state.months,
        }),
      });
      setSyncStatus("synced", "Synced");
    } catch (err) {
      console.error("Cloud sync failed:", err);
      setSyncStatus("error", "Sync failed");
    }
  }

  function saveState() {
    saveLocalState();
    if (!authToken) return;
    setSyncStatus("syncing", "Saving...");
    if (syncTimer) clearTimeout(syncTimer);
    syncTimer = setTimeout(() => {
      syncTimer = null;
      pushStateToServer();
    }, 400);
  }

  function ensureMonth(monthKey) {
    if (!state.months[monthKey]) {
      const prevKey = shiftMonthKey(monthKey, -1);
      const prev = state.months[prevKey];
      state.months[monthKey] = prev
        ? {
            paidDays: prev.paidDays ?? 30,
            lopDays: prev.lopDays ?? 0,
            salaryItems: prev.salaryItems.map((item) => ({
              ...item,
              id: uid("sal"),
              ytd: (Number(item.ytd) || 0) + (Number(item.amount) || 0),
            })),
            categories: prev.categories.map((c) => ({ ...c })),
            expenses: [],
          }
        : createCleanSalaryMonth(DEFAULT_CATEGORIES, false);
      saveState();
    }
    return state.months[monthKey];
  }

  function getActiveMonthData() {
    return ensureMonth(state.activeMonth);
  }

  // Calculations
  function computeMonthMetrics(monthData) {
    const earnings = monthData.salaryItems.filter((i) => i.type === "earning");
    const deductions = monthData.salaryItems.filter((i) => i.type === "deduction");

    const grossIncome = earnings.reduce((s, i) => s + Number(i.amount || 0), 0);
    const totalDeductions = deductions.reduce((s, i) => s + Number(i.amount || 0), 0);
    const netPay = Math.max(0, grossIncome - totalDeductions);

    const catSpend = {};
    for (const c of monthData.categories) {
      catSpend[c.id] = 0;
    }
    let totalSpent = 0;
    for (const e of monthData.expenses) {
      const amt = Number(e.amount || 0);
      totalSpent += amt;
      catSpend[e.categoryId] = (catSpend[e.categoryId] || 0) + amt;
    }

    const totalBudget = monthData.categories.reduce((s, c) => s + Number(c.limit || 0), 0);
    const remaining = netPay - totalSpent;

    const investedAmount = monthData.categories
      .filter((c) => c.bucket === "Savings")
      .reduce((s, c) => s + (catSpend[c.id] || 0), 0);
    const trueSavings = investedAmount + Math.max(0, remaining);
    const savingsRate = netPay > 0 ? (trueSavings / netPay) * 100 : 0;

    return {
      earnings,
      deductions,
      grossIncome,
      totalDeductions,
      netPay,
      catSpend,
      totalSpent,
      totalBudget,
      remaining,
      investedAmount,
      trueSavings,
      savingsRate,
    };
  }

  // Toast helper
  function showToast(message, isError = false) {
    const container = document.getElementById("toastContainer");
    const toast = document.createElement("div");
    toast.className = `toast${isError ? " error" : ""}`;
    toast.textContent = message;
    container.appendChild(toast);
    setTimeout(() => {
      toast.remove();
    }, 3000);
  }

  // Modal System
  const modalBackdrop = document.getElementById("modalBackdrop");
  const modalTitle = document.getElementById("modalTitle");
  const modalForm = document.getElementById("modalForm");
  let currentModalSubmit = null;

  function openModal(title, bodyHtml, onSubmit) {
    modalTitle.textContent = title;
    modalForm.innerHTML = bodyHtml;
    currentModalSubmit = onSubmit;
    modalBackdrop.classList.remove("hidden");
    const firstInput = modalForm.querySelector("input, select");
    if (firstInput) firstInput.focus();
  }

  function closeModal() {
    modalBackdrop.classList.add("hidden");
    modalForm.innerHTML = "";
    currentModalSubmit = null;
  }

  document.getElementById("closeModalBtn").addEventListener("click", closeModal);
  modalBackdrop.addEventListener("click", (e) => {
    if (e.target === modalBackdrop) closeModal();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !modalBackdrop.classList.contains("hidden")) {
      closeModal();
    }
  });
  modalForm.addEventListener("submit", (e) => {
    e.preventDefault();
    if (currentModalSubmit) currentModalSubmit(new FormData(modalForm));
  });

  function openProfileModal() {
    const monthData = getActiveMonthData();
    const p = state.profile;
    openModal(
      "Edit Employee Profile & Pay Days",
      `
        <div class="field-row-2">
          <div class="field-group">
            <label for="profName">Employee Name</label>
            <input id="profName" name="name" type="text" required value="${escapeHtml(p.name)}" />
          </div>
          <div class="field-group">
            <label for="profDesig">Designation</label>
            <input id="profDesig" name="designation" type="text" required value="${escapeHtml(p.designation)}" />
          </div>
        </div>
        <div class="field-group">
          <label for="profDoj">Date of Joining</label>
          <input id="profDoj" name="doj" type="text" value="${escapeHtml(p.doj)}" />
        </div>
        <div class="field-row-2">
          <div class="field-group">
            <label for="profPaidDays">Paid Days (${escapeHtml(formatMonthLabel(state.activeMonth))})</label>
            <input id="profPaidDays" name="paidDays" type="number" min="0" max="31" required value="${Number(monthData.paidDays ?? 30)}" />
          </div>
          <div class="field-group">
            <label for="profLopDays">LOP Days</label>
            <input id="profLopDays" name="lopDays" type="number" min="0" max="31" required value="${Number(monthData.lopDays ?? 0)}" />
          </div>
        </div>
        <div class="modal-actions">
          <button type="button" class="btn btn-ghost" id="modalCancelBtn">Cancel</button>
          <button type="submit" class="btn btn-primary">Save Profile</button>
        </div>
      `,
      (fd) => {
        state.profile = {
          name: String(fd.get("name")).trim() || DEFAULT_PROFILE.name,
          designation: String(fd.get("designation")).trim() || DEFAULT_PROFILE.designation,
          doj: String(fd.get("doj")).trim() || DEFAULT_PROFILE.doj,
        };
        monthData.paidDays = Math.max(0, Number(fd.get("paidDays")) || 0);
        monthData.lopDays = Math.max(0, Number(fd.get("lopDays")) || 0);
        saveState();
        closeModal();
        render();
        showToast("Employee profile updated.");
      }
    );
    document.getElementById("modalCancelBtn").addEventListener("click", closeModal);
  }

  function openSalaryItemModal(existing = null, defaultType = "earning") {
    const isEdit = Boolean(existing);
    const type = existing ? existing.type : defaultType;
    openModal(
      isEdit ? "Edit Salary / Deduction Component" : "Add Salary or Deduction Component",
      `
        <div class="field-group">
          <label for="salType">Type</label>
          <select id="salType" name="type" required>
            <option value="earning" ${type === "earning" ? "selected" : ""}>Earning (Basic / Allowance / Bonus)</option>
            <option value="deduction" ${type === "deduction" ? "selected" : ""}>Deduction (EPF / LWF / TDS)</option>
          </select>
        </div>
        <div class="field-group">
          <label for="salName">Component Name</label>
          <input id="salName" name="name" type="text" required maxlength="60" placeholder="e.g., Basic, Fixed Allowance, TDS" value="${escapeHtml(existing?.name || "")}" />
        </div>
        <div class="field-row-2">
          <div class="field-group">
            <label for="salTag">Group / Label</label>
            <input id="salTag" name="category" type="text" maxlength="30" placeholder="e.g., Base Pay, Allowance" value="${escapeHtml(existing?.category || "")}" />
          </div>
          <div class="field-group">
            <label for="salAmount">Monthly Amount (₹)</label>
            <input id="salAmount" name="amount" type="number" min="0" step="0.01" required value="${existing ? Number(existing.amount) : ""}" />
          </div>
        </div>
        <div class="field-group">
          <label for="salYtd">YTD Amount (₹, optional)</label>
          <input id="salYtd" name="ytd" type="number" min="0" step="0.01" value="${existing && existing.ytd !== undefined ? Number(existing.ytd) : 0}" />
        </div>
        <div class="modal-actions">
          <button type="button" class="btn btn-ghost" id="modalCancelBtn">Cancel</button>
          <button type="submit" class="btn btn-primary">${isEdit ? "Save Changes" : "Add Component"}</button>
        </div>
      `,
      (fd) => {
        const monthData = getActiveMonthData();
        const item = {
          id: existing ? existing.id : uid("sal"),
          type: fd.get("type") === "deduction" ? "deduction" : "earning",
          name: String(fd.get("name")).trim(),
          category: String(fd.get("category") || "General").trim() || "General",
          amount: Math.max(0, Number(fd.get("amount")) || 0),
          ytd: Math.max(0, Number(fd.get("ytd")) || 0),
        };
        if (isEdit) {
          const idx = monthData.salaryItems.findIndex((i) => i.id === existing.id);
          if (idx !== -1) monthData.salaryItems[idx] = item;
        } else {
          monthData.salaryItems.push(item);
        }
        saveState();
        closeModal();
        render();
        showToast(isEdit ? "Salary component updated." : "Salary component added.");
      }
    );
    document.getElementById("modalCancelBtn").addEventListener("click", closeModal);
  }

  function openCategoryModal(existing = null) {
    const isEdit = Boolean(existing);
    const palette = ["#3b82f6", "#10b981", "#f59e0b", "#ef4444", "#8b5cf6", "#ec4899", "#14b8a6", "#f97316", "#06b6d4", "#64748b"];
    const color = existing?.color || palette[Math.floor(Math.random() * palette.length)];
    openModal(
      isEdit ? "Edit Budget Category" : "Add Budget Category",
      `
        <div class="field-group">
          <label for="catName">Category Name</label>
          <input id="catName" name="name" type="text" required maxlength="40" placeholder="e.g., Subscriptions, Travel" value="${escapeHtml(existing?.name || "")}" />
        </div>
        <div class="field-row-2">
          <div class="field-group">
            <label for="catLimit">Monthly Budget Limit (₹)</label>
            <input id="catLimit" name="limit" type="number" min="0" step="1" required value="${existing ? Number(existing.limit) : 3000}" />
          </div>
          <div class="field-group">
            <label for="catBucket">50/30/20 Bucket</label>
            <select id="catBucket" name="bucket">
              <option value="Needs" ${existing?.bucket === "Needs" ? "selected" : ""}>Needs (50%)</option>
              <option value="Wants" ${existing?.bucket === "Wants" ? "selected" : ""}>Wants (30%)</option>
              <option value="Savings" ${existing?.bucket === "Savings" ? "selected" : ""}>Savings / SIP (20%)</option>
            </select>
          </div>
        </div>
        <div class="field-group">
          <label for="catColor">Accent Color</label>
          <input id="catColor" name="color" type="color" value="${escapeHtml(color)}" style="height:38px;padding:3px;width:72px;" />
        </div>
        <div class="modal-actions">
          <button type="button" class="btn btn-ghost" id="modalCancelBtn">Cancel</button>
          <button type="submit" class="btn btn-primary">${isEdit ? "Save Category" : "Create Category"}</button>
        </div>
      `,
      (fd) => {
        const monthData = getActiveMonthData();
        const cat = {
          id: existing ? existing.id : uid("cat"),
          name: String(fd.get("name")).trim(),
          limit: Math.max(0, Number(fd.get("limit")) || 0),
          bucket: String(fd.get("bucket") || "Needs"),
          color: String(fd.get("color") || "#3b82f6"),
        };
        if (isEdit) {
          const idx = monthData.categories.findIndex((c) => c.id === existing.id);
          if (idx !== -1) monthData.categories[idx] = cat;
        } else {
          monthData.categories.push(cat);
        }
        saveState();
        closeModal();
        render();
        showToast(isEdit ? "Category updated." : "Category added.");
      }
    );
    document.getElementById("modalCancelBtn").addEventListener("click", closeModal);
  }

  function openExpenseModal(existing = null) {
    const monthData = getActiveMonthData();
    const isEdit = Boolean(existing);
    const defaultDate = existing?.date || `${state.activeMonth}-${String(Math.min(28, new Date().getDate())).padStart(2, "0")}`;
    const catOptions = monthData.categories
      .map(
        (c) =>
          `<option value="${escapeHtml(c.id)}" ${existing?.categoryId === c.id ? "selected" : ""}>${escapeHtml(c.name)}</option>`
      )
      .join("");
    const modes = ["UPI", "Credit Card", "Debit Card", "NetBanking", "Auto-Debit", "Cash"];
    const modeOptions = modes
      .map((m) => `<option value="${m}" ${existing?.mode === m ? "selected" : ""}>${m}</option>`)
      .join("");

    openModal(
      isEdit ? "Edit Expense" : "Log New Expense",
      `
        <div class="field-row-2">
          <div class="field-group">
            <label for="expDate">Date</label>
            <input id="expDate" name="date" type="date" required value="${escapeHtml(defaultDate)}" />
          </div>
          <div class="field-group">
            <label for="expAmount">Amount (₹)</label>
            <input id="expAmount" name="amount" type="number" min="0.01" step="0.01" required value="${existing ? Number(existing.amount) : ""}" />
          </div>
        </div>
        <div class="field-group">
          <label for="expDesc">Description</label>
          <input id="expDesc" name="desc" type="text" required maxlength="80" placeholder="What was this spend for?" value="${escapeHtml(existing?.desc || "")}" />
        </div>
        <div class="field-row-2">
          <div class="field-group">
            <label for="expCategory">Category</label>
            <select id="expCategory" name="categoryId" required>${catOptions}</select>
          </div>
          <div class="field-group">
            <label for="expMode">Payment Mode</label>
            <select id="expMode" name="mode">${modeOptions}</select>
          </div>
        </div>
        <div class="modal-actions">
          <button type="button" class="btn btn-ghost" id="modalCancelBtn">Cancel</button>
          <button type="submit" class="btn btn-primary">${isEdit ? "Save Expense" : "Add Expense"}</button>
        </div>
      `,
      (fd) => {
        const entry = {
          id: existing ? existing.id : uid("exp"),
          date: String(fd.get("date")),
          desc: String(fd.get("desc")).trim(),
          categoryId: String(fd.get("categoryId")),
          mode: String(fd.get("mode") || "UPI"),
          amount: Math.max(0.01, Number(fd.get("amount")) || 0),
        };
        if (isEdit) {
          const idx = monthData.expenses.findIndex((e) => e.id === existing.id);
          if (idx !== -1) monthData.expenses[idx] = entry;
        } else {
          monthData.expenses.push(entry);
        }
        saveState();
        closeModal();
        render();
        showToast(isEdit ? "Expense updated." : "Expense logged.");
      }
    );
    document.getElementById("modalCancelBtn").addEventListener("click", closeModal);
  }

  // Renderers
  function renderTheme() {
    document.documentElement.setAttribute("data-theme", state.theme);
    const btn = document.getElementById("themeToggleBtn");
    btn.textContent = state.theme === "dark" ? "\u2600" : "\u263E";
    btn.title = state.theme === "dark" ? "Switch to light mode" : "Switch to dark mode";
  }

  function renderProfile(monthData) {
    const p = state.profile;
    document.getElementById("empName").textContent = p.name;
    document.getElementById("empDesignation").textContent = p.designation;
    const paidDays = monthData.paidDays ?? 30;
    const lopDays = monthData.lopDays ?? 0;
    document.getElementById("empMetaRow").textContent =
      `DOJ: ${p.doj} • Paid Days: ${paidDays} • LOP Days: ${lopDays}`;
    document.getElementById("empPayPeriodPill").textContent =
      `Pay Period: ${formatFullMonthLabel(state.activeMonth)}`;

    const initials = p.name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((s) => s[0].toUpperCase())
      .join("");
    document.querySelector(".emp-avatar").textContent = initials || "RD";
  }

  function renderKPIs(metrics) {
    document.getElementById("kpiGrossIncome").textContent = formatINR(metrics.grossIncome);
    const activeEarnings = metrics.earnings.filter((i) => Number(i.amount) > 0).length;
    document.getElementById("kpiGrossMeta").textContent = `${activeEarnings} active of ${metrics.earnings.length} components`;

    document.getElementById("kpiDeductions").textContent = formatINR(metrics.totalDeductions);
    const dedPct = metrics.grossIncome > 0 ? ((metrics.totalDeductions / metrics.grossIncome) * 100).toFixed(1) : "0.0";
    document.getElementById("kpiDeductionRate").textContent = `${dedPct}% of gross earnings`;

    document.getElementById("kpiNetPay").textContent = formatINR(metrics.netPay);
    const takeHomeRatio = metrics.grossIncome > 0 ? ((metrics.netPay / metrics.grossIncome) * 100).toFixed(1) : "0.0";
    document.getElementById("kpiNetMeta").textContent = `${takeHomeRatio}% take-home ratio`;

    document.getElementById("kpiTotalSpent").textContent = formatINR(metrics.totalSpent);
    const budgetUsedPct = metrics.totalBudget > 0 ? ((metrics.totalSpent / metrics.totalBudget) * 100).toFixed(1) : "0.0";
    document.getElementById("kpiBudgetUsed").textContent = `${budgetUsedPct}% of ${formatINR(metrics.totalBudget)} budget`;

    const remEl = document.getElementById("kpiRemaining");
    remEl.textContent = formatINR(metrics.remaining);
    remEl.classList.remove("text-emerald", "text-danger", "text-amber");
    if (metrics.remaining < 0) remEl.classList.add("text-danger");
    else if (metrics.remaining > 0) remEl.classList.add("text-emerald");

    document.getElementById("kpiSavingsRate").textContent =
      `Savings + SIPs: ${formatINR(metrics.trueSavings)} (${metrics.savingsRate.toFixed(1)}%)`;
  }

  function renderSalarySection(monthData, metrics) {
    document.getElementById("totalEarningsLabel").textContent = formatINR(metrics.grossIncome);
    document.getElementById("totalDeductionsLabel").textContent = formatINR(metrics.totalDeductions);

    const renderList = (elId, items) => {
      const ul = document.getElementById(elId);
      if (items.length === 0) {
        ul.innerHTML = `<li class="empty-state" style="padding:14px;">No components yet</li>`;
        return;
      }
      ul.innerHTML = items
        .map((item) => {
          const amt = Number(item.amount || 0);
          const ytd = Number(item.ytd || 0);
          const ytdText = ytd > 0 ? ` • YTD: ${formatINR(ytd)}` : "";
          return `
            <li class="line-item" data-id="${escapeHtml(item.id)}">
              <div class="line-info">
                <div class="line-name">${escapeHtml(item.name)}</div>
                <div class="line-tag">${escapeHtml(item.category || "General")}${escapeHtml(ytdText)}</div>
              </div>
              <div class="line-right">
                <span class="line-amount${amt === 0 ? " muted" : ""}">${amt === 0 ? "—" : formatINR(amt)}</span>
                <span class="mini-actions">
                  <button type="button" class="mini-btn edit-sal" title="Edit">&#9998;</button>
                  <button type="button" class="mini-btn del del-sal" title="Delete">&times;</button>
                </span>
              </div>
            </li>
          `;
        })
        .join("");

      ul.querySelectorAll(".edit-sal").forEach((btn) => {
        btn.addEventListener("click", () => {
          const id = btn.closest(".line-item").dataset.id;
          const found = monthData.salaryItems.find((i) => i.id === id);
          if (found) openSalaryItemModal(found);
        });
      });

      ul.querySelectorAll(".del-sal").forEach((btn) => {
        btn.addEventListener("click", () => {
          const id = btn.closest(".line-item").dataset.id;
          monthData.salaryItems = monthData.salaryItems.filter((i) => i.id !== id);
          saveState();
          render();
          showToast("Removed salary component.");
        });
      });
    };

    renderList("earningsList", metrics.earnings);
    renderList("deductionsList", metrics.deductions);

    const base = Math.max(metrics.grossIncome, metrics.totalDeductions + metrics.totalSpent, 1);
    const livingSpent = Math.max(0, metrics.totalSpent - metrics.investedAmount);
    const unspent = Math.max(0, metrics.remaining);

    const segments = [
      { label: "Deductions (EPF/LWF)", value: metrics.totalDeductions, color: "#f59e0b" },
      { label: "Living & Bills Spent", value: livingSpent, color: "#3b82f6" },
      { label: "Investments & SIPs", value: metrics.investedAmount, color: "#14b8a6" },
      { label: "Unallocated Take-Home", value: unspent, color: "#10b981" },
    ];

    const bar = document.getElementById("salaryFlowBar");
    bar.innerHTML = segments
      .filter((s) => s.value > 0)
      .map(
        (s) =>
          `<div class="stacked-seg" style="width:${((s.value / base) * 100).toFixed(2)}%;background:${s.color}" title="${escapeHtml(s.label)}: ${formatINR(s.value)}"></div>`
      )
      .join("");

    const legend = document.getElementById("salaryFlowLegend");
    legend.innerHTML = segments
      .map(
        (s) =>
          `<span><span class="legend-dot" style="background:${s.color}"></span>${escapeHtml(s.label)}: <strong>${formatINR(s.value)}</strong></span>`
      )
      .join("");

    const allocPct = metrics.netPay > 0 ? Math.min(999, (metrics.totalSpent / metrics.netPay) * 100).toFixed(1) : "0.0";
    document.getElementById("waterfallSummaryText").textContent = `${allocPct}% of take-home spent/invested`;
  }

  function renderCategories(monthData, metrics) {
    document.getElementById("totalPlannedBudget").textContent = formatINR(metrics.totalBudget);
    document.getElementById("totalActualSpent").textContent = formatINR(metrics.totalSpent);

    const container = document.getElementById("categoryBudgetList");
    if (monthData.categories.length === 0) {
      container.innerHTML = `<div class="empty-state">No budget categories configured. Click "+ Category" to add one.</div>`;
      return;
    }

    container.innerHTML = monthData.categories
      .map((cat) => {
        const spent = metrics.catSpend[cat.id] || 0;
        const limit = Number(cat.limit || 0);
        const pct = limit > 0 ? (spent / limit) * 100 : spent > 0 ? 100 : 0;
        const clampedPct = Math.min(100, Math.max(0, pct));

        let barColor = cat.color || "#3b82f6";
        let statusText = `${formatINR(Math.max(0, limit - spent))} left`;
        let statusClass = "";

        if (limit > 0 && spent > limit) {
          barColor = "#ef4444";
          statusText = `Over by ${formatINR(spent - limit)}`;
          statusClass = "text-danger";
        } else if (limit > 0 && pct >= 85) {
          barColor = "#f59e0b";
          statusClass = "text-amber";
        }

        return `
          <div class="category-row" data-id="${escapeHtml(cat.id)}">
            <div class="category-row-top">
              <div class="cat-title">
                <span class="legend-dot" style="background:${escapeHtml(cat.color || "#3b82f6")};margin-right:0;"></span>
                <span>${escapeHtml(cat.name)}</span>
                <span class="cat-bucket">${escapeHtml(cat.bucket)}</span>
              </div>
              <div class="cat-right">
                <span class="cat-amounts"><strong>${formatINR(spent)}</strong> / ${formatINR(limit)}</span>
                <span class="mini-actions">
                  <button type="button" class="mini-btn edit-cat" title="Edit category">&#9998;</button>
                  <button type="button" class="mini-btn del del-cat" title="Delete category">&times;</button>
                </span>
              </div>
            </div>
            <div class="progress-track">
              <div class="progress-fill" style="width:${clampedPct.toFixed(1)}%;background:${barColor}"></div>
            </div>
            <div class="category-row-foot">
              <span>${pct.toFixed(0)}% used</span>
              <span class="${statusClass}">${statusText}</span>
            </div>
          </div>
        `;
      })
      .join("");

    container.querySelectorAll(".edit-cat").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.closest(".category-row").dataset.id;
        const found = monthData.categories.find((c) => c.id === id);
        if (found) openCategoryModal(found);
      });
    });

    container.querySelectorAll(".del-cat").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.closest(".category-row").dataset.id;
        if (monthData.categories.length <= 1) {
          showToast("Keep at least one category.", true);
          return;
        }
        const fallbackId = monthData.categories.find((c) => c.id !== id).id;
        monthData.categories = monthData.categories.filter((c) => c.id !== id);
        monthData.expenses.forEach((e) => {
          if (e.categoryId === id) e.categoryId = fallbackId;
        });
        saveState();
        render();
        showToast("Category removed (expenses reassigned).");
      });
    });
  }

  function syncCategorySelects(monthData) {
    const qeCategory = document.getElementById("qeCategory");
    const filterCategory = document.getElementById("filterCategorySelect");
    const prevQe = qeCategory.value;
    const prevFilter = filterCategory.value;

    qeCategory.innerHTML = monthData.categories
      .map((c) => `<option value="${escapeHtml(c.id)}">${escapeHtml(c.name)}</option>`)
      .join("");
    if (monthData.categories.some((c) => c.id === prevQe)) {
      qeCategory.value = prevQe;
    }

    filterCategory.innerHTML =
      `<option value="ALL">All Categories</option>` +
      monthData.categories
        .map((c) => `<option value="${escapeHtml(c.id)}">${escapeHtml(c.name)}</option>`)
        .join("");
    if (prevFilter === "ALL" || monthData.categories.some((c) => c.id === prevFilter)) {
      filterCategory.value = prevFilter;
    }
  }

  function renderExpenses(monthData) {
    const search = document.getElementById("searchExpenseInput").value.trim().toLowerCase();
    const filterCat = document.getElementById("filterCategorySelect").value;
    const filterMode = document.getElementById("filterModeSelect").value;

    const catMap = Object.fromEntries(monthData.categories.map((c) => [c.id, c]));

    const filtered = monthData.expenses
      .filter((e) => {
        if (filterCat !== "ALL" && e.categoryId !== filterCat) return false;
        if (filterMode !== "ALL" && e.mode !== filterMode) return false;
        if (search && !e.desc.toLowerCase().includes(search)) return false;
        return true;
      })
      .sort((a, b) => b.date.localeCompare(a.date));

    const tbody = document.getElementById("expenseTableBody");
    const emptyState = document.getElementById("emptyExpensesState");

    if (filtered.length === 0) {
      tbody.innerHTML = "";
      emptyState.classList.remove("hidden");
      return;
    }

    emptyState.classList.add("hidden");
    tbody.innerHTML = filtered
      .map((e) => {
        const cat = catMap[e.categoryId] || { name: "Uncategorized", color: "#64748b" };
        return `
          <tr data-id="${escapeHtml(e.id)}">
            <td>${escapeHtml(e.date)}</td>
            <td>${escapeHtml(e.desc)}</td>
            <td>
              <span class="cat-pill">
                <span class="legend-dot" style="background:${escapeHtml(cat.color)};margin-right:0;"></span>
                ${escapeHtml(cat.name)}
              </span>
            </td>
            <td class="muted">${escapeHtml(e.mode || "UPI")}</td>
            <td class="num-col">${formatINR(e.amount, true)}</td>
            <td class="act-col">
              <button type="button" class="mini-btn edit-exp" title="Edit">&#9998;</button>
              <button type="button" class="mini-btn del del-exp" title="Delete">&times;</button>
            </td>
          </tr>
        `;
      })
      .join("");

    tbody.querySelectorAll(".edit-exp").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.closest("tr").dataset.id;
        const found = monthData.expenses.find((e) => e.id === id);
        if (found) openExpenseModal(found);
      });
    });

    tbody.querySelectorAll(".del-exp").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.closest("tr").dataset.id;
        monthData.expenses = monthData.expenses.filter((e) => e.id !== id);
        saveState();
        render();
        showToast("Expense deleted.");
      });
    });
  }

  // Charts
  function renderChart(monthData, metrics) {
    const viewport = document.getElementById("chartViewport");
    if (state.activeChart === "breakdown") {
      renderDonutChart(viewport, monthData, metrics);
    } else if (state.activeChart === "trend") {
      renderTrendChart(viewport);
    } else {
      renderRuleView(viewport, monthData, metrics);
    }
  }

  function renderDonutChart(viewport, monthData, metrics) {
    const slices = monthData.categories
      .map((c) => ({
        name: c.name,
        color: c.color || "#3b82f6",
        value: metrics.catSpend[c.id] || 0,
      }))
      .filter((s) => s.value > 0)
      .sort((a, b) => b.value - a.value);

    const total = slices.reduce((s, x) => s + x.value, 0);
    if (total <= 0) {
      viewport.innerHTML = `<div class="empty-state">Log expenses in this month to view category distribution.</div>`;
      return;
    }

    const r = 74;
    const cx = 105;
    const cy = 105;
    const circumference = 2 * Math.PI * r;
    let offset = 0;

    const circles = slices
      .map((s) => {
        const frac = s.value / total;
        const dash = frac * circumference;
        const el = `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${escapeHtml(s.color)}" stroke-width="26" stroke-dasharray="${dash.toFixed(2)} ${(circumference - dash).toFixed(2)}" stroke-dashoffset="${(-offset).toFixed(2)}" transform="rotate(-90 ${cx} ${cy})"><title>${escapeHtml(s.name)}: ${formatINR(s.value)} (${(frac * 100).toFixed(1)}%)</title></circle>`;
        offset += dash;
        return el;
      })
      .join("");

    const legendRows = slices
      .map((s) => {
        const pct = ((s.value / total) * 100).toFixed(1);
        return `
          <div class="donut-legend-row">
            <div class="donut-legend-left">
              <span class="legend-dot" style="background:${escapeHtml(s.color)};margin-right:0;flex-shrink:0;"></span>
              <span class="donut-legend-name">${escapeHtml(s.name)}</span>
            </div>
            <span class="tabular"><strong>${formatINR(s.value)}</strong> <span class="muted">(${pct}%)</span></span>
          </div>
        `;
      })
      .join("");

    viewport.innerHTML = `
      <div class="donut-wrap">
        <svg viewBox="0 0 210 210" width="210" height="210" aria-label="Category spending donut chart">
          <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="var(--bg-subtle)" stroke-width="26" />
          ${circles}
          <text x="${cx}" y="${cy - 4}" text-anchor="middle" fill="var(--text-muted)" font-size="11" font-weight="600">TOTAL SPENT</text>
          <text x="${cx}" y="${cy + 16}" text-anchor="middle" fill="var(--text)" font-size="16" font-weight="800">${escapeHtml(formatINR(total))}</text>
        </svg>
        <div class="donut-legend">${legendRows}</div>
      </div>
    `;
  }

  function renderTrendChart(viewport) {
    const keys = [];
    for (let i = -5; i <= 0; i++) {
      keys.push(shiftMonthKey(state.activeMonth, i));
    }

    const points = keys.map((k) => {
      const m = state.months[k];
      if (!m) return { key: k, label: formatMonthLabel(k), net: 0, spent: 0, saved: 0 };
      const met = computeMonthMetrics(m);
      return {
        key: k,
        label: formatMonthLabel(k),
        net: met.netPay,
        spent: met.totalSpent,
        saved: met.trueSavings,
      };
    });

    const maxVal = Math.max(1000, ...points.flatMap((p) => [p.net, p.spent, p.saved]));
    const W = 540;
    const H = 240;
    const padL = 56;
    const padR = 14;
    const padT = 18;
    const padB = 34;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;
    const groupW = plotW / points.length;
    const barW = Math.min(18, (groupW - 18) / 3);

    const gridLines = [0, 0.25, 0.5, 0.75, 1]
      .map((t) => {
        const y = padT + plotH * (1 - t);
        const val = maxVal * t;
        const shortVal = val >= 100000 ? `₹${(val / 100000).toFixed(1)}L` : val >= 1000 ? `₹${Math.round(val / 1000)}k` : `₹${Math.round(val)}`;
        return `
          <line x1="${padL}" y1="${y.toFixed(1)}" x2="${W - padR}" y2="${y.toFixed(1)}" stroke="var(--border)" stroke-dasharray="3,3" />
          <text x="${padL - 8}" y="${(y + 4).toFixed(1)}" text-anchor="end" fill="var(--text-muted)" font-size="10">${shortVal}</text>
        `;
      })
      .join("");

    const bars = points
      .map((p, i) => {
        const gx = padL + i * groupW + (groupW - barW * 3 - 6) / 2;
        const hNet = (p.net / maxVal) * plotH;
        const hSpent = (p.spent / maxVal) * plotH;
        const hSaved = (Math.max(0, p.saved) / maxVal) * plotH;

        const r1 = `<rect x="${gx.toFixed(1)}" y="${(padT + plotH - hNet).toFixed(1)}" width="${barW}" height="${hNet.toFixed(1)}" rx="3" fill="#10b981"><title>${p.label} Net Pay: ${formatINR(p.net)}</title></rect>`;
        const r2 = `<rect x="${(gx + barW + 3).toFixed(1)}" y="${(padT + plotH - hSpent).toFixed(1)}" width="${barW}" height="${hSpent.toFixed(1)}" rx="3" fill="#3b82f6"><title>${p.label} Spent: ${formatINR(p.spent)}</title></rect>`;
        const r3 = `<rect x="${(gx + (barW + 3) * 2).toFixed(1)}" y="${(padT + plotH - hSaved).toFixed(1)}" width="${barW}" height="${hSaved.toFixed(1)}" rx="3" fill="#14b8a6"><title>${p.label} Savings + SIP: ${formatINR(p.saved)}</title></rect>`;
        const lbl = `<text x="${(padL + i * groupW + groupW / 2).toFixed(1)}" y="${H - 10}" text-anchor="middle" fill="${p.key === state.activeMonth ? "var(--text)" : "var(--text-muted)"}" font-size="11" font-weight="${p.key === state.activeMonth ? "700" : "500"}">${escapeHtml(p.label)}</text>`;
        return r1 + r2 + r3 + lbl;
      })
      .join("");

    viewport.innerHTML = `
      <div style="width:100%;">
        <svg viewBox="0 0 ${W} ${H}" width="100%" height="245" aria-label="6-month cashflow trend chart">
          ${gridLines}
          ${bars}
        </svg>
        <div class="flow-legend" style="justify-content:center;margin-top:4px;">
          <span><span class="legend-dot" style="background:#10b981"></span>Net Take-Home</span>
          <span><span class="legend-dot" style="background:#3b82f6"></span>Total Spent</span>
          <span><span class="legend-dot" style="background:#14b8a6"></span>Savings + SIPs</span>
        </div>
      </div>
    `;
  }

  function renderRuleView(viewport, monthData, metrics) {
    const buckets = { Needs: 0, Wants: 0, Savings: 0 };
    for (const c of monthData.categories) {
      const amt = metrics.catSpend[c.id] || 0;
      if (c.bucket === "Needs") buckets.Needs += amt;
      else if (c.bucket === "Wants") buckets.Wants += amt;
      else buckets.Savings += amt;
    }
    const unspentCash = Math.max(0, metrics.remaining);
    const totalSavingsBucket = buckets.Savings + unspentCash;

    const net = Math.max(1, metrics.netPay);
    const specs = [
      { label: "Needs (Rent, Bills, EMIs, Food)", target: 50, actual: buckets.Needs, color: "#3b82f6" },
      { label: "Wants (Dining, Shopping, Leisure)", target: 30, actual: buckets.Wants, color: "#f59e0b" },
      { label: "Savings & Investments (SIPs + Cash Left)", target: 20, actual: totalSavingsBucket, color: "#10b981" },
    ];

    viewport.innerHTML = `
      <div class="rule-wrap">
        ${specs
          .map((s) => {
            const actualPct = metrics.netPay > 0 ? (s.actual / net) * 100 : 0;
            const targetAmt = (metrics.netPay * s.target) / 100;
            return `
              <div class="rule-card">
                <div class="rule-head">
                  <strong>${escapeHtml(s.label)}</strong>
                  <span class="tabular"><strong>${actualPct.toFixed(1)}%</strong> <span class="muted">/ ${s.target}% target (${formatINR(targetAmt)})</span></span>
                </div>
                <div class="progress-track">
                  <div class="progress-fill" style="width:${Math.min(100, actualPct).toFixed(1)}%;background:${s.color}"></div>
                </div>
                <div class="category-row-foot">
                  <span>Actual: <strong>${formatINR(s.actual)}</strong></span>
                  <span>Target: ${formatINR(targetAmt)}</span>
                </div>
              </div>
            `;
          })
          .join("")}
      </div>
    `;
  }

  function render() {
    renderTheme();
    document.getElementById("monthPicker").value = state.activeMonth;

    const qeDate = document.getElementById("qeDate");
    if (!qeDate.value || !qeDate.value.startsWith(state.activeMonth)) {
      const day = String(Math.min(28, new Date().getDate())).padStart(2, "0");
      qeDate.value = `${state.activeMonth}-${day}`;
    }

    const monthData = getActiveMonthData();
    const metrics = computeMonthMetrics(monthData);

    renderProfile(monthData);
    renderKPIs(metrics);
    renderSalarySection(monthData, metrics);
    renderCategories(monthData, metrics);
    syncCategorySelects(monthData);
    renderExpenses(monthData);
    renderChart(monthData, metrics);
  }

  // Event Wiring
  document.getElementById("themeToggleBtn").addEventListener("click", () => {
    state.theme = state.theme === "dark" ? "light" : "dark";
    saveState();
    renderTheme();
  });

  document.getElementById("editProfileBtn").addEventListener("click", openProfileModal);

  document.getElementById("monthPicker").addEventListener("change", (e) => {
    if (e.target.value) {
      state.activeMonth = e.target.value;
      saveState();
      render();
    }
  });

  document.getElementById("prevMonthBtn").addEventListener("click", () => {
    state.activeMonth = shiftMonthKey(state.activeMonth, -1);
    saveState();
    render();
  });

  document.getElementById("nextMonthBtn").addEventListener("click", () => {
    state.activeMonth = shiftMonthKey(state.activeMonth, 1);
    saveState();
    render();
  });

  document.getElementById("copyPrevMonthBtn").addEventListener("click", () => {
    const prevKey = shiftMonthKey(state.activeMonth, -1);
    const prev = state.months[prevKey];
    if (!prev) {
      showToast("No previous month data found to copy.", true);
      return;
    }
    const cur = getActiveMonthData();
    cur.salaryItems = prev.salaryItems.map((i) => ({ ...i, id: uid("sal") }));
    cur.categories = prev.categories.map((c) => ({ ...c }));
    saveState();
    render();
    showToast(`Copied salary & category limits from ${formatMonthLabel(prevKey)}.`);
  });

  document.getElementById("addIncomeBtn").addEventListener("click", () => openSalaryItemModal(null, "earning"));
  document.getElementById("quickAddSalaryItemBtn").addEventListener("click", () => openSalaryItemModal(null, "earning"));
  document.getElementById("addCategoryBtn").addEventListener("click", () => openCategoryModal(null));
  document.getElementById("addExpenseBtn").addEventListener("click", () => openExpenseModal(null));

  document.getElementById("quickExpenseForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const monthData = getActiveMonthData();
    const date = document.getElementById("qeDate").value;
    const desc = document.getElementById("qeDesc").value.trim();
    const categoryId = document.getElementById("qeCategory").value;
    const mode = document.getElementById("qeMode").value;
    const amount = Number(document.getElementById("qeAmount").value);

    if (!desc || !(amount > 0)) return;
    monthData.expenses.push({
      id: uid("exp"),
      date,
      desc,
      categoryId,
      mode,
      amount,
    });
    document.getElementById("qeDesc").value = "";
    document.getElementById("qeAmount").value = "";
    saveState();
    render();
    showToast("Expense logged.");
  });

  document.getElementById("searchExpenseInput").addEventListener("input", () => renderExpenses(getActiveMonthData()));
  document.getElementById("filterCategorySelect").addEventListener("change", () => renderExpenses(getActiveMonthData()));
  document.getElementById("filterModeSelect").addEventListener("change", () => renderExpenses(getActiveMonthData()));

  document.getElementById("clearMonthExpensesBtn").addEventListener("click", () => {
    const monthData = getActiveMonthData();
    if (monthData.expenses.length === 0) {
      showToast("No expenses to clear this month.");
      return;
    }
    if (confirm(`Clear all ${monthData.expenses.length} expenses for ${state.activeMonth}?`)) {
      monthData.expenses = [];
      saveState();
      render();
      showToast("Cleared this month's expenses.");
    }
  });

  document.querySelectorAll(".tab-pill").forEach((pill) => {
    pill.addEventListener("click", () => {
      document.querySelectorAll(".tab-pill").forEach((p) => {
        p.classList.remove("active");
        p.setAttribute("aria-selected", "false");
      });
      pill.classList.add("active");
      pill.setAttribute("aria-selected", "true");
      state.activeChart = pill.dataset.chart;
      const monthData = getActiveMonthData();
      renderChart(monthData, computeMonthMetrics(monthData));
    });
  });

  // Export CSV
  document.getElementById("exportCsvBtn").addEventListener("click", () => {
    const monthData = getActiveMonthData();
    const catMap = Object.fromEntries(monthData.categories.map((c) => [c.id, c.name]));
    const rows = [["Date", "Description", "Category", "Payment Mode", "Amount (INR)"]];
    for (const e of monthData.expenses) {
      rows.push([
        e.date,
        `"${String(e.desc).replaceAll('"', '""')}"`,
        `"${String(catMap[e.categoryId] || "Uncategorized").replaceAll('"', '""')}"`,
        e.mode || "UPI",
        String(e.amount),
      ]);
    }
    const csv = rows.map((r) => r.join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `budget-expenses-${state.activeMonth}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast(`Exported ${monthData.expenses.length} expenses to CSV.`);
  });

  // Backup JSON
  document.getElementById("exportJsonBtn").addEventListener("click", () => {
    const payload = JSON.stringify(
      {
        exportedAt: new Date().toISOString(),
        theme: state.theme,
        activeMonth: state.activeMonth,
        profile: state.profile,
        months: state.months,
      },
      null,
      2
    );
    const blob = new Blob([payload], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `salary-budget-backup-${state.activeMonth}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast("Downloaded full JSON backup.");
  });

  // Restore JSON
  document.getElementById("importJsonInput").addEventListener("change", (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        if (!parsed || typeof parsed !== "object" || !parsed.months) {
          throw new Error("Invalid backup structure");
        }
        state.months = parsed.months;
        if (parsed.profile) state.profile = { ...DEFAULT_PROFILE, ...parsed.profile };
        if (parsed.activeMonth) state.activeMonth = parsed.activeMonth;
        if (parsed.theme === "light" || parsed.theme === "dark") state.theme = parsed.theme;
        saveState();
        render();
        showToast("Backup restored successfully.");
      } catch (err) {
        showToast("Invalid JSON backup file.", true);
      } finally {
        e.target.value = "";
      }
    };
    reader.readAsText(file);
  });

  // Reset Salary to clean payslip structure
  document.getElementById("resetTemplateBtn").addEventListener("click", () => {
    if (confirm("Reset all saved months to your clean salary structure (all salary fields set to ₹0) and clear logged expenses?")) {
      state.profile = { ...DEFAULT_PROFILE };
      state.months = buildInitialMonths();
      saveState();
      render();
      showToast("Reset to clean salary structure.");
    }
  });

  // Auth UI & Session Management
  const authOverlay = document.getElementById("authOverlay");
  const authForm = document.getElementById("authForm");
  const authTabLogin = document.getElementById("authTabLogin");
  const authTabRegister = document.getElementById("authTabRegister");
  const authUsernameInput = document.getElementById("authUsername");
  const authPasswordInput = document.getElementById("authPassword");
  const authConfirmWrap = document.getElementById("authConfirmWrap");
  const authPasswordConfirmInput = document.getElementById("authPasswordConfirm");
  const authErrorBox = document.getElementById("authError");
  const authSubmitBtn = document.getElementById("authSubmitBtn");
  const authUserBadge = document.getElementById("authUserBadge");
  const logoutBtn = document.getElementById("logoutBtn");

  let authMode = "login";

  function setAuthMode(mode, preserveError = false) {
    authMode = mode === "register" ? "register" : "login";
    const isRegister = authMode === "register";
    authTabLogin.classList.toggle("active", !isRegister);
    authTabLogin.setAttribute("aria-selected", String(!isRegister));
    authTabRegister.classList.toggle("active", isRegister);
    authTabRegister.setAttribute("aria-selected", String(isRegister));
    authConfirmWrap.classList.toggle("hidden", !isRegister);
    authPasswordConfirmInput.required = isRegister;
    authPasswordInput.autocomplete = isRegister ? "new-password" : "current-password";
    authSubmitBtn.textContent = isRegister ? "Create Account" : "Sign In";
    if (!preserveError) {
      showAuthError("");
    }
  }

  function showAuthError(message) {
    if (!message) {
      authErrorBox.textContent = "";
      authErrorBox.classList.add("hidden");
    } else {
      authErrorBox.textContent = message;
      authErrorBox.classList.remove("hidden");
    }
  }

  function updateAuthHeaderUI() {
    if (authToken && authUser) {
      authUserBadge.textContent = `@${authUser.username}`;
      authUserBadge.classList.remove("hidden");
      logoutBtn.classList.remove("hidden");
    } else {
      authUserBadge.textContent = "";
      authUserBadge.classList.add("hidden");
      logoutBtn.classList.add("hidden");
      setSyncStatus("", "Local");
    }
  }

  function showAuthOverlay(errorMsg = "") {
    showAuthError(errorMsg);
    authOverlay.classList.remove("hidden");
    authUsernameInput.focus();
  }

  function hideAuthOverlay() {
    showAuthError("");
    authOverlay.classList.add("hidden");
  }

  function clearAuthSession(errorMsg = "") {
    if (syncTimer) {
      clearTimeout(syncTimer);
      syncTimer = null;
    }
    authToken = "";
    authUser = null;
    localStorage.removeItem(AUTH_TOKEN_KEY);
    localStorage.removeItem(AUTH_USER_KEY);
    updateAuthHeaderUI();
    showAuthOverlay(errorMsg);
  }

  async function loadFromServerAndRender() {
    const meData = await apiFetch("/api/auth/me");
    authUser = meData.user;
    localStorage.setItem(AUTH_USER_KEY, JSON.stringify(authUser));
    updateAuthHeaderUI();

    const budgetData = await apiFetch("/api/budget");
    if (budgetData.state && budgetData.state.months && Object.keys(budgetData.state.months).length > 0) {
      applyStatePayload(budgetData.state);
      saveLocalState();
      setSyncStatus("synced", "Synced");
    } else {
      state.activeMonth = getCurrentMonthKey();
      state.profile = { ...DEFAULT_PROFILE };
      state.months = buildInitialMonths();
      saveLocalState();
      await pushStateToServer();
    }
    render();
  }

  authTabLogin.addEventListener("click", () => setAuthMode("login"));
  authTabRegister.addEventListener("click", () => setAuthMode("register"));

  authForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const username = authUsernameInput.value.trim();
    const password = authPasswordInput.value;
    const passwordConfirm = authPasswordConfirmInput.value;

    if (authMode === "register" && password !== passwordConfirm) {
      showAuthError("Passwords do not match.");
      return;
    }

    showAuthError("");
    authSubmitBtn.disabled = true;
    authSubmitBtn.textContent = authMode === "register" ? "Creating account..." : "Signing in...";

    try {
      const endpoint = authMode === "register" ? "/api/auth/register" : "/api/auth/login";
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Authentication failed.");
      }

      authToken = data.token;
      authUser = data.user;
      localStorage.setItem(AUTH_TOKEN_KEY, authToken);
      localStorage.setItem(AUTH_USER_KEY, JSON.stringify(authUser));

      authPasswordInput.value = "";
      authPasswordConfirmInput.value = "";
      await loadFromServerAndRender();
      hideAuthOverlay();
      showToast(`Signed in as @${authUser.username}`);
    } catch (err) {
      showAuthError(err.message || "Could not authenticate.");
    } finally {
      authSubmitBtn.disabled = false;
      setAuthMode(authMode, true);
    }
  });

  logoutBtn.addEventListener("click", () => {
    clearAuthSession("");
    state.activeMonth = getCurrentMonthKey();
    state.profile = { ...DEFAULT_PROFILE };
    state.months = buildInitialMonths();
    render();
    showToast("Signed out.");
  });

  // Init
  async function initApp() {
    loadState();
    render();
    updateAuthHeaderUI();

    if (!authToken) {
      showAuthOverlay();
      return;
    }

    try {
      await loadFromServerAndRender();
      hideAuthOverlay();
    } catch (err) {
      console.warn("Initial session check failed:", err);
      if (authToken) {
        clearAuthSession();
      }
    }
  }

  initApp();
})();
