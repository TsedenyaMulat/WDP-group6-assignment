/* ===== Data layer =====
   Right now everything is saved in the browser (localStorage) so the front end
   works on its own. When the back end is ready, only this file changes:
   each function will call the server API (fetch) instead of localStorage. */

const Store = (() => {
  const USERS_KEY = "pet_users";
  const SESSION_KEY = "pet_session";
  const DEMO_EMAIL = "demo@example.com";

  const uid = () => Math.random().toString(36).slice(2, 10);
  const pad = (n) => String(n).padStart(2, "0");
  const dateStr = (y, m, d) => `${y}-${pad(m + 1)}-${pad(d)}`;
  const monthKey = (date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}`;

  const PAYMENT_METHODS = ["Cash", "Telebirr", "CBE Birr", "Bank transfer", "Card"];

  const DEFAULT_CATEGORIES = [
    { name: "Food", type: "expense", color: "#f59e0b" },
    { name: "Transport", type: "expense", color: "#3b82f6" },
    { name: "Rent", type: "expense", color: "#8b5cf6" },
    { name: "Airtime & Internet", type: "expense", color: "#06b6d4" },
    { name: "Education", type: "expense", color: "#10b981" },
    { name: "Health", type: "expense", color: "#ef4444" },
    { name: "Entertainment", type: "expense", color: "#ec4899" },
    { name: "Other", type: "expense", color: "#94a3b8" },
    { name: "Salary", type: "income", color: "#34d399" },
    { name: "Freelance", type: "income", color: "#a3e635" },
  ];

  /* ---------- users & session ---------- */
  const getUsers = () => JSON.parse(localStorage.getItem(USERS_KEY) || "[]");
  const saveUsers = (u) => localStorage.setItem(USERS_KEY, JSON.stringify(u));

  function register(name, email, password) {
    email = email.trim().toLowerCase();
    const users = getUsers();
    if (users.some((u) => u.email === email)) throw new Error("This email is already registered.");
    users.push({ name: name.trim(), email, password }); // back end will store a password HASH
    saveUsers(users);
    localStorage.setItem(SESSION_KEY, email);
  }

  function login(email, password) {
    email = email.trim().toLowerCase();
    const user = getUsers().find((u) => u.email === email && u.password === password);
    if (!user) throw new Error("Wrong email or password.");
    localStorage.setItem(SESSION_KEY, email);
  }

  function loginDemo() {
    const users = getUsers();
    if (!users.some((u) => u.email === DEMO_EMAIL)) {
      users.push({ name: "Demo User", email: DEMO_EMAIL, password: "demo123" });
      saveUsers(users);
    }
    localStorage.setItem(SESSION_KEY, DEMO_EMAIL);
  }

  const session = () => {
    const email = localStorage.getItem(SESSION_KEY);
    return email ? getUsers().find((u) => u.email === email) || null : null;
  };
  const logout = () => localStorage.removeItem(SESSION_KEY);

  /* ---------- per-user data ---------- */
  let data = null;
  const dataKey = () => "pet_data_" + localStorage.getItem(SESSION_KEY);

  function buildSeed() {
    const categories = DEFAULT_CATEGORIES.map((c) => ({ id: uid(), ...c }));
    return { categories, transactions: [], budgets: [] };
  }

  function buildDemoData() {
    const d = buildSeed();
    const cat = (name) => d.categories.find((c) => c.name === name).id;
    const now = new Date();
    const add = (type, amount, category, y, m, day, note, pay) => {
      // skip future dates in the current month
      if (new Date(y, m, day) > now) return;
      d.transactions.push({ id: uid(), type, amount, categoryId: cat(category), date: dateStr(y, m, day), note, payment: pay });
    };
    for (let i = 0; i < 6; i++) {
      const dt = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const y = dt.getFullYear();
      const m = dt.getMonth();
      add("income", 18000, "Salary", y, m, 1, "Monthly salary", "Bank transfer");
      if (i % 2 === 0) add("income", 2500 + i * 300, "Freelance", y, m, 12, "Website project", "Telebirr");
      add("expense", 4500, "Rent", y, m, 3, "House rent", "Bank transfer");
      add("expense", 450 + i * 35, "Airtime & Internet", y, m, 5, "Mobile data package", "Telebirr");
      add("expense", 620 + i * 40, "Transport", y, m, 7, "Bajaj and minibus", "Cash");
      add("expense", 980 + i * 60, "Food", y, m, 8, "Groceries at the market", "Cash");
      add("expense", 340, "Food", y, m, 14, "Lunch with friends", "Cash");
      add("expense", 760 - i * 20, "Food", y, m, 20, "Injera, teff and vegetables", "Cash");
      add("expense", 300 + i * 25, "Entertainment", y, m, 10, "Cinema and snacks", "Cash");
      if (i % 2 === 1) add("expense", 850, "Health", y, m, 16, "Pharmacy", "Cash");
      add("expense", 600, "Education", y, m, 9, "Books and printing", "CBE Birr");
      add("expense", 200 + i * 15, "Other", y, m, 15, "Miscellaneous", "Cash");
    }
    d.budgets = [
      { id: uid(), categoryId: cat("Food"), limit: 2500 },
      { id: uid(), categoryId: cat("Transport"), limit: 800 },
      { id: uid(), categoryId: cat("Entertainment"), limit: 400 },
      { id: uid(), categoryId: cat("Airtime & Internet"), limit: 600 },
    ];
    return d;
  }

  function load() {
    const raw = localStorage.getItem(dataKey());
    if (raw) {
      data = JSON.parse(raw);
    } else {
      data = localStorage.getItem(SESSION_KEY) === DEMO_EMAIL ? buildDemoData() : buildSeed();
      persist();
    }
  }
  const persist = () => localStorage.setItem(dataKey(), JSON.stringify(data));

  /* ---------- categories ---------- */
  const categories = () => data.categories;
  const categoryById = (id) => data.categories.find((c) => c.id === id);

  function saveCategory(c) {
    if (c.id) Object.assign(categoryById(c.id), c);
    else data.categories.push({ ...c, id: uid() });
    persist();
  }
  function deleteCategory(id) {
    if (data.transactions.some((t) => t.categoryId === id))
      throw new Error("This category has transactions. Delete or move them first.");
    data.categories = data.categories.filter((c) => c.id !== id);
    data.budgets = data.budgets.filter((b) => b.categoryId !== id);
    persist();
  }

  /* ---------- transactions ---------- */
  const transactions = () => data.transactions.slice().sort((a, b) => b.date.localeCompare(a.date));

  function saveTransaction(t) {
    if (t.id) Object.assign(data.transactions.find((x) => x.id === t.id), t);
    else data.transactions.push({ ...t, id: uid() });
    persist();
  }
  function deleteTransaction(id) {
    data.transactions = data.transactions.filter((t) => t.id !== id);
    persist();
  }

  /* ---------- budgets ---------- */
  const budgets = () => data.budgets;

  function saveBudget(b) {
    if (b.id) Object.assign(data.budgets.find((x) => x.id === b.id), b);
    else {
      if (data.budgets.some((x) => x.categoryId === b.categoryId))
        throw new Error("A budget for this category already exists.");
      data.budgets.push({ ...b, id: uid() });
    }
    persist();
  }
  function deleteBudget(id) {
    data.budgets = data.budgets.filter((b) => b.id !== id);
    persist();
  }

  /* ---------- helpers ---------- */
  const formatMoney = (n) =>
    "ETB " + Number(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  return {
    PAYMENT_METHODS, monthKey, formatMoney,
    register, login, loginDemo, session, logout, load,
    categories, categoryById, saveCategory, deleteCategory,
    transactions, saveTransaction, deleteTransaction,
    budgets, saveBudget, deleteBudget,
  };
})();
