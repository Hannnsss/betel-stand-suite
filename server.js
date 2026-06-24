const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const PORT = Number(process.env.PORT || 8080);
const HOST = process.env.HOST || "0.0.0.0";
const ROOT = __dirname;
const PUBLIC_DIR = path.join(ROOT, "public");
const DATA_DIR = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(ROOT, "data");
const STORE_PATH = path.join(DATA_DIR, "store.json");
const TIME_ZONE = "Asia/Taipei";
const ADMIN_USERNAME = process.env.ADMIN_USERNAME || "admin";
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || "";
const AUTH_ENABLED = ADMIN_PASSWORD.length > 0;

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp"
};

const defaultStore = {
  settings: {
    storeName: "檳榔攤管理系統",
    currency: "TWD",
    timeZone: TIME_ZONE
  },
  products: [
    {
      id: "prod-classic-betel",
      name: "招牌檳榔",
      category: "檳榔",
      price: 50,
      cost: 28,
      stock: 120,
      lowStock: 30,
      active: true,
      updatedAt: nowIso()
    },
    {
      id: "prod-soft-betel",
      name: "菁仔",
      category: "檳榔",
      price: 30,
      cost: 17,
      stock: 90,
      lowStock: 25,
      active: true,
      updatedAt: nowIso()
    },
    {
      id: "prod-cigarette",
      name: "香菸",
      category: "香菸",
      price: 120,
      cost: 105,
      stock: 45,
      lowStock: 10,
      active: true,
      updatedAt: nowIso()
    },
    {
      id: "prod-water",
      name: "礦泉水",
      category: "飲料",
      price: 20,
      cost: 10,
      stock: 80,
      lowStock: 15,
      active: true,
      updatedAt: nowIso()
    }
  ],
  sales: [],
  purchases: [],
  expenses: [],
  adjustments: [],
  audit: []
};

function nowIso() {
  return new Date().toISOString();
}

function id(prefix) {
  return `${prefix}-${Date.now().toString(36)}-${crypto.randomBytes(3).toString("hex")}`;
}

function ensureStore() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(STORE_PATH)) {
    fs.writeFileSync(STORE_PATH, JSON.stringify(defaultStore, null, 2), "utf8");
  }
}

function readStore() {
  ensureStore();
  const raw = fs.readFileSync(STORE_PATH, "utf8");
  return JSON.parse(raw);
}

function writeStore(store) {
  fs.writeFileSync(STORE_PATH, JSON.stringify(store, null, 2), "utf8");
}

function commonHeaders(extra = {}) {
  return {
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "same-origin",
    "Content-Security-Policy": "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; object-src 'none'; base-uri 'self'; frame-ancestors 'none'",
    ...extra
  };
}

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, commonHeaders({
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store"
  }));
  res.end(body);
}

function sendError(res, status, message, details) {
  sendJson(res, status, { error: message, details });
}

function safeCompare(left, right) {
  const leftBuffer = Buffer.from(String(left));
  const rightBuffer = Buffer.from(String(right));
  if (leftBuffer.length !== rightBuffer.length) {
    return false;
  }
  return crypto.timingSafeEqual(leftBuffer, rightBuffer);
}

function isAuthorized(req) {
  if (!AUTH_ENABLED) {
    return true;
  }

  const header = req.headers.authorization || "";
  if (!header.startsWith("Basic ")) {
    return false;
  }

  const decoded = Buffer.from(header.slice(6), "base64").toString("utf8");
  const separator = decoded.indexOf(":");
  if (separator === -1) {
    return false;
  }

  const username = decoded.slice(0, separator);
  const password = decoded.slice(separator + 1);
  return safeCompare(username, ADMIN_USERNAME) && safeCompare(password, ADMIN_PASSWORD);
}

function requestAuth(res) {
  res.writeHead(401, commonHeaders({
    "Content-Type": "text/plain; charset=utf-8",
    "WWW-Authenticate": 'Basic realm="Betel Stand Suite", charset="UTF-8"',
    "Cache-Control": "no-store"
  }));
  res.end("Authentication required.");
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let body = "";
    req.on("data", chunk => {
      body += chunk;
      if (body.length > 1_000_000) {
        req.destroy();
        reject(new Error("Request body is too large."));
      }
    });
    req.on("end", () => {
      if (!body) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(body));
      } catch (error) {
        reject(new Error("JSON 格式不正確。"));
      }
    });
    req.on("error", reject);
  });
}

