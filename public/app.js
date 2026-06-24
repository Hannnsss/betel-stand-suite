const els = {};
const state = {
  data: null,
  cart: new Map(),
  activeTab: "dashboard",
  productSearch: "",
  inventorySearch: "",
  localMode: false,
  localModeNotified: false
};

const moneyFormat = new Intl.NumberFormat("zh-TW", {
  style: "currency",
  currency: "TWD",
  maximumFractionDigits: 0
});

const dateTimeFormat = new Intl.DateTimeFormat("zh-TW", {
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false
});

function $(selector) {
  return document.querySelector(selector);
}

function money(value) {
  return moneyFormat.format(Math.round(Number(value || 0)));
}

function qty(value) {
  const number = Number(value || 0);
  return Number.isInteger(number) ? String(number) : String(number.toFixed(3)).replace(/0+$/, "").replace(/\.$/, "");
}

function toast(message) {
  els.toast.textContent = message;
  els.toast.classList.add("show");
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => els.toast.classList.remove("show"), 2400);
}

async function api(path, options = {}) {
  if (state.localMode && window.demoApi) {
    return window.demoApi.request(path, options);
  }

  try {
    const response = await fetch(path, {
      ...options,
      headers: {
        "Content-Type": "application/json",
        ...(options.headers || {})
      }
    });
    const contentType = response.headers.get("content-type") || "";
    if (!contentType.includes("application/json")) {
      throw new Error("伺服器回應格式不正確");
    }

    const payload = await response.json();
    if (!response.ok) {
      throw new Error(payload.error || "操作失敗");
    }
    return payload;
  } catch (error) {
    const method = (options.method || "GET").toUpperCase();
    if (method === "GET" && path === "/api/state" && window.demoApi) {
      state.localMode = true;
      return window.demoApi.request(path, options);
    }
    throw error;
  }
}

async function loadState() {
  const data = await api("/api/state");
  state.data = data;
  render();
  if (state.localMode && !state.localModeNotified) {
    state.localModeNotified = true;
    toast("展示模式：資料只存在這個瀏覽器");
  }
}

function productById(id) {
  return state.data?.products.find(product => product.id === id);
}

function cartTotal() {
  let total = 0;
  for (const [productId, quantity] of state.cart.entries()) {
    const product = productById(productId);
    if (product) {
      total += product.price * quantity;
    }
  }
  return total;
}

function setTab(tab) {
  state.activeTab = tab;
  document.querySelectorAll(".tab").forEach(button => {
    button.classList.toggle("active", button.dataset.tab === tab);
  });
  document.querySelectorAll(".panel").forEach(panel => {
    panel.classList.toggle("active", panel.id === `${tab}Panel`);
  });
}

function render() {
  if (!state.data) return;
  renderHeader();
  renderDashboard();
  renderProducts();
  renderCart();
  renderInventory();
  renderSelects();
  renderProfit();
  renderRecords();
}

function renderHeader() {
  els.storeName.textContent = state.data.settings.storeName;
  els.todayLabel.textContent = state.data.today;
}

function renderDashboard() {
  const summary = state.data.summary;
  els.salesTotal.textContent = money(summary.salesTotal);
  els.grossProfit.textContent = money(summary.grossProfit);
  els.expensesTotal.textContent = money(summary.expensesTotal);
  els.netProfit.textContent = money(summary.netProfit);
  els.salesCount.textContent = `${summary.salesCount} 筆`;
  els.itemsSold.textContent = qty(summary.itemsSold);
  els.inventoryValue.textContent = money(summary.inventoryValue);
  els.cashTotal.textContent = money(summary.paymentTotals.cash || 0);
  els.otherPayTotal.textContent = money((summary.salesTotal || 0) - (summary.paymentTotals.cash || 0));
  els.lowStockCount.textContent = `${summary.lowStockCount} 項`;

  const lows = state.data.products.filter(product => product.active && product.stock <= product.lowStock);
  if (!lows.length) {
    els.lowStockList.className = "compact-list empty";
    els.lowStockList.textContent = "目前沒有低庫存商品";
    return;
  }
  els.lowStockList.className = "compact-list";
  els.lowStockList.innerHTML = lows.map(product => `
    <div class="compact-row">
      <strong>${escapeHtml(product.name)}</strong>
      <div class="row-meta">剩 ${qty(product.stock)}，提醒值 ${qty(product.lowStock)}</div>
    </div>
  `).join("");
}

