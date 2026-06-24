(function () {
  const STORE_KEY = "betel-stand-suite-demo-v1";
  const TIME_ZONE = "Asia/Taipei";

  const starterProducts = [
    { id: "prod-classic-betel", name: "招牌檳榔", category: "檳榔", price: 50, cost: 28, stock: 120, lowStock: 30, active: true },
    { id: "prod-soft-betel", name: "菁仔", category: "檳榔", price: 30, cost: 17, stock: 90, lowStock: 25, active: true },
    { id: "prod-cigarette", name: "香菸", category: "香菸", price: 120, cost: 105, stock: 45, lowStock: 10, active: true },
    { id: "prod-water", name: "礦泉水", category: "飲料", price: 20, cost: 10, stock: 80, lowStock: 15, active: true }
  ];

  function nowIso() {
    return new Date().toISOString();
  }

  function id(prefix) {
    return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(16).slice(2, 8)}`;
  }

  function createStore() {
    return {
      settings: {
        storeName: "檳榔攤管理系統",
        currency: "TWD",
        timeZone: TIME_ZONE
      },
      products: starterProducts.map(product => ({ ...product, updatedAt: nowIso() })),
      sales: [],
      purchases: [],
      expenses: [],
      adjustments: [],
      audit: []
    };
  }

  function readStore() {
    try {
      const raw = localStorage.getItem(STORE_KEY);
      if (raw) {
        return JSON.parse(raw);
      }
    } catch (error) {
      console.warn("Demo store could not be read.", error);
    }

    const store = createStore();
    writeStore(store);
    return store;
  }

  function writeStore(store) {
    localStorage.setItem(STORE_KEY, JSON.stringify(store));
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

  function text(value, fallback = "") {
    return String(value ?? "").trim() || fallback;
  }

  function findProduct(store, productId) {
    return store.products.find(product => product.id === productId);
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

  function summary(store, day = dateKey(), range = "today") {
    const activeSales = store.sales.filter(sale => !sale.voidedAt);
    const scopedSales = range === "all"
      ? activeSales
      : activeSales.filter(sale => dateKey(sale.createdAt, store.settings.timeZone) === day);
    const scopedExpenses = range === "all"
      ? store.expenses
      : store.expenses.filter(expense => dateKey(expense.createdAt, store.settings.timeZone) === day);

    const salesTotal = scopedSales.reduce((sum, sale) => sum + sale.total, 0);
    const salesCost = scopedSales.reduce((sum, sale) => sum + sale.cost, 0);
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
      grossProfit: salesTotal - salesCost,
      expensesTotal,
      netProfit: salesTotal - salesCost - expensesTotal,
      paymentTotals,
      inventoryValue: store.products.reduce((sum, product) => sum + product.stock * product.cost, 0),
      lowStockCount: store.products.filter(product => product.active && product.stock <= product.lowStock).length
    };
  }

  function compactState(store) {
    const today = dateKey(new Date(), store.settings.timeZone);
    return {
      settings: store.settings,
      today,
      summary: summary(store, today),
      allTimeSummary: summary(store, today, "all"),
      products: [...store.products].sort((a, b) => a.name.localeCompare(b.name, "zh-Hant")),
      sales: [...store.sales].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 80),
      purchases: [...store.purchases].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 60),
      expenses: [...store.expenses].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 60),
      adjustments: [...store.adjustments].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 60)
    };
  }

  function upsertProduct(store, payload) {
    const name = text(payload.name);
    if (!name) {
      throw new Error("商品名稱不可空白");
    }

    const product = payload.id ? findProduct(store, payload.id) : null;
    const next = {
      id: product?.id || id("prod"),
      name,
      category: text(payload.category, "未分類"),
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
      throw new Error("結帳至少需要一個商品");
    }

    const saleItems = items.map(item => {
      const product = findProduct(store, item.productId);
      const quantity = cleanQty(item.quantity);
      if (!product || !product.active) {
        throw new Error("找不到商品，或商品已停用");
      }
      if (!quantity) {
        throw new Error(`${product.name} 的數量不正確`);
      }
      if (product.stock < quantity) {
        throw new Error(`${product.name} 庫存不足，目前剩 ${product.stock}`);
      }
      const price = cleanMoney(item.price ?? product.price);
      return {
        productId: product.id,
        name: product.name,
        quantity,
        price,
        cost: product.cost,
        lineTotal: price * quantity,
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
      paymentMethod: text(payload.paymentMethod, "cash"),
      note: text(payload.note)
    };

    store.sales.push(sale);
    recordAudit(store, "完成結帳", { saleId: sale.id, total: sale.total });
    return sale;
  }

  function voidSale(store, saleId, reason = "") {
    const sale = store.sales.find(item => item.id === saleId);
    if (!sale) {
      throw new Error("找不到這筆結帳紀錄");
    }
    if (sale.voidedAt) {
      throw new Error("這筆結帳已經作廢");
    }

    for (const item of sale.items) {
      const product = findProduct(store, item.productId);
      if (product) {
        product.stock = Math.round((product.stock + item.quantity) * 1000) / 1000;
        product.updatedAt = nowIso();
      }
    }

    sale.voidedAt = nowIso();
    sale.voidReason = text(reason, "作廢結帳");
    recordAudit(store, "作廢結帳", { saleId: sale.id, reason: sale.voidReason });
    return sale;
  }

  function createPurchase(store, payload) {
    const product = findProduct(store, payload.productId);
    const quantity = cleanQty(payload.quantity);
    if (!product) {
      throw new Error("找不到要進貨的商品");
    }
    if (!quantity) {
      throw new Error("進貨數量不正確");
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
      supplier: text(payload.supplier),
      note: text(payload.note)
    };

    store.purchases.push(purchase);
    recordAudit(store, "新增進貨", { purchaseId: purchase.id, productId: product.id });
    return purchase;
  }

  function createAdjustment(store, payload) {
    const product = findProduct(store, payload.productId);
    const delta = Number(payload.delta);
    if (!product) {
      throw new Error("找不到要調整的商品");
    }
    if (!Number.isFinite(delta) || delta === 0) {
      throw new Error("調整數量不可為 0");
    }

    const nextStock = Math.round((product.stock + delta) * 1000) / 1000;
    if (nextStock < 0) {
      throw new Error("調整後庫存不能小於 0");
    }

    product.stock = nextStock;
    product.updatedAt = nowIso();

    const adjustment = {
      id: id("adjustment"),
      createdAt: nowIso(),
      productId: product.id,
      productName: product.name,
      delta,
      reason: text(payload.reason, "盤點調整"),
      note: text(payload.note)
    };

    store.adjustments.push(adjustment);
    recordAudit(store, "調整庫存", { adjustmentId: adjustment.id, productId: product.id, delta });
    return adjustment;
  }

  function createExpense(store, payload) {
    const amount = cleanMoney(payload.amount);
    if (!amount) {
      throw new Error("支出金額不正確");
    }

    const expense = {
      id: id("expense"),
      createdAt: nowIso(),
      category: text(payload.category, "其他"),
      amount,
      note: text(payload.note)
    };

    store.expenses.push(expense);
    recordAudit(store, "新增支出", { expenseId: expense.id, amount });
    return expense;
  }

  function parseBody(options) {
    if (!options.body) {
      return {};
    }
    return typeof options.body === "string" ? JSON.parse(options.body) : options.body;
  }

  async function request(path, options = {}) {
    const endpoint = new URL(path, window.location.origin).pathname;
    const method = (options.method || "GET").toUpperCase();
    const body = parseBody(options);
    const store = readStore();

    if (method === "GET" && endpoint === "/api/state") {
      return compactState(store);
    }

    if (method === "POST" && endpoint === "/api/products") {
      const product = upsertProduct(store, body);
      writeStore(store);
      return { product, state: compactState(store) };
    }

    if (method === "POST" && endpoint === "/api/sales") {
      const sale = createSale(store, body);
      writeStore(store);
      return { sale, state: compactState(store) };
    }

    const voidMatch = endpoint.match(/^\/api\/sales\/([^/]+)\/void$/);
    if (method === "POST" && voidMatch) {
      const sale = voidSale(store, voidMatch[1], body.reason);
      writeStore(store);
      return { sale, state: compactState(store) };
    }

    if (method === "POST" && endpoint === "/api/purchases") {
      const purchase = createPurchase(store, body);
      writeStore(store);
      return { purchase, state: compactState(store) };
    }

    if (method === "POST" && endpoint === "/api/adjustments") {
      const adjustment = createAdjustment(store, body);
      writeStore(store);
      return { adjustment, state: compactState(store) };
    }

    if (method === "POST" && endpoint === "/api/expenses") {
      const expense = createExpense(store, body);
      writeStore(store);
      return { expense, state: compactState(store) };
    }

    throw new Error("找不到展示資料功能");
  }

  window.demoApi = {
    request,
    reset() {
      const store = createStore();
      writeStore(store);
      return compactState(store);
    }
  };
})();