function dateKey(value = new Date(), timeZone = TIME_ZONE) {
  const date = value instanceof Date ? value : new Date(value);
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(date);
  const get = type => parts.find(part => part.type === type)?.value;
  return `${get("year")}-${get("month")}-${get("day")}`;
}

function cleanMoney(value, fallback = 0) {
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0) {
    return fallback;
  }
  return Math.round(number);
}

function cleanQty(value) {
  const number = Number(value);
  if (!Number.isFinite(number) || number <= 0) {
    return 0;
  }
  return Math.round(number * 1000) / 1000;
}

function normalizeText(value, fallback = "") {
  return String(value ?? "").trim() || fallback;
}

function findProduct(store, productId) {
  return store.products.find(product => product.id === productId);
}

function getSummary(store, day = dateKey(), range = "today") {
  const activeSales = store.sales.filter(sale => !sale.voidedAt);
  const scopedSales = range === "all"
    ? activeSales
    : activeSales.filter(sale => dateKey(sale.createdAt, store.settings.timeZone) === day);
  const scopedExpenses = range === "all"
    ? store.expenses
    : store.expenses.filter(expense => dateKey(expense.createdAt, store.settings.timeZone) === day);

  const salesTotal = scopedSales.reduce((sum, sale) => sum + sale.total, 0);
  const salesCost = scopedSales.reduce((sum, sale) => sum + sale.cost, 0);
  const grossProfit = salesTotal - salesCost;
  const expensesTotal = scopedExpenses.reduce((sum, expense) => sum + expense.amount, 0);
  const paymentTotals = scopedSales.reduce((totals, sale) => {
    totals[sale.paymentMethod] = (totals[sale.paymentMethod] || 0) + sale.total;
    return totals;
  }, {});

  return {
    day,
    range,
    salesCount: scopedSales.length,
    itemsSold: scopedSales.reduce((sum, sale) => {
      return sum + sale.items.reduce((itemSum, item) => itemSum + item.quantity, 0);
    }, 0),
    salesTotal,
    salesCost,
    grossProfit,
    expensesTotal,
    netProfit: grossProfit - expensesTotal,
    paymentTotals,
    inventoryValue: store.products.reduce((sum, product) => sum + product.stock * product.cost, 0),
    lowStockCount: store.products.filter(product => product.active && product.stock <= product.lowStock).length
  };
}

function compactState(store) {
  const today = dateKey(new Date(), store.settings.timeZone);
  const sortedSales = [...store.sales].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const sortedPurchases = [...store.purchases].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const sortedExpenses = [...store.expenses].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const sortedAdjustments = [...store.adjustments].sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  return {
    settings: store.settings,
    today,
    summary: getSummary(store, today),
    allTimeSummary: getSummary(store, today, "all"),
    products: [...store.products].sort((a, b) => a.name.localeCompare(b.name, "zh-Hant")),
    sales: sortedSales.slice(0, 80),
    purchases: sortedPurchases.slice(0, 60),
    expenses: sortedExpenses.slice(0, 60),
    adjustments: sortedAdjustments.slice(0, 60)
  };
}

function recordAudit(store, action, detail) {
  store.audit.push({
    id: id("audit"),
    createdAt: nowIso(),
    action,
    detail
  });
  if (store.audit.length > 500) {
    store.audit = store.audit.slice(-500);
  }
}

function upsertProduct(store, payload) {
  const name = normalizeText(payload.name);
  if (!name) {
    throw new Error("商品名稱不可空白。");
  }

  const product = payload.id ? findProduct(store, payload.id) : null;
  const next = {
    id: product?.id || id("prod"),
    name,
    category: normalizeText(payload.category, "未分類"),
    price: cleanMoney(payload.price),
    cost: cleanMoney(payload.cost),
    stock: cleanQty(payload.stock ?? product?.stock ?? 0),
    lowStock: cleanQty(payload.lowStock ?? product?.lowStock ?? 5),
    active: payload.active !== false,
    updatedAt: nowIso()
  };

  if (product) {
    Object.assign(product, next);
    recordAudit(store, "更新商品", { productId: product.id, name: product.name });
    return product;
  }

  store.products.push(next);
  recordAudit(store, "新增商品", { productId: next.id, name: next.name });
  return next;
}