function renderProducts() {
  const keyword = state.productSearch.trim().toLowerCase();
  const products = state.data.products
    .filter(product => product.active)
    .filter(product => {
      if (!keyword) return true;
      return `${product.name} ${product.category}`.toLowerCase().includes(keyword);
    });

  els.productGrid.innerHTML = products.map(product => `
    <button class="product-tile ${product.stock <= product.lowStock ? "low" : ""}" data-product-id="${product.id}" type="button" ${product.stock <= 0 ? "disabled" : ""}>
      <strong>${escapeHtml(product.name)}</strong>
      <span>${escapeHtml(product.category)} · ${money(product.price)}</span>
      <span>庫存 ${qty(product.stock)}</span>
    </button>
  `).join("") || `<div class="empty">沒有找到商品</div>`;

  els.productGrid.querySelectorAll("[data-product-id]").forEach(button => {
    button.addEventListener("click", () => addToCart(button.dataset.productId));
  });
}

function addToCart(productId) {
  const product = productById(productId);
  if (!product || product.stock <= 0) return;
  const current = state.cart.get(productId) || 0;
  if (current + 1 > product.stock) {
    toast("庫存不夠，不能再加入");
    return;
  }
  state.cart.set(productId, current + 1);
  renderCart();
}

function changeCart(productId, delta) {
  const product = productById(productId);
  const current = state.cart.get(productId) || 0;
  const next = current + delta;
  if (next <= 0) {
    state.cart.delete(productId);
  } else if (product && next <= product.stock) {
    state.cart.set(productId, next);
  } else {
    toast("庫存不夠");
  }
  renderCart();
}

function renderCart() {
  const entries = [...state.cart.entries()];
  if (!entries.length) {
    els.cartItems.className = "cart-items empty";
    els.cartItems.textContent = "尚未加入商品";
    els.cartTotal.textContent = money(0);
    return;
  }

  els.cartItems.className = "cart-items";
  els.cartItems.innerHTML = entries.map(([productId, quantity]) => {
    const product = productById(productId);
    if (!product) return "";
    return `
      <div class="cart-line">
        <div>
          <strong>${escapeHtml(product.name)}</strong>
          <div class="cart-meta">${money(product.price)} × ${qty(quantity)} = ${money(product.price * quantity)}</div>
        </div>
        <div class="cart-controls">
          <button type="button" data-cart-minus="${product.id}">−</button>
          <strong>${qty(quantity)}</strong>
          <button type="button" data-cart-plus="${product.id}">＋</button>
        </div>
      </div>
    `;
  }).join("");

  els.cartItems.querySelectorAll("[data-cart-minus]").forEach(button => {
    button.addEventListener("click", () => changeCart(button.dataset.cartMinus, -1));
  });
  els.cartItems.querySelectorAll("[data-cart-plus]").forEach(button => {
    button.addEventListener("click", () => changeCart(button.dataset.cartPlus, 1));
  });
  els.cartTotal.textContent = money(cartTotal());
}

async function checkout() {
  if (!state.cart.size) {
    toast("請先加入商品");
    return;
  }
  const items = [...state.cart.entries()].map(([productId, quantity]) => ({ productId, quantity }));
  const payload = {
    items,
    paymentMethod: els.paymentMethod.value,
    note: els.saleNote.value
  };
  const result = await api("/api/sales", {
    method: "POST",
    body: JSON.stringify(payload)
  });
  state.data = result.state;
  state.cart.clear();
  els.saleNote.value = "";
  render();
  toast("結帳完成");
}

function renderInventory() {
  const keyword = state.inventorySearch.trim().toLowerCase();
  const products = state.data.products.filter(product => {
    if (!keyword) return true;
    return `${product.name} ${product.category}`.toLowerCase().includes(keyword);
  });
  els.productCount.textContent = `${state.data.products.length} 項`;
  els.inventoryTable.innerHTML = products.map(product => `
    <div class="table-row">
      <div>
        <strong>${escapeHtml(product.name)}</strong>
        <div class="row-meta">${escapeHtml(product.category)}${product.active ? "" : " · 已停用"}</div>
      </div>
      <span class="stock-badge ${product.stock <= product.lowStock ? "low" : ""}">${qty(product.stock)}</span>
      <span>${money(product.price)}</span>
      <span>成本 ${money(product.cost)}</span>
      <span>提醒 ${qty(product.lowStock)}</span>
      <div class="row-actions">
        <button type="button" data-edit-product="${product.id}">編輯</button>
      </div>
    </div>
  `).join("") || `<div class="empty">沒有商品</div>`;

  els.inventoryTable.querySelectorAll("[data-edit-product]").forEach(button => {
    button.addEventListener("click", () => fillProductForm(button.dataset.editProduct));
  });
}

