const STORAGE_KEY = "sparkmoney_entries_v1";

const CATEGORY_MAP = {
  expense: ["餐飲", "交通", "購物", "娛樂", "居家", "醫療", "其他"],
  income: ["薪水", "獎金", "投資", "接案", "禮金", "其他"]
};

const CHART_COLORS = ["#ff7a18", "#ff9e3d", "#ffbf69", "#e76f51", "#f4a261", "#d9806a", "#8fbc8f"];

const state = {
  entries: loadEntries(),
  type: "expense",
  filter: "all"
};

const el = {
  form: document.getElementById("entryForm"),
  amount: document.getElementById("amount"),
  category: document.getElementById("category"),
  date: document.getElementById("date"),
  note: document.getElementById("note"),
  typeBtns: [...document.querySelectorAll(".toggle")],
  filterBtns: [...document.querySelectorAll(".filter")],
  totalIncome: document.getElementById("totalIncome"),
  totalExpense: document.getElementById("totalExpense"),
  balance: document.getElementById("balance"),
  entryList: document.getElementById("entryList"),
  clearAllBtn: document.getElementById("clearAllBtn"),
  legend: document.getElementById("legend"),
  canvas: document.getElementById("donutChart")
};

initialize();

function initialize() {
  el.date.value = new Date().toISOString().slice(0, 10);
  bindEvents();
  refreshCategoryOptions();
  render();
}

function bindEvents() {
  el.typeBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      state.type = btn.dataset.type;
      el.typeBtns.forEach((b) => b.classList.toggle("active", b === btn));
      refreshCategoryOptions();
    });
  });

  el.filterBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      state.filter = btn.dataset.filter;
      el.filterBtns.forEach((b) => b.classList.toggle("active", b === btn));
      renderList();
    });
  });

  el.form.addEventListener("submit", (event) => {
    event.preventDefault();

    const amount = Number(el.amount.value);
    if (!Number.isFinite(amount) || amount <= 0) return;

    const entry = {
      id: crypto.randomUUID(),
      type: state.type,
      amount,
      category: el.category.value,
      date: el.date.value,
      note: el.note.value.trim()
    };

    state.entries.unshift(entry);
    persist();

    el.amount.value = "";
    el.note.value = "";
    render();
  });

  el.clearAllBtn.addEventListener("click", () => {
    if (!state.entries.length) return;

    const ok = window.confirm("確定要清空所有記帳資料嗎？此動作無法復原。");
    if (!ok) return;

    state.entries = [];
    persist();
    render();
  });

  el.entryList.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-id]");
    if (!button) return;

    state.entries = state.entries.filter((item) => item.id !== button.dataset.id);
    persist();
    render();
  });
}

function refreshCategoryOptions() {
  const categories = CATEGORY_MAP[state.type];
  el.category.innerHTML = categories
    .map((name) => `<option value="${name}">${name}</option>`)
    .join("");
}

function render() {
  renderStats();
  renderList();
  renderChart();
}

function renderStats() {
  const income = sumByType("income");
  const expense = sumByType("expense");
  const balance = income - expense;

  el.totalIncome.textContent = formatMoney(income);
  el.totalExpense.textContent = formatMoney(expense);
  el.balance.textContent = formatMoney(balance);
  el.balance.style.color = balance < 0 ? "var(--expense)" : "var(--income)";
}

function sumByType(type) {
  return state.entries
    .filter((entry) => entry.type === type)
    .reduce((sum, entry) => sum + entry.amount, 0);
}

function renderList() {
  let rows = state.entries;

  if (state.filter !== "all") {
    rows = rows.filter((entry) => entry.type === state.filter);
  }

  if (!rows.length) {
    el.entryList.innerHTML = `<li class="empty">目前沒有符合條件的記錄</li>`;
    return;
  }

  el.entryList.innerHTML = rows
    .map((entry) => {
      const sign = entry.type === "expense" ? "-" : "+";
      const amountClass = entry.type;
      const note = entry.note ? ` · ${escapeHtml(entry.note)}` : "";
      return `
        <li class="entry-item">
          <div class="entry-main">
            <div class="entry-top">
              <span class="badge ${entry.type}">${entry.type === "expense" ? "支出" : "收入"}</span>
              <strong>${escapeHtml(entry.category)}</strong>
              <span class="meta">${entry.date}${note}</span>
            </div>
          </div>
          <div>
            <div class="amount ${amountClass}">${sign}${formatMoney(entry.amount)}</div>
            <button class="delete-btn" data-id="${entry.id}">刪除</button>
          </div>
        </li>
      `;
    })
    .join("");
}

function renderChart() {
  const expenseRows = state.entries.filter((entry) => entry.type === "expense");
  const byCategory = {};
  expenseRows.forEach((entry) => {
    byCategory[entry.category] = (byCategory[entry.category] || 0) + entry.amount;
  });

  const dataset = Object.entries(byCategory)
    .sort((a, b) => b[1] - a[1])
    .slice(0, CHART_COLORS.length);

  const ctx = el.canvas.getContext("2d");
  const { width, height } = el.canvas;
  ctx.clearRect(0, 0, width, height);

  if (!dataset.length) {
    drawEmptyChart(ctx, width, height);
    el.legend.innerHTML = `<li><span>尚無支出資料</span></li>`;
    return;
  }

  const total = dataset.reduce((sum, [, value]) => sum + value, 0);
  const centerX = width / 2;
  const centerY = height / 2;
  const radius = 120;
  const hole = 62;
  let startAngle = -Math.PI / 2;

  dataset.forEach(([label, value], index) => {
    const angle = (value / total) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(centerX, centerY);
    ctx.arc(centerX, centerY, radius, startAngle, startAngle + angle);
    ctx.closePath();
    ctx.fillStyle = CHART_COLORS[index];
    ctx.fill();
    startAngle += angle;
  });

  ctx.globalCompositeOperation = "destination-out";
  ctx.beginPath();
  ctx.arc(centerX, centerY, hole, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalCompositeOperation = "source-over";

  ctx.fillStyle = "#7f5a47";
  ctx.font = "700 15px sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("支出總額", centerX, centerY - 6);
  ctx.font = "900 24px sans-serif";
  ctx.fillStyle = "#d04c3f";
  ctx.fillText(formatMoney(total), centerX, centerY + 26);

  el.legend.innerHTML = dataset
    .map(([label, value], index) => {
      const ratio = Math.round((value / total) * 100);
      return `
        <li>
          <span><span style="display:inline-block;width:10px;height:10px;border-radius:50%;background:${CHART_COLORS[index]};margin-right:6px"></span>${escapeHtml(label)}</span>
          <strong>${ratio}%</strong>
        </li>
      `;
    })
    .join("");
}

function drawEmptyChart(ctx, width, height) {
  const centerX = width / 2;
  const centerY = height / 2;
  ctx.beginPath();
  ctx.arc(centerX, centerY, 110, 0, Math.PI * 2);
  ctx.fillStyle = "#ffe7ca";
  ctx.fill();
  ctx.beginPath();
  ctx.arc(centerX, centerY, 62, 0, Math.PI * 2);
  ctx.fillStyle = "#fff6e6";
  ctx.fill();
  ctx.fillStyle = "#8a6958";
  ctx.font = "700 16px sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("新增支出後會顯示圖表", centerX, centerY + 6);
}

function persist() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state.entries));
}

function loadEntries() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item) => item && item.id && item.type && item.amount);
  } catch {
    return [];
  }
}

function formatMoney(amount) {
  return `$${Math.round(amount).toLocaleString("zh-TW")}`;
}

function escapeHtml(text) {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