function createSale(store, payload) {
  const items = Array.isArray(payload.items) ? payload.items : [];
  if (!items.length) {
    throw new Error("結帳至少需要一個商品。");
  }

  const saleItems = items.map(item => {
    const product = findProduct(store, item.productId);
    const quantity = cleanQty(item.quantity);
    if (!product || !product.active) {
      throw new Error("找不到商品，或商品已停用。");
    }
    if (!quantity) {
      throw new Error(`${product.name} 的數量不正確。`);
    }
    if (product.stock < quantity) {
      throw new Error(`${product.name} 庫存不足，目前剩 ${product.stock}。`);
    }
    return {
      productId: product.id,
      name: product.name,
      quantity,
      price: cleanMoney(item.price ?? product.price),
      cost: product.cost,
      lineTotal: cleanMoney(item.price ?? product.price) * quantity,
      lineCost: product.cost * quantity
    };
  });

  for (const item of saleItems) {
    const product = findProduct(store, item.productId);
    product.stock = Math.round((product.stock - item.quantity) * 1000) / 1000;
    product.updatedAt = nowIso();
  }

  const sale = {
    id: id("sale"),
    createdAt: nowIso(),
    items: saleItems,
    total: saleItems.reduce((sum, item) => sum + item.lineTotal, 0),
    cost: saleItems.reduce((sum, item) => sum + item.lineCost, 0),
    profit: saleItems.reduce((sum, item) => sum + item.lineTotal - item.lineCost, 0),
    paymentMethod: normalizeText(payload.paymentMethod, "cash"),
    note: normalizeText(payload.note)
  };

  store.sales.push(sale);
  recordAudit(store, "完成結帳", { saleId: sale.id, total: sale.total });
  return sale;
}

function voidSale(store, saleId, reason = "") {
  const sale = store.sales.find(item => item.id === saleId);
  if (!sale) {
    throw new Error("找不到這筆結帳紀錄。");
  }
  if (sale.voidedAt) {
    throw new Error("這筆結帳已經作廢。");
  }

  for (const item of sale.items) {
    const product = findProduct(store, item.productId);
    if (product) {
      product.stock = Math.round((product.stock + item.quantity) * 1000) / 1000;
      product.updatedAt = nowIso();
    }
  }

  sale.voidedAt = nowIso();
  sale.voidReason = normalizeText(reason, "作廢結帳");
  recordAudit(store, "作廢結帳", { saleId: sale.id, reason: sale.voidReason });
  return sale;
}

function createPurchase(store, payload) {
  const product = findProduct(store, payload.productId);
  const quantity = cleanQty(payload.quantity);
  if (!product) {
    throw new Error("找不到要進貨的商品。");
  }
  if (!quantity) {
    throw new Error("進貨數量不正確。");
  }

  const unitCost = cleanMoney(payload.unitCost ?? product.cost);
  product.stock = Math.round((product.stock + quantity) * 1000) / 1000;
  product.cost = unitCost;
  product.updatedAt = nowIso();

  const purchase = {
    id: id("purchase"),
    createdAt: nowIso(),
    productId: product.id,
    productName: product.name,
    quantity,
    unitCost,
    total: unitCost * quantity,
    supplier: normalizeText(payload.supplier),
    note: normalizeText(payload.note)
  };

  store.purchases.push(purchase);
  recordAudit(store, "新增進貨", { purchaseId: purchase.id, productId: product.id });
  return purchase;
}

function createAdjustment(store, payload) {
  const product = findProduct(store, payload.productId);
  const delta = Number(payload.delta);
  if (!product) {
    throw new Error("找不到要調整的商品。");
  }
  if (!Number.isFinite(delta) || delta === 0) {
    throw new Error("調整數量不可為 0。");
  }

  const nextStock = Math.round((product.stock + delta) * 1000) / 1000;
  if (nextStock < 0) {
    throw new Error("調整後庫存不能小於 0。");
  }
  product.stock = nextStock;
  product.updatedAt = nowIso();

  const adjustment = {
    id: id("adjustment"),
    createdAt: nowIso(),
    productId: product.id,
    productName: product.name,
    delta,
    reason: normalizeText(payload.reason, "盤點調整"),
    note: normalizeText(payload.note)
  };

  store.adjustments.push(adjustment);
  recordAudit(store, "調整庫存", { adjustmentId: adjustment.id, productId: product.id, delta });
  return adjustment;
}

function createExpense(store, payload) {
  const amount = cleanMoney(payload.amount);
  if (!amount) {
    throw new Error("支出金額不正確。");
  }

  const expense = {
    id: id("expense"),
    createdAt: nowIso(),
    category: normalizeText(payload.category, "其他"),
    amount,
    note: normalizeText(payload.note)
  };

  store.expenses.push(expense);
  recordAudit(store, "新增支出", { expenseId: expense.id, amount });
  return expense;
}