function renderSelects() {
  const options = state.data.products
    .filter(product => product.active)
    .map(product => `<option value="${product.id}">${escapeHtml(product.name)}（庫存 ${qty(product.stock)}）</option>`)
    .join("");
  els.purchaseProduct.innerHTML = options;
  els.adjustmentProduct.innerHTML = options;
}

function renderProfit() {
  const summary = state.data.summary;
  els.profitSales.textContent = money(summary.salesTotal);
  els.profitCost.textContent = money(summary.salesCost);
  els.profitGross.textContent = money(summary.grossProfit);
  els.profitExpense.textContent = money(summary.expensesTotal);
  els.profitNet.textContent = money(summary.netProfit);
}

function renderRecords() {
  els.salesRecords.innerHTML = state.data.sales.map(sale => `
    <div class="record-card ${sale.voidedAt ? "voided" : ""}">
      <div class="record-head">
        <div>
          <strong>${money(sale.total)}${sale.voidedAt ? "（已作廢）" : ""}</strong>
          <div class="record-meta">${dateTimeFormat.format(new Date(sale.createdAt))} · ${paymentName(sale.paymentMethod)}</div>
        </div>
        ${sale.voidedAt ? "" : `<button class="void-button" type="button" data-void-sale="${sale.id}">作廢</button>`}
      </div>
      <div class="record-meta">${sale.items.map(item => `${escapeHtml(item.name)} × ${qty(item.quantity)}`).join("、")}</div>
      ${sale.note ? `<div>${escapeHtml(sale.note)}</div>` : ""}
    </div>
  `).join("") || `<div class="empty">尚無結帳紀錄</div>`;

  els.salesRecords.querySelectorAll("[data-void-sale]").forEach(button => {
    button.addEventListener("click", () => voidSale(button.dataset.voidSale));
  });

  els.purchaseRecords.innerHTML = state.data.purchases.map(purchase => `
    <div class="record-card">
      <strong>${escapeHtml(purchase.productName)} +${qty(purchase.quantity)}</strong>
      <div class="record-meta">${dateTimeFormat.format(new Date(purchase.createdAt))} · ${money(purchase.total)}</div>
      ${purchase.supplier ? `<div>${escapeHtml(purchase.supplier)}</div>` : ""}
    </div>
  `).join("") || `<div class="empty">尚無進貨紀錄</div>`;

  els.expenseRecords.innerHTML = state.data.expenses.map(expense => `
    <div class="record-card">
      <strong>${escapeHtml(expense.category)} · ${money(expense.amount)}</strong>
      <div class="record-meta">${dateTimeFormat.format(new Date(expense.createdAt))}</div>
      ${expense.note ? `<div>${escapeHtml(expense.note)}</div>` : ""}
    </div>
  `).join("") || `<div class="empty">尚無支出紀錄</div>`;

  els.adjustmentRecords.innerHTML = state.data.adjustments.map(adjustment => `
    <div class="record-card">
      <strong>${escapeHtml(adjustment.productName)} ${adjustment.delta > 0 ? "+" : ""}${qty(adjustment.delta)}</strong>
      <div class="record-meta">${dateTimeFormat.format(new Date(adjustment.createdAt))} · ${escapeHtml(adjustment.reason)}</div>
      ${adjustment.note ? `<div>${escapeHtml(adjustment.note)}</div>` : ""}
    </div>
  `).join("") || `<div class="empty">尚無調整紀錄</div>`;
}

function fillProductForm(productId) {
  const product = productById(productId);
  if (!product) return;
  els.productId.value = product.id;
  els.productName.value = product.name;
  els.productCategory.value = product.category;
  els.productPrice.value = product.price;
  els.productCost.value = product.cost;
  els.productStock.value = product.stock;
  els.productLowStock.value = product.lowStock;
  els.productActive.checked = product.active;
  setTab("inventory");
  els.productName.focus();
}

function resetProductForm() {
  els.productForm.reset();
  els.productId.value = "";
  els.productActive.checked = true;
}

async function saveProduct(event) {
  event.preventDefault();
  const payload = {
    id: els.productId.value || undefined,
    name: els.productName.value,
    category: els.productCategory.value,
    price: Number(els.productPrice.value),
    cost: Number(els.productCost.value),
    stock: Number(els.productStock.value),
    lowStock: Number(els.productLowStock.value),
    active: els.productActive.checked
  };
  const result = await api("/api/products", {
    method: "POST",
    body: JSON.stringify(payload)
  });
  state.data = result.state;
  resetProductForm();
  render();
  toast("商品已儲存");
}

