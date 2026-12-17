/* ===== Expense Tracker — UI logic ===== */
(() => {
  if (!Store.session()) {
    location.replace("index.html");
    return;
  }
  Store.load();

  /* ---------- helpers ---------- */
  const $ = (s) => document.querySelector(s);
  const $$ = (s) => Array.from(document.querySelectorAll(s));
  const esc = (s) =>
    String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const money = Store.formatMoney;
  const sum = (list) => list.reduce((a, t) => a + t.amount, 0);
  const today = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  const todayStr = `${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`;

  let viewMonth = Store.monthKey(today);
  let currentView = "dashboard";
  const charts = {};

  function toast(msg) {
    const t = $("#toast");
    t.textContent = msg;
    t.classList.add("show");
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => t.classList.remove("show"), 2200);
  }

  const catPill = (id) => {
    const c = Store.categoryById(id);
    return c
      ? `<span class="cat-pill"><span class="dot" style="background:${esc(c.color)}"></span>${esc(c.name)}</span>`
      : "—";
  };

  const monthLabel = (key) => {
    const [y, m] = key.split("-").map(Number);
    return new Date(y, m - 1, 1).toLocaleDateString("en-US", { month: "short", year: "numeric" });
  };

  const monthTx = (key) => Store.transactions().filter((t) => t.date.startsWith(key));

  const spentInMonth = (categoryId, key) =>
    sum(monthTx(key).filter((t) => t.type === "expense" && t.categoryId === categoryId));

  /* ---------- theme ---------- */
  function applyTheme(theme) {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem("pet_theme", theme);
    $("#themeBtn").textContent = theme === "dark" ? "☀️ Light mode" : "🌙 Dark mode";
    if (currentView === "dashboard") renderDashboard();
  }
  const toggleTheme = () =>
    applyTheme(document.documentElement.dataset.theme === "dark" ? "light" : "dark");

  /* ---------- navigation ---------- */
  const titles = { dashboard: "Dashboard", transactions: "Transactions", budgets: "Budgets", categories: "Categories" };

  function showView(name) {
    if (!titles[name]) name = "dashboard";
    currentView = name;
    $$(".view").forEach((v) => v.classList.toggle("active", v.id === "view-" + name));
    $$("#nav a").forEach((a) => a.classList.toggle("active", a.dataset.view === name));
    $("#pageTitle").textContent = titles[name];
    $("#monthPicker").style.display = name === "dashboard" || name === "budgets" ? "" : "none";
    $("#addTxBtn").style.display = name === "categories" || name === "budgets" ? "none" : "";
    render();
  }

  function render() {
    if (currentView === "dashboard") renderDashboard();
    if (currentView === "transactions") renderTransactions();
    if (currentView === "budgets") renderBudgets();
    if (currentView === "categories") renderCategories();
  }

  /* ---------- tables ---------- */
  function txTableHTML(list, withActions) {
    if (!list.length) return `<div class="empty">No transactions found.</div>`;
    const rows = list
      .map(
        (t) => `
      <tr>
        <td>${esc(t.date)}</td>
        <td>${catPill(t.categoryId)}</td>
        <td class="note">${esc(t.note || "")}</td>
        ${withActions ? `<td>${esc(t.payment || "")}</td>` : ""}
        <td class="amount ${t.type}">${t.type === "income" ? "+" : "−"} ${money(t.amount)}</td>
        ${
          withActions
            ? `<td><div class="row-actions">
                 <button class="btn btn-ghost btn-sm" data-edit-tx="${t.id}">Edit</button>
                 <button class="btn btn-danger btn-sm" data-del-tx="${t.id}">Delete</button>
               </div></td>`
            : ""
        }
      </tr>`
      )
      .join("");
    return `<table>
      <thead><tr>
        <th>Date</th><th>Category</th><th>Note</th>${withActions ? "<th>Payment</th>" : ""}
        <th class="amount">Amount</th>${withActions ? "<th></th>" : ""}
      </tr></thead><tbody>${rows}</tbody></table>`;
  }

  /* ---------- dashboard ---------- */
  function chartColors() {
    const cs = getComputedStyle(document.documentElement);
    return {
      text: cs.getPropertyValue("--muted").trim(),
      grid: cs.getPropertyValue("--border").trim(),
      surface: cs.getPropertyValue("--surface").trim(),
      income: cs.getPropertyValue("--income").trim(),
      expense: cs.getPropertyValue("--expense").trim(),
    };
  }

  function renderDashboard() {
    const txs = monthTx(viewMonth);
    const income = sum(txs.filter((t) => t.type === "income"));
    const expense = sum(txs.filter((t) => t.type === "expense"));
    const balance = income - expense;

    $("#sIncome").textContent = money(income);
    $("#sExpense").textContent = money(expense);
    const bal = $("#sBalance");
    bal.textContent = money(balance);
    bal.className = "value " + (balance >= 0 ? "income" : "expense");
    $("#sSavings").textContent = income > 0 ? `You kept ${Math.round((balance / income) * 100)}% of your income` : "no income recorded";

    $("#recentTable").innerHTML = txTableHTML(txs.slice(0, 6), false);
    renderBudgetMini();
    renderCharts(txs);
  }

  function renderCharts(txs) {
    if (typeof Chart === "undefined") {
      $("#catChartEmpty").hidden = false;
      $("#catChartEmpty").textContent = "Charts could not load (check your internet connection).";
      return;
    }
    const col = chartColors();
    Chart.defaults.color = col.text;
    Chart.defaults.font.family = '"Segoe UI", system-ui, sans-serif';

    // Doughnut: spending by category
    const byCat = {};
    txs.filter((t) => t.type === "expense").forEach((t) => (byCat[t.categoryId] = (byCat[t.categoryId] || 0) + t.amount));
    const ids = Object.keys(byCat).sort((a, b) => byCat[b] - byCat[a]);
    $("#catChartEmpty").hidden = ids.length > 0;
    $("#catChart").parentElement.style.display = ids.length ? "" : "none";
    if (charts.cat) charts.cat.destroy();
    if (ids.length) {
      charts.cat = new Chart($("#catChart"), {
        type: "doughnut",
        data: {
          labels: ids.map((id) => Store.categoryById(id)?.name || "Unknown"),
          datasets: [
            {
              data: ids.map((id) => byCat[id]),
              backgroundColor: ids.map((id) => Store.categoryById(id)?.color || "#888"),
              borderColor: col.surface,
              borderWidth: 3,
            },
          ],
        },
        options: {
          maintainAspectRatio: false,
          cutout: "62%",
          plugins: {
            legend: { position: "right", labels: { boxWidth: 12, padding: 12 } },
            tooltip: { callbacks: { label: (c) => ` ${c.label}: ${money(c.parsed)}` } },
          },
        },
      });
    }

    // Bars: last 6 months
    const [vy, vm] = viewMonth.split("-").map(Number);
    const keys = [];
    for (let i = 5; i >= 0; i--) keys.push(Store.monthKey(new Date(vy, vm - 1 - i, 1)));
    const all = Store.transactions();
    const totals = (type) =>
      keys.map((k) => sum(all.filter((t) => t.type === type && t.date.startsWith(k))));
    if (charts.trend) charts.trend.destroy();
    charts.trend = new Chart($("#trendChart"), {
      type: "bar",
      data: {
        labels: keys.map(monthLabel),
        datasets: [
          { label: "Income", data: totals("income"), backgroundColor: col.income, borderRadius: 6 },
          { label: "Expenses", data: totals("expense"), backgroundColor: col.expense, borderRadius: 6 },
        ],
      },
      options: {
        maintainAspectRatio: false,
        scales: {
          x: { grid: { display: false } },
          y: { beginAtZero: true, grid: { color: col.grid }, ticks: { callback: (v) => v.toLocaleString("en-US") } },
        },
        plugins: {
          legend: { position: "bottom", labels: { boxWidth: 12 } },
          tooltip: { callbacks: { label: (c) => ` ${c.dataset.label}: ${money(c.parsed.y)}` } },
        },
      },
    });
  }

  /* ---------- budgets ---------- */
  function budgetInfo(b) {
    const spent = spentInMonth(b.categoryId, viewMonth);
    const pct = b.limit > 0 ? (spent / b.limit) * 100 : 0;
    const level = pct >= 100 ? "over" : pct >= 80 ? "warn" : "ok";
    const label = level === "over" ? "Over budget" : level === "warn" ? "Almost there" : "On track";
    return { spent, pct, level, label, left: b.limit - spent };
  }

  function renderBudgetMini() {
    const list = Store.budgets();
    if (!list.length) {
      $("#budgetMini").innerHTML = `<div class="empty">No budgets yet.<br />Set one to track your limits.</div>`;
      return;
    }
    $("#budgetMini").innerHTML = list
      .map((b) => {
        const i = budgetInfo(b);
        return `<div class="mini-budget">
          <div class="budget-top">${catPill(b.categoryId)}<span class="badge ${i.level}">${Math.round(i.pct)}%</span></div>
          <div class="progress ${i.level}"><span style="width:${Math.min(i.pct, 100)}%"></span></div>
          <div class="budget-meta"><span>${money(i.spent)}</span><span>of ${money(b.limit)}</span></div>
        </div>`;
      })
      .join("");
  }

  function renderBudgets() {
    const list = Store.budgets();
    if (!list.length) {
      $("#budgetGrid").innerHTML = `<div class="card empty" style="grid-column:1/-1">No budgets yet. Click “Add budget” to set your first monthly limit.</div>`;
      return;
    }
    $("#budgetGrid").innerHTML = list
      .map((b) => {
        const i = budgetInfo(b);
        return `<div class="card">
          <div class="budget-top">${catPill(b.categoryId)}<span class="badge ${i.level}">${i.label}</span></div>
          <div class="progress ${i.level}"><span style="width:${Math.min(i.pct, 100)}%"></span></div>
          <div class="budget-meta"><span>${money(i.spent)} spent</span><span>${Math.round(i.pct)}%</span></div>
          <div class="budget-meta"><span>Limit ${money(b.limit)}</span>
            <span class="${i.left < 0 ? "expense" : ""}">${i.left >= 0 ? money(i.left) + " left" : money(-i.left) + " over"}</span></div>
          <div class="row-actions" style="margin-top:0.9rem">
            <button class="btn btn-ghost btn-sm" data-edit-budget="${b.id}">Edit</button>
            <button class="btn btn-danger btn-sm" data-del-budget="${b.id}">Delete</button>
          </div>
        </div>`;
      })
      .join("");
  }

  /* ---------- transactions view ---------- */
  function fillCategoryFilter() {
    const sel = $("#fCategory");
    const keep = sel.value;
    sel.innerHTML =
      `<option value="">All categories</option>` +
      Store.categories().map((c) => `<option value="${c.id}">${esc(c.name)}</option>`).join("");
    sel.value = keep;
  }

  function renderTransactions() {
    fillCategoryFilter();
    const q = $("#fSearch").value.trim().toLowerCase();
    const type = $("#fType").value;
    const cat = $("#fCategory").value;
    const month = $("#fMonth").value;
    const list = Store.transactions().filter((t) => {
      if (type && t.type !== type) return false;
      if (cat && t.categoryId !== cat) return false;
      if (month && !t.date.startsWith(month)) return false;
      if (q) {
        const hay = ((t.note || "") + " " + (Store.categoryById(t.categoryId)?.name || "") + " " + (t.payment || "")).toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    $("#txTable").innerHTML = txTableHTML(list, true);
  }

  /* ---------- categories view ---------- */
  function renderCategories() {
    const card = (c) => `<div class="card cat-card">
        <div class="cat-pill"><span class="dot" style="background:${esc(c.color)};width:14px;height:14px"></span>
          <div><strong>${esc(c.name)}</strong></div></div>
        <div class="row-actions">
          <button class="btn btn-ghost btn-sm" data-edit-cat="${c.id}">Edit</button>
          <button class="btn btn-danger btn-sm" data-del-cat="${c.id}">✕</button>
        </div></div>`;
    const cats = Store.categories();
    $("#catGridExpense").innerHTML = cats.filter((c) => c.type === "expense").map(card).join("");
    $("#catGridIncome").innerHTML = cats.filter((c) => c.type === "income").map(card).join("");
  }

  /* ---------- dialogs ---------- */
  function openDialog(d) {
    d.showModal();
  }
  $$("dialog").forEach((d) => {
    d.addEventListener("click", (e) => {
      if (e.target === d || e.target.hasAttribute("data-close")) d.close();
    });
  });

  // Transaction dialog
  let editingTx = null;

  function fillTxCategories(selectedId) {
    const type = document.querySelector('input[name="type"]:checked').value;
    const sel = $("#txCategory");
    sel.innerHTML = Store.categories()
      .filter((c) => c.type === type)
      .map((c) => `<option value="${c.id}">${esc(c.name)}</option>`)
      .join("");
    if (selectedId) sel.value = selectedId;
  }

  function openTxDialog(tx) {
    editingTx = tx || null;
    $("#txDialogTitle").textContent = tx ? "Edit transaction" : "Add transaction";
    $("#txError").textContent = "";
    $("#txPayment").innerHTML = Store.PAYMENT_METHODS.map((p) => `<option>${p}</option>`).join("");
    document.querySelector(`input[name="type"][value="${tx ? tx.type : "expense"}"]`).checked = true;
    fillTxCategories(tx && tx.categoryId);
    $("#txAmount").value = tx ? tx.amount : "";
    $("#txDate").value = tx ? tx.date : todayStr;
    $("#txPayment").value = tx && tx.payment ? tx.payment : Store.PAYMENT_METHODS[0];
    $("#txNote").value = tx ? tx.note || "" : "";
    openDialog($("#txDialog"));
  }

  $$('input[name="type"]').forEach((r) => r.addEventListener("change", () => fillTxCategories()));

  $("#txForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const amount = parseFloat($("#txAmount").value);
    const date = $("#txDate").value;
    const categoryId = $("#txCategory").value;
    if (!(amount > 0)) return ($("#txError").textContent = "Enter an amount greater than 0.");
    if (!date) return ($("#txError").textContent = "Choose a date.");
    if (!categoryId) return ($("#txError").textContent = "Choose a category (add one first).");
    Store.saveTransaction({
      id: editingTx ? editingTx.id : undefined,
      type: document.querySelector('input[name="type"]:checked').value,
      amount: Math.round(amount * 100) / 100,
      date,
      categoryId,
      payment: $("#txPayment").value,
      note: $("#txNote").value.trim(),
    });
    $("#txDialog").close();
    toast(editingTx ? "Transaction updated" : "Transaction added");
    render();
  });

  // Budget dialog
  let editingBudget = null;

  function openBudgetDialog(b) {
    editingBudget = b || null;
    $("#budgetDialogTitle").textContent = b ? "Edit budget" : "Add budget";
    $("#budgetError").textContent = "";
    const used = new Set(Store.budgets().map((x) => x.categoryId));
    const options = Store.categories().filter((c) => c.type === "expense" && (!used.has(c.id) || (b && b.categoryId === c.id)));
    if (!options.length) return toast("All expense categories already have a budget");
    $("#bCategory").innerHTML = options.map((c) => `<option value="${c.id}">${esc(c.name)}</option>`).join("");
    $("#bCategory").disabled = !!b;
    if (b) $("#bCategory").value = b.categoryId;
    $("#bLimit").value = b ? b.limit : "";
    openDialog($("#budgetDialog"));
  }

  $("#budgetForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const limit = parseFloat($("#bLimit").value);
    if (!(limit > 0)) return ($("#budgetError").textContent = "Enter a limit greater than 0.");
    try {
      Store.saveBudget({
        id: editingBudget ? editingBudget.id : undefined,
        categoryId: $("#bCategory").value,
        limit,
      });
    } catch (err) {
      return ($("#budgetError").textContent = err.message);
    }
    $("#budgetDialog").close();
    toast("Budget saved");
    render();
  });

  // Category dialog
  let editingCat = null;

  function openCatDialog(c) {
    editingCat = c || null;
    $("#catDialogTitle").textContent = c ? "Edit category" : "Add category";
    $("#catError").textContent = "";
    $("#cName").value = c ? c.name : "";
    $("#cType").value = c ? c.type : "expense";
    $("#cType").disabled = !!c;
    $("#cColor").value = c ? c.color : "#5b8def";
    openDialog($("#catDialog"));
  }

  $("#catForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const name = $("#cName").value.trim();
    if (name.length < 2) return ($("#catError").textContent = "Enter a category name.");
    const dup = Store.categories().some(
      (c) => c.name.toLowerCase() === name.toLowerCase() && c.type === $("#cType").value && (!editingCat || c.id !== editingCat.id)
    );
    if (dup) return ($("#catError").textContent = "A category with this name already exists.");
    Store.saveCategory({
      id: editingCat ? editingCat.id : undefined,
      name,
      type: $("#cType").value,
      color: $("#cColor").value,
    });
    $("#catDialog").close();
    toast("Category saved");
    render();
  });

  /* ---------- events ---------- */
  document.addEventListener("click", (e) => {
    const btn = e.target.closest("button");
    if (!btn) return;
    const d = btn.dataset;
    if (d.editTx) openTxDialog(Store.transactions().find((t) => t.id === d.editTx));
    else if (d.delTx) {
      if (confirm("Delete this transaction?")) {
        Store.deleteTransaction(d.delTx);
        toast("Transaction deleted");
        render();
      }
    } else if (d.editBudget) openBudgetDialog(Store.budgets().find((b) => b.id === d.editBudget));
    else if (d.delBudget) {
      if (confirm("Delete this budget?")) {
        Store.deleteBudget(d.delBudget);
        toast("Budget deleted");
        render();
      }
    } else if (d.editCat) openCatDialog(Store.categoryById(d.editCat));
    else if (d.delCat) {
      if (confirm("Delete this category?")) {
        try {
          Store.deleteCategory(d.delCat);
          toast("Category deleted");
          render();
        } catch (err) {
          alert(err.message);
        }
      }
    }
  });

  $("#addTxBtn").addEventListener("click", () => openTxDialog());
  $("#addBudgetBtn").addEventListener("click", () => openBudgetDialog());
  $("#addCatBtn").addEventListener("click", () => openCatDialog());
  $("#themeBtn").addEventListener("click", toggleTheme);
  $("#themeBtnMobile").addEventListener("click", toggleTheme);
  const logout = () => {
    Store.logout();
    location.href = "index.html";
  };
  $("#logoutBtn").addEventListener("click", logout);
  $("#logoutBtnMobile").addEventListener("click", logout);

  $("#monthPicker").addEventListener("change", (e) => {
    if (e.target.value) {
      viewMonth = e.target.value;
      render();
    }
  });
  ["#fSearch", "#fType", "#fCategory", "#fMonth"].forEach((s) => $(s).addEventListener("input", renderTransactions));
  $("#fReset").addEventListener("click", () => {
    $("#fSearch").value = "";
    $("#fType").value = "";
    $("#fCategory").value = "";
    $("#fMonth").value = "";
    renderTransactions();
  });

  window.addEventListener("hashchange", () => showView(location.hash.slice(1)));

  /* ---------- start ---------- */
  const user = Store.session();
  $("#userName").textContent = user.name;
  $("#userEmail").textContent = user.email;
  $("#monthPicker").value = viewMonth;
  $("#themeBtn").textContent = document.documentElement.dataset.theme === "dark" ? "☀️ Light mode" : "🌙 Dark mode";
  showView(location.hash.slice(1) || "dashboard");
})();