function handleApi(req, res, url) {
  (async () => {
    if (req.method === "GET" && url.pathname === "/api/state") {
      const store = readStore();
      sendJson(res, 200, compactState(store));
      return;
    }

    if (req.method === "POST" && url.pathname === "/api/products") {
      const body = await readBody(req);
      const store = readStore();
      const product = upsertProduct(store, body);
      writeStore(store);
      sendJson(res, 200, { product, state: compactState(store) });
      return;
    }

    if (req.method === "POST" && url.pathname === "/api/sales") {
      const body = await readBody(req);
      const store = readStore();
      const sale = createSale(store, body);
      writeStore(store);
      sendJson(res, 201, { sale, state: compactState(store) });
      return;
    }

    const voidSaleMatch = url.pathname.match(/^\/api\/sales\/([^/]+)\/void$/);
    if (req.method === "POST" && voidSaleMatch) {
      const body = await readBody(req);
      const store = readStore();
      const sale = voidSale(store, voidSaleMatch[1], body.reason);
      writeStore(store);
      sendJson(res, 200, { sale, state: compactState(store) });
      return;
    }

    if (req.method === "POST" && url.pathname === "/api/purchases") {
      const body = await readBody(req);
      const store = readStore();
      const purchase = createPurchase(store, body);
      writeStore(store);
      sendJson(res, 201, { purchase, state: compactState(store) });
      return;
    }

    if (req.method === "POST" && url.pathname === "/api/adjustments") {
      const body = await readBody(req);
      const store = readStore();
      const adjustment = createAdjustment(store, body);
      writeStore(store);
      sendJson(res, 201, { adjustment, state: compactState(store) });
      return;
    }

    if (req.method === "POST" && url.pathname === "/api/expenses") {
      const body = await readBody(req);
      const store = readStore();
      const expense = createExpense(store, body);
      writeStore(store);
      sendJson(res, 201, { expense, state: compactState(store) });
      return;
    }

    sendError(res, 404, "找不到 API。");
  })().catch(error => {
    sendError(res, 400, error.message || "操作失敗。");
  });
}

function safeStaticPath(urlPath) {
  const decoded = decodeURIComponent(urlPath);
  const requested = decoded === "/" ? "/index.html" : decoded;
  const target = path.normalize(path.join(PUBLIC_DIR, requested));
  if (!target.startsWith(PUBLIC_DIR)) {
    return null;
  }
  return target;
}

function serveStatic(req, res, url) {
  const target = safeStaticPath(url.pathname);
  if (!target) {
    res.writeHead(403, commonHeaders({ "Content-Type": "text/plain; charset=utf-8" }));
    res.end("Forbidden");
    return;
  }

  fs.stat(target, (error, stat) => {
    if (error || !stat.isFile()) {
      const fallback = path.join(PUBLIC_DIR, "index.html");
      fs.readFile(fallback, (readError, data) => {
        if (readError) {
          res.writeHead(404, commonHeaders({ "Content-Type": "text/plain; charset=utf-8" }));
          res.end("Not found");
          return;
        }
        res.writeHead(200, commonHeaders({
          "Content-Type": MIME_TYPES[".html"],
          "Cache-Control": "no-store"
        }));
        res.end(data);
      });
      return;
    }

    const ext = path.extname(target).toLowerCase();
    fs.readFile(target, (readError, data) => {
      if (readError) {
        res.writeHead(500, commonHeaders({ "Content-Type": "text/plain; charset=utf-8" }));
        res.end("Server error");
        return;
      }
      res.writeHead(200, commonHeaders({
        "Content-Type": MIME_TYPES[ext] || "application/octet-stream",
        "Cache-Control": ext === ".html" ? "no-store" : "public, max-age=300"
      }));
      res.end(data);
    });
  });
}

ensureStore();

const server = http.createServer((req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
  if (url.pathname === "/healthz") {
    sendJson(res, 200, { ok: true });
    return;
  }
  if (!isAuthorized(req)) {
    requestAuth(res);
    return;
  }
  if (url.pathname.startsWith("/api/")) {
    handleApi(req, res, url);
    return;
  }
  serveStatic(req, res, url);
});

server.listen(PORT, HOST, () => {
  console.log(`Betel stand suite running at http://localhost:${PORT}`);
  console.log(`Persistent data path: ${STORE_PATH}`);
  console.log(AUTH_ENABLED ? "Password protection is enabled." : "Password protection is disabled. Set ADMIN_PASSWORD before public deployment.");
  console.log(`Use the computer IP address on a phone in the same Wi-Fi network.`);
});