async function savePurchase(event) {
  event.preventDefault();
  const payload = {
    productId: els.purchaseProduct.value,
    quantity: Number(els.purchaseQuantity.value),
    unitCost: Number(els.purchaseUnitCost.value),
    supplier: els.purchaseSupplier.value,
    note: els.purchaseNote.value
  };
  const result = await api("/api/purchases", {
    method: "POST",
    body: JSON.stringify(payload)
  });
  state.data = result.state;
  els.purchaseForm.reset();
  render();
  toast("進貨已加入");
}

async function saveAdjustment(event) {
  event.preventDefault();
  const payload = {
    productId: els.adjustmentProduct.value,
    delta: Number(els.adjustmentDelta.value),
    reason: els.adjustmentReason.value,
    note: els.adjustmentNote.value
  };
  const result = await api("/api/adjustments", {
    method: "POST",
    body: JSON.stringify(payload)
  });
  state.data = result.state;
  els.adjustmentForm.reset();
  render();
  toast("庫存已調整");
}

async function saveExpense(event) {
  event.preventDefault();
  const payload = {
    category: els.expenseCategory.value,
    amount: Number(els.expenseAmount.value),
    note: els.expenseNote.value
  };
  const result = await api("/api/expenses", {
    method: "POST",
    body: JSON.stringify(payload)
  });
  state.data = result.state;
  els.expenseForm.reset();
  render();
  toast("支出已加入");
}

async function voidSale(saleId) {
  if (!confirm("確定要作廢這筆結帳？庫存會加回去。")) return;
  const result = await api(`/api/sales/${saleId}/void`, {
    method: "POST",
    body: JSON.stringify({ reason: "使用者作廢" })
  });
  state.data = result.state;
  render();
  toast("結帳已作廢");
}

function paymentName(value) {
  return {
    cash: "現金",
    transfer: "轉帳",
    linepay: "Line Pay",
    other: "其他"
  }[value] || value;
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function bind() {
  [
    "storeName", "todayLabel", "refreshButton", "salesTotal", "grossProfit",
    "expensesTotal", "netProfit", "lowStockCount", "lowStockList", "salesCount",
    "itemsSold", "inventoryValue", "cashTotal", "otherPayTotal", "productSearch",
    "productGrid", "cartItems", "paymentMethod", "saleNote", "cartTotal",
    "checkoutButton", "clearCartButton", "productCount", "productForm",
    "productId", "productName", "productCategory", "productPrice", "productCost",
    "productStock", "productLowStock", "productActive", "resetProductButton",
    "inventorySearch", "inventoryTable", "purchaseForm", "purchaseProduct",
    "purchaseQuantity", "purchaseUnitCost", "purchaseSupplier", "purchaseNote",
    "adjustmentForm", "adjustmentProduct", "adjustmentDelta", "adjustmentReason",
    "adjustmentNote", "expenseForm", "expenseCategory", "expenseAmount",
    "expenseNote", "profitSales", "profitCost", "profitGross", "profitExpense",
    "profitNet", "salesRecords", "purchaseRecords", "expenseRecords",
    "adjustmentRecords", "toast"
  ].forEach(id => {
    els[id] = document.getElementById(id);
  });

  document.querySelectorAll(".tab").forEach(button => {
    button.addEventListener("click", () => setTab(button.dataset.tab));
  });

  els.refreshButton.addEventListener("click", () => loadState().then(() => toast("資料已更新")));
  els.productSearch.addEventListener("input", event => {
    state.productSearch = event.target.value;
    renderProducts();
  });
  els.inventorySearch.addEventListener("input", event => {
    state.inventorySearch = event.target.value;
    renderInventory();
  });
  els.checkoutButton.addEventListener("click", () => checkout().catch(error => toast(error.message)));
  els.clearCartButton.addEventListener("click", () => {
    state.cart.clear();
    renderCart();
  });
  els.productForm.addEventListener("submit", event => saveProduct(event).catch(error => toast(error.message)));
  els.resetProductButton.addEventListener("click", resetProductForm);
  els.purchaseForm.addEventListener("submit", event => savePurchase(event).catch(error => toast(error.message)));
  els.adjustmentForm.addEventListener("submit", event => saveAdjustment(event).catch(error => toast(error.message)));
  els.expenseForm.addEventListener("submit", event => saveExpense(event).catch(error => toast(error.message)));

  window.addEventListener("focus", () => loadState().catch(() => {}));
  setInterval(() => loadState().catch(() => {}), 15000);
}

bind();
loadState().catch(error => toast(error.message));
