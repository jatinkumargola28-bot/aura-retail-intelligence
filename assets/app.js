/* ============================================================
   AURA · application controller
   Navigation, filters, overlays, copilot, drawer, exports
   ============================================================ */

const PAGE_META = {
  overview: { label: "Command Center", title: "Command Center", render: renderOverview },
  sales: { label: "Sales Studio", title: "Sales Studio", render: renderSales },
  customers: { label: "Customer Intelligence", title: "Customer Intelligence", render: renderCustomers },
  leakage: { label: "Leakage Lab", title: "Leakage Lab", render: renderLeakage },
  actions: { label: "Action Center", title: "Action Center", render: renderActions },
  trust: { label: "Data Trust", title: "Data Trust", render: renderTrust }
};

let FILTERS = [
  { key: "period", all: "All time", options: PERIODS.map(p => ({ value: p.v, label: p.label })) },
  { key: "category", all: "All categories", options: CATEGORY_ORDER.map(c => ({ value: c, label: c })) },
  { key: "state", all: "All states", options: Object.keys(META.zones).sort().map(s => ({ value: s, label: s })) },
  { key: "tier", all: "All city tiers", options: ["Tier-1", "Tier-2", "Tier-3"].map(t => ({ value: t, label: t })) },
  { key: "channel", all: "All channels", options: ["Mobile App", "Website"].map(c => ({ value: c, label: c })) },
  { key: "payment", all: "All payments", options: PAYMENTS.map(p => ({ value: p, label: p })) }
];

function rebuildFilters() {
  const presentTiers = ["Tier-1", "Tier-2", "Tier-3"].filter(t => ORDERS.some(o => o.tier === t));
  const presentChannels = ["Mobile App", "Website"].filter(c => ORDERS.some(o => o.channel === c));
  FILTERS = [
    { key: "period", all: "All time", options: PERIODS.map(p => ({ value: p.v, label: p.label })) },
    { key: "category", all: "All categories", options: CATEGORY_ORDER.map(c => ({ value: c, label: c })) },
    { key: "state", all: "All states", options: Object.keys(META.zones).sort().map(s => ({ value: s, label: s })) },
    { key: "tier", all: "All city tiers", options: (presentTiers.length ? presentTiers : ["Tier-1", "Tier-2", "Tier-3"]).map(t => ({ value: t, label: t })) },
    { key: "channel", all: "All channels", options: (presentChannels.length ? presentChannels : ["Mobile App", "Website"]).map(c => ({ value: c, label: c })) },
    { key: "payment", all: "All payments", options: PAYMENTS.map(p => ({ value: p, label: p })) }
  ];
  renderFilterControls();
  updateFilterUI();
}

let paletteBusy = false;
let lastFocus = null;

/* ---------------- boot ---------------- */
function init() {
  renderFilterControls();
  bindGlobalControls();
  bindGlobalEvents();
  renderPaletteSuggestions();
  const page = (location.hash || "").replace("#", "");
  navigate(PAGE_META[page] ? page : "overview", { push: false });
  setTimeout(() => document.getElementById("splash")?.classList.add("is-done"), 1150);
}

function navigate(page, opts = {}) {
  if (!PAGE_META[page]) page = "overview";
  state.page = page;
  const meta = PAGE_META[page];

  document.querySelectorAll(".nav-item").forEach(btn => {
    const on = btn.dataset.page === page;
    btn.classList.toggle("is-active", on);
    if (on) btn.setAttribute("aria-current", "page"); else btn.removeAttribute("aria-current");
  });
  const crumb = document.getElementById("crumbPage");
  if (crumb) crumb.textContent = meta.label;
  document.title = `AURA · ${meta.title}`;

  renderCurrentPage();
  if (opts.push !== false) {
    try { history.pushState({ page }, "", `#${page}`); } catch (e) { location.hash = page; }
  } else {
    try { history.replaceState({ page }, "", `#${page}`); } catch (e) { /* file:// fallback */ }
  }
  if (!opts.keepScroll) window.scrollTo({ top: 0, behavior: "instant" });
  closeNav();
  updateFilterUI();
  updateScopeCount();
}

function renderCurrentPage() {
  const meta = PAGE_META[state.page];
  if (!meta) return;
  try {
    meta.render();
  } catch (err) {
    console.error("AURA render error on", state.page, err);
    view().innerHTML = `<section class="page"><div class="card" style="padding:30px">
      <div class="eyebrow">RENDER ERROR</div>
      <h1 style="font-family:var(--display);font-size:28px;margin:8px 0">This page hit a data edge case.</h1>
      <p class="sub" style="color:var(--muted)">${esc(err.message || String(err))}</p>
      <div class="msg-actions" style="margin-top:14px">
        <button class="btn btn-primary" data-action="reset-filters"><svg class="icon"><use href="#i-refresh"/></svg>Reset filters</button>
        <button class="btn" data-goto="overview">Back to Command Center</button>
      </div>
    </div></section>`;
  }
}

function rerenderCurrent() {
  renderCurrentPage();
  updateFilterUI();
  updateScopeCount();
}

/* ---------------- filters ---------------- */
function renderFilterControls() {
  const host = document.getElementById("filterControls");
  if (!host) return;
  host.innerHTML = FILTERS.map(f => {
    const cur = state.filters[f.key];
    const curVal = cur || "all";
    const isSet = curVal !== "all";
    const opts = f.options.some(o => o.value === "all") ? f.options : [{ value: "all", label: f.all }, ...f.options];
    return `<label class="f-select"><select data-filter="${f.key}" class="${isSet ? "is-set" : ""}" aria-label="${f.all}">
      ${opts.map(o => `<option value="${o.value}" ${o.value === curVal ? "selected" : ""}>${o.label}</option>`).join("")}
    </select></label>`;
  }).join("");
}

function updateFilterUI() {
  document.querySelectorAll("[data-filter]").forEach(sel => {
    const key = sel.dataset.filter;
    const val = state.filters[key] || "all";
    if (sel.value !== val) sel.value = val;
    sel.classList.toggle("is-set", val !== "all");
  });
}

function updateScopeCount() {
  const n = getFiltered().length;
  const el = document.getElementById("scopeCount");
  if (el) el.textContent = `${fmtInt(n)} order${n === 1 ? "" : "s"}`;
}

function resetFilters(show = true) {
  state.filters = { period: "all", category: "", state: "", tier: "", channel: "", payment: "" };
  updateFilterUI();
  updateScopeCount();
  rerenderCurrent();
  if (show) showToast(`Scope reset to all ${fmtInt(ORDERS.length)} orders`, "i-refresh");
}

function setFilter(key, value) {
  state.filters[key] = value;
  updateFilterUI();
  updateScopeCount();
  rerenderCurrent();
  if (value) showToast(`Scope filtered to ${value}`, "i-filter");
}

/* ---------------- global controls ---------------- */
function bindGlobalControls() {
  document.getElementById("resetFilters")?.addEventListener("click", () => resetFilters());
  document.getElementById("openPalette")?.addEventListener("click", () => openPalette());
  document.getElementById("paletteForm")?.addEventListener("submit", e => {
    e.preventDefault();
    const input = document.getElementById("paletteInput");
    const q = input.value.trim();
    if (!q) return;
    input.value = "";
    askAura(q);
  });
  document.getElementById("navToggle")?.addEventListener("click", openNav);
  document.getElementById("scrim")?.addEventListener("click", closeNav);
  document.getElementById("btnFullscreen")?.addEventListener("click", toggleFullscreen);

  document.querySelectorAll(".overlay").forEach(ov => {
    ov.addEventListener("click", e => {
      if (e.target !== ov) return;
      if (ov.id === "paletteOverlay") closePalette();
      else if (ov.id === "drawerOverlay") closeDrawer();
      else if (ov.id === "modalOverlay") closeModal();
    });
  });

  window.addEventListener("popstate", () => {
    const page = (location.hash || "").replace("#", "");
    navigate(PAGE_META[page] ? page : "overview", { push: false });
  });
}

function openNav() {
  document.getElementById("rail")?.classList.add("is-open");
  document.getElementById("scrim")?.classList.add("is-open");
}
function closeNav() {
  document.getElementById("rail")?.classList.remove("is-open");
  document.getElementById("scrim")?.classList.remove("is-open");
}
function toggleFullscreen() {
  if (!document.fullscreenElement) {
    document.documentElement.requestFullscreen?.().catch(() => showToast("Focus mode is not available in this browser", "i-expand"));
  } else {
    document.exitFullscreen?.();
  }
}

/* ---------------- global events ---------------- */
function bindGlobalEvents() {
  document.addEventListener("click", e => {
    const actionEl = e.target.closest("[data-action]");
    if (actionEl) {
      const handled = handleAction(actionEl.dataset.action, actionEl, e);
      if (handled) return;
    }

    const nav = e.target.closest("[data-page]");
    if (nav) { navigate(nav.dataset.page); return; }

    const goto = e.target.closest("[data-goto]");
    if (goto) { navigate(goto.dataset.goto); return; }

    const ask = e.target.closest("[data-ask]");
    if (ask) { if (!isPaletteOpen()) openPalette(); askAura(ask.dataset.ask); return; }

    const band = e.target.closest("[data-band]");
    if (band) { state.discountBand = Number(band.dataset.band); renderSales(); return; }

    const orderPage = e.target.closest("[data-order-page]");
    if (orderPage) {
      state.orderTable.page = Number(orderPage.dataset.orderPage);
      renderOrderBook(computeMetrics());
      return;
    }

    const custPage = e.target.closest("[data-cust-page]");
    if (custPage) {
      state.customerTable.page = Number(custPage.dataset.custPage);
      renderCustomerTable();
      return;
    }

    const segLens = e.target.closest("[data-seg-lens]");
    if (segLens) {
      state.segmentLens = segLens.dataset.segLens;
      if (state.page === "customers") renderCustomers(); else navigate("customers");
      return;
    }

    const preset = e.target.closest("[data-recovery-preset]");
    if (preset) {
      const [r, c] = preset.dataset.recoveryPreset.split(",").map(Number);
      state.recovery.returns = r;
      state.recovery.cancels = c;
      if (state.page === "leakage") renderLeakage(); else rerenderCurrent();
      return;
    }

    const cat = e.target.closest("[data-cat]");
    if (cat) {
      const next = state.filters.category === cat.dataset.cat ? "" : cat.dataset.cat;
      setFilter("category", next);
      return;
    }

    const st = e.target.closest("[data-state-filter]");
    if (st) {
      const next = state.filters.state === st.dataset.stateFilter ? "" : st.dataset.stateFilter;
      setFilter("state", next);
      return;
    }

    const customer = e.target.closest("[data-customer]");
    if (customer) {
      if (e.target.closest("input, select, textarea, button, a, label")) return;
      openCustomer(customer.dataset.customer);
      return;
    }

    const month = e.target.closest("[data-month]");
    if (month) { openMonth(month.dataset.month); return; }

    const product = e.target.closest("[data-product]");
    if (product) { openProduct(product.dataset.product); return; }

    const segment = e.target.closest("[data-segment]");
    if (segment) {
      state.segmentLens = segment.dataset.segment;
      if (state.page === "customers") renderCustomers(); else navigate("customers");
      return;
    }
  });

  document.addEventListener("change", e => {
    const filter = e.target.closest("[data-filter]");
    if (filter) {
      const key = filter.dataset.filter;
      state.filters[key] = filter.value;
      filter.classList.toggle("is-set", key === "period" ? filter.value !== "all" : !!filter.value);
      updateScopeCount();
      rerenderCurrent();
      return;
    }
    if (e.target.matches("[data-plan-toggle]")) {
      const id = e.target.dataset.planToggle;
      if (e.target.checked) state.actionPlan.add(id); else state.actionPlan.delete(id);
      if (state.page === "actions") renderActions();
      showToast(e.target.checked ? "Added to the board plan" : "Removed from the board plan", "i-target");
    }
  });

  document.addEventListener("keydown", e => {
    const meta = e.ctrlKey || e.metaKey;
    if (meta && e.key.toLowerCase() === "k") {
      e.preventDefault();
      if (isPaletteOpen()) closePalette(); else openPalette();
      return;
    }
    if (e.key === "Escape") {
      if (isPaletteOpen()) closePalette();
      else if (isDrawerOpen()) closeDrawer();
      else if (isModalOpen()) closeModal();
      else closeNav();
    }
  });
}

function handleAction(action, el, e) {
  switch (action) {
    case "open-palette":
      openPalette(el.dataset.question || "");
      return true;
    case "open-import":
      AURA_IMPORT.open();
      return true;
    case "import-build":
      AURA_IMPORT.build();
      return true;
    case "import-issues":
      AURA_IMPORT.downloadIssues();
      return true;
    case "import-cleaned":
      AURA_IMPORT.downloadCleaned();
      return true;
    case "import-reset":
      AURA_IMPORT.open();
      return true;
    case "import-sample":
      AURA_IMPORT.downloadSample();
      return true;
    case "restore-demo":
      AURA_IMPORT.restoreDemo();
      return true;
    case "export-powerbi":
      exportPowerBIKit();
      return true;
    case "close-palette":
      closePalette();
      return true;
    case "close-drawer":
      closeDrawer();
      return true;
    case "close-modal":
      closeModal();
      return true;
    case "close-nav":
      closeNav();
      return true;
    case "reset-filters":
      resetFilters();
      return true;
    case "export-orders":
      exportOrders();
      return true;
    case "traj-metric":
      state.chartMetric = el.dataset.value;
      if (state.page === "overview") renderOverview();
      return true;
    case "traj-grain":
      state.chartGrain = el.dataset.value;
      if (state.page === "overview") renderOverview();
      return true;
    case "heat-metric":
      state.heatMetric = el.dataset.value;
      if (state.page === "sales") renderSales();
      return true;
    case "filter-category":
      closeModal();
      setFilter("category", el.dataset.value || "");
      return true;
    case "open-action":
      openActionModal(el.dataset.value);
      return true;
    case "open-customer":
      closePalette();
      openCustomer(el.dataset.value);
      return true;
    case "toggle-plan": {
      const id = el.dataset.value;
      if (state.actionPlan.has(id)) state.actionPlan.delete(id); else state.actionPlan.add(id);
      if (state.page === "actions") renderActions();
      closeModal();
      showToast(state.actionPlan.has(id) ? "Initiative added to the plan" : "Initiative removed from the plan", "i-target");
      return true;
    }
    case "campaign-segment":
      state.segmentLens = el.dataset.value;
      state.campaign.segment = el.dataset.value;
      navigate("customers");
      setTimeout(() => document.getElementById("campaignInner")?.scrollIntoView({ behavior: "smooth", block: "center" }), 180);
      return true;
    case "export-campaign":
      exportCampaignCSV();
      return true;
    case "copy-campaign":
      copyCampaignPlan();
      return true;
    case "clear-selection":
      state.selectedCustomers.clear();
      showToast("Hand-picked audience cleared", "i-x");
      if (state.page === "customers") renderCustomers(); else rerenderCurrent();
      return true;
    case "open-brief":
      openBriefModal();
      return true;
    case "print-brief":
      openBriefModal();
      return true;
    case "download-brief":
      downloadBrief();
      return true;
    case "copy-brief":
      copyBrief();
      return true;
    case "download-validation":
      downloadValidation();
      return true;
    case "copy-method":
      copyMethod();
      return true;
    case "add-to-campaign":
      state.selectedCustomers.add(el.dataset.value);
      closeDrawer();
      showToast(`${el.dataset.value} added to the campaign audience`, "i-check");
      if (state.page === "customers") renderCustomers();
      return true;
    case "copy-customer":
      copyText(el.dataset.value || "").then(() => showToast("Customer ID copied", "i-copy")).catch(() => {});
      return true;
    case "view-customer-orders":
      state.orderTable.q = el.dataset.value || "";
      state.orderTable.page = 1;
      closeDrawer();
      navigate("sales");
      setTimeout(() => document.getElementById("orderSearch")?.scrollIntoView({ behavior: "smooth", block: "center" }), 150);
      return true;
    default:
      return false;
  }
}

/* ---------------- exports ---------------- */
function dateStamp() {
  const d = new Date();
  return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
}

function exportOrders() {
  const rows = getFiltered();
  if (!rows.length) { showToast("No orders in this scope to export", "i-alert"); return; }
  downloadFile(`aura-orders-${dateStamp()}.csv`, filteredOrdersCSV(rows));
  showToast(`${fmtInt(rows.length)} orders exported`, "i-download");
}

function exportCampaignCSV() {
  const m = computeMetrics();
  const scope = getRfmScope();
  const c = campaignAudience(m, scope);
  if (!c.audience.length) { showToast("No audience in this scope", "i-alert"); return; }
  const head = ["Customer_ID", "Segment", "Recency_Days", "Frequency", "Lifetime_Spend", "State", "City_Tier", "Favourite_Category", "Last_Payment", "Last_Order", "Offer_Pct", "Expected_Response_Pct"];
  const lines = [head.join(",")];
  for (const x of c.audience) {
    const seg = SEG_BY_KEY[x.segment];
    const row = [x.id, seg?.label || x.segment, x.r, x.f, x.m, x.state, x.tier, x.fav, x.pay, x.last, state.campaign.offer, state.campaign.response];
    lines.push(row.map(v => {
      const s = String(v ?? "");
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    }).join(","));
  }
  downloadFile(`aura-winback-${state.campaign.segment}-${dateStamp()}.csv`, lines.join("\n"));
  showToast(`${fmtInt(c.audience.length)} customers exported for CRM`, "i-download");
}

function copyCampaignPlan() {
  copyText(campaignPlanText()).then(() => showToast("Campaign plan copied", "i-copy")).catch(() => showToast("Copy failed in this browser", "i-alert"));
}

function downloadBrief() {
  downloadFile(`aura-executive-brief-${dateStamp()}.md`, buildBriefMarkdown(), "text/markdown;charset=utf-8");
  showToast("Executive brief downloaded", "i-download");
}

function copyBrief() {
  copyText(buildBriefMarkdown()).then(() => showToast("Board brief copied", "i-copy")).catch(() => showToast("Copy failed in this browser", "i-alert"));
}

function downloadValidation() {
  const payload = {
    generated: META.generated,
    dataset: META.dataset,
    source: META.source,
    mode: META.mode || "demo",
    validation: DATA.validation,
    quality: DATA.quality,
    segments: DATA.segments,
    silhouette: DATA.silhouette
  };
  if (DATA.import) payload.import = DATA.import;
  downloadFile(`aura-validation-${dateStamp()}.json`, JSON.stringify(payload, null, 2), "application/json;charset=utf-8");
  showToast("Validation JSON downloaded", "i-download");
}

/* ---------- Power BI export kit (zero dependencies) ---------- */
function downloadBlob(filename, blob) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

function crc32Table() {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
    table[n] = c >>> 0;
  }
  return table;
}
function crc32(bytes) {
  const table = crc32Table();
  let c = 0xFFFFFFFF;
  for (let i = 0; i < bytes.length; i++) c = table[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}
function makeZip(files) {
  const enc = new TextEncoder();
  const localParts = [], centralParts = [];
  let offset = 0;
  for (const file of files) {
    const name = enc.encode(file.name);
    const data = typeof file.data === "string" ? enc.encode(file.data) : file.data;
    const crc = crc32(data);
    const local = new Uint8Array(30 + name.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true);
    lv.setUint16(8, 0, true);
    lv.setUint16(10, 0, true);
    lv.setUint16(12, 0, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, data.length, true);
    lv.setUint32(22, data.length, true);
    lv.setUint16(26, name.length, true);
    lv.setUint16(28, 0, true);
    local.set(name, 30);
    localParts.push(local, data);

    const central = new Uint8Array(46 + name.length);
    const cv = new DataView(central.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, data.length, true);
    cv.setUint32(24, data.length, true);
    cv.setUint16(28, name.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    central.set(name, 46);
    centralParts.push(central);
    offset += local.length + data.length;
  }
  const centralSize = centralParts.reduce((a, p) => a + p.length, 0);
  const end = new Uint8Array(22);
  const ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);
  return new Blob([...localParts, ...centralParts, end], { type: "application/zip" });
}

function powerCustomersCSV() {
  const head = ["Customer_ID", "Segment", "Recency_Days", "Frequency", "Lifetime_Spend", "State", "City_Tier", "Favourite_Category", "Last_Payment", "Last_Order"];
  const lines = [head.join(",")];
  for (const c of getRfmScope()) {
    const seg = SEG_BY_KEY[c.segment]?.label || c.segment;
    const row = [c.id, seg, c.r, c.f, c.m, c.state, c.tier, c.fav, c.pay, c.last];
    lines.push(row.map(v => {
      const s = String(v ?? "");
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    }).join(","));
  }
  return lines.join("\n");
}

function powerCalendarCSV(orders) {
  if (!orders.length) return "Date,Year,Quarter,Month,Month_Name,Day,Weekday,WeekOfYear\n";
  const start = orders.reduce((a, o) => o.date < a ? o.date : a, orders[0].date).slice(0, 10);
  let end = orders.reduce((a, o) => o.date > a ? o.date : a, orders[0].date).slice(0, 10);
  if ((new Date(end) - new Date(start)) / 86400000 > 7300) {
    const d = new Date(start); d.setDate(d.getDate() + 7300);
    end = d.toISOString().slice(0, 10);
  }
  const lines = ["Date,Year,Quarter,Month,Month_Name,Day,Weekday,WeekOfYear"];
  const d = new Date(start + "T00:00:00Z");
  const last = new Date(end + "T00:00:00Z");
  while (d <= last) {
    const y = d.getUTCFullYear(), m = d.getUTCMonth() + 1, day = d.getUTCDate();
    const q = `Q${Math.ceil(m / 3)}`;
    const jan1 = new Date(Date.UTC(y, 0, 1));
    const week = Math.ceil(((d - jan1) / 86400000 + jan1.getUTCDay() + 1) / 7);
    lines.push([d.toISOString().slice(0, 10), y, q, m, MONTH_SHORT[m - 1], day, WEEKDAYS[d.getUTCDay()], week].join(","));
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return lines.join("\n");
}

function exportPowerBIKit() {
  const orders = getFiltered();
  if (!orders.length) { showToast("No orders in this scope to export", "i-alert"); return; }
  const mode = META.mode === "imported" ? `imported file ${META.file_name || META.dataset}` : "bundled simulated Amazon India dataset";
  const files = [
    { name: "Orders.csv", data: filteredOrdersCSV(orders) },
    { name: "Customers.csv", data: powerCustomersCSV() },
    { name: "Calendar.csv", data: powerCalendarCSV(orders) },
    { name: "PowerQuery.pq", data: `let
    Source = Csv.Document(File.Contents("Orders.csv"), [Delimiter=",", Columns=19, Encoding=65001, QuoteStyle=QuoteStyle.Csv]),
    Promoted = Table.PromoteHeaders(Source, [PromoteAllScalars=true]),
    Typed = Table.TransformColumnTypes(Promoted, {
        {"Order_ID", type text}, {"Order_Date", type date}, {"Customer_ID", type text},
        {"State", type text}, {"City_Tier", type text}, {"Category", type text},
        {"Product_Name", type text}, {"MRP", type number}, {"Discount_Pct", type number},
        {"Sale_Price", type number}, {"Quantity", Int64.Type}, {"Revenue", type number},
        {"COGS", type number}, {"Profit", type number}, {"Profit_Margin", type number},
        {"Payment_Mode", type text}, {"Order_Status", type text}, {"Channel", type text},
        {"Rating", type number}
    }),
    Cleaned = Table.SelectRows(Typed, each [Revenue] <> null and [Order_Date] <> null)
in
    Cleaned
` },
    { name: "Measures.dax", data: `// AURA · Retail Intelligence — paste into a table called Orders
Delivered Revenue = CALCULATE(SUM(Orders[Revenue]), Orders[Order_Status] = "Delivered")
Net Profit = CALCULATE(SUM(Orders[Profit]), Orders[Order_Status] = "Delivered")
Gross Margin % = DIVIDE([Net Profit], [Delivered Revenue])
Delivered Orders = CALCULATE(COUNTROWS(Orders), Orders[Order_Status] = "Delivered")
Average Order Value = DIVIDE([Delivered Revenue], [Delivered Orders])
Failed Value = CALCULATE(SUM(Orders[Revenue]), Orders[Order_Status] <> "Delivered")
Failure Value % = DIVIDE([Failed Value], [Failed Value] + [Delivered Revenue])
Return Rate = DIVIDE(CALCULATE(COUNTROWS(Orders), Orders[Order_Status] = "Returned"), COUNTROWS(Orders))
Cancel Rate = DIVIDE(CALCULATE(COUNTROWS(Orders), Orders[Order_Status] = "Cancelled"), COUNTROWS(Orders))
Average Rating = CALCULATE(AVERAGE(Orders[Rating]), Orders[Order_Status] = "Delivered")
Top Category Revenue = MAXX(VALUES(Orders[Category]), CALCULATE([Delivered Revenue]))
Running Total Revenue = CALCULATE([Delivered Revenue], FILTER(ALLSELECTED('Calendar'), 'Calendar'[Date] <= MAX('Calendar'[Date])))
` },
    { name: "README.txt", data: `AURA · RETAIL INTELLIGENCE — POWER BI KIT

Source: ${mode}
Scope: ${fmtInt(orders.length)} orders in the current dashboard filter scope
Generated: ${new Date().toLocaleString("en-IN")}

WHAT IS INSIDE
  Orders.csv      fact table, one row per order (19 columns)
  Customers.csv   RFM customer dimension with segment labels
  Calendar.csv    daily date dimension covering the order period
  PowerQuery.pq   Power Query M to load and type Orders.csv
  Measures.dax    copy-paste DAX measures for the six headline metrics
  this README

HOW TO BUILD THE REPORT (about 2 minutes)
  1. Open Power BI Desktop → Get data → Text/CSV → select Orders.csv.
  2. Repeat for Customers.csv and Calendar.csv.
  3. Transform data → Advanced Editor → paste PowerQuery.pq (change the file path if needed).
  4. Model view: relate Calendar[Date] → Orders[Order_Date] and Customers[Customer_ID] → Orders[Customer_ID] (both 1:many, single direction).
  5. Paste Measures.dax into a table and format the % measures as percentages.
  6. Build visuals: revenue trend (Calendar + Delivered Revenue), category bars, state map, RFM segment donut, status breakdown card.

NOTE
  A real .pbix binary cannot be generated by a browser. This kit gives you every table and measure so the same report builds in Power BI Desktop offline. The dashboard itself remains a plain HTML/CSS/JS app with no build step.
` }
  ];
  downloadBlob(`aura-powerbi-kit-${dateStamp()}.zip`, makeZip(files));
  showToast("Power BI kit downloaded · CSV + Power Query + DAX", "i-download");
}

function copyMethod() {
  if (META.mode === "imported") {
    const imp = DATA.import || {};
    const fixes = (imp.fixes || []).map(f => `- ${f.title}: ${fmtInt(f.count)}`).join("\n");
    const warnings = (imp.warnings || []).map(w => `- ${w.title}: ${w.detail}`).join("\n");
    const text = `AURA · RETAIL INTELLIGENCE — IMPORT METHOD

Dataset: ${META.file_name || META.dataset} · ${fmtInt(META.row_count)} cleaned orders × ${META.column_count} source columns · ${META.period_start || "—"} to ${META.period_end || "—"}.
Source: user-imported CSV, read entirely in the browser. No upload.

Pipeline: read file → map columns by name/alias → validate → auto-clean → RFM + K-Means → dashboard.

Auto-fixes:
${fixes || "- None"}

Warnings:
${warnings || "- None"}

RFM config: snapshot = max delivered date + 1 day; features = recency, frequency, monetary; log1p + z-score; K-Means k=4 (seeded); silhouette compared for k=2–6.

Caveat: imported data quality is the user's responsibility. Auto-clean is transparent, not a guarantee of truth. Reload the page to restore the bundled demo dataset.`;
    copyText(text).then(() => showToast("Import method copied", "i-copy")).catch(() => showToast("Copy failed in this browser", "i-alert"));
    return;
  }
  const text = `AURA · RETAIL INTELLIGENCE — METHOD

Dataset: ${META.dataset} (simulated) · ${fmtInt(META.row_count)} orders × ${META.column_count} columns · Jan 2022 – Mar 2024.
Source: ${META.source}

Pipeline: Excel profile → Pandas cleaning/feature engineering → SQLite (orders, products, states) → EDA → RFM + K-Means → Power BI / AURA dashboard.

Headline validation (SQL vs Pandas):
${DATA.validation.map(v => `- ${v.label}: SQL ${v.sql} · Pandas ${v.pandas} · ${v.match ? "MATCH" : "CHECK"}`).join("\n")}

RFM config: snapshot = max delivered date + 1 day; features = recency, frequency, monetary; log1p + StandardScaler; KMeans(k=4, n_init=10, random_state=42); silhouette k=2–6; k=4 score 0.426.

Caveat: simulated dataset; 259 Customer_IDs are reused with different names; relationships are observational, not causal.`;
  copyText(text).then(() => showToast("Method summary copied", "i-copy")).catch(() => showToast("Copy failed in this browser", "i-alert"));
}

/* ---------------- overlays ---------------- */
function syncBodyLock() {
  const open = document.querySelector(".overlay.is-open");
  document.body.style.overflow = open ? "hidden" : "";
}
function isPaletteOpen() { return document.getElementById("paletteOverlay")?.classList.contains("is-open"); }
function isDrawerOpen() { return document.getElementById("drawerOverlay")?.classList.contains("is-open"); }
function isModalOpen() { return document.getElementById("modalOverlay")?.classList.contains("is-open"); }

function openPalette(question = "") {
  const ov = document.getElementById("paletteOverlay");
  if (!ov) return;
  lastFocus = document.activeElement;
  ov.classList.add("is-open");
  ov.setAttribute("aria-hidden", "false");
  syncBodyLock();
  renderPaletteSuggestions();
  setTimeout(() => {
    document.getElementById("paletteInput")?.focus();
    if (question) askAura(question);
  }, 60);
}
function closePalette() {
  const ov = document.getElementById("paletteOverlay");
  if (!ov) return;
  ov.classList.remove("is-open");
  ov.setAttribute("aria-hidden", "true");
  syncBodyLock();
  lastFocus?.focus?.();
}
function openDrawer(html) {
  const ov = document.getElementById("drawerOverlay");
  const body = document.getElementById("drawerBody");
  if (!ov || !body) return;
  body.innerHTML = html;
  ov.classList.add("is-open");
  ov.setAttribute("aria-hidden", "false");
  syncBodyLock();
  body.scrollTop = 0;
}
function closeDrawer() {
  const ov = document.getElementById("drawerOverlay");
  if (!ov) return;
  ov.classList.remove("is-open");
  ov.setAttribute("aria-hidden", "true");
  syncBodyLock();
}
function openModal(html) {
  const ov = document.getElementById("modalOverlay");
  const body = document.getElementById("modalBody");
  if (!ov || !body) return;
  body.innerHTML = html;
  ov.classList.add("is-open");
  ov.setAttribute("aria-hidden", "false");
  syncBodyLock();
}
function closeModal() {
  const ov = document.getElementById("modalOverlay");
  if (!ov) return;
  ov.classList.remove("is-open");
  ov.setAttribute("aria-hidden", "true");
  document.getElementById("modalBody")?.classList.remove("modal-wide");
  syncBodyLock();
}

/* ---------------- customer 360 ---------------- */
function openCustomer(id) {
  const c = RFM_BY_ID.get(id);
  if (!c) { showToast("Customer not found in the RFM base", "i-alert"); return; }
  if (isPaletteOpen()) closePalette();
  const s = SEG_BY_KEY[c.segment];
  const all = ORDERS.filter(o => o.customer === id).sort((a, b) => b.date.localeCompare(a.date));
  const delivered = all.filter(o => o.status === "Delivered");
  const returned = all.filter(o => o.status === "Returned");
  const cancelled = all.filter(o => o.status === "Cancelled");
  const revenue = sum(delivered, o => o.revenue);
  const profit = sum(delivered, o => o.profit);
  const failed = returned.length + cancelled.length;
  const risk = all.length ? failed / all.length * 100 : 0;
  const avgDiscount = mean(delivered, o => o.discount);
  const rating = mean(delivered, o => o.rating);
  const cats = [...by(delivered, o => o.category).entries()].map(([name, arr]) => ({ name, revenue: sum(arr, o => o.revenue), orders: arr.length })).sort((a, b) => b.revenue - a.revenue);
  const maxCat = Math.max(1, ...cats.map(x => x.revenue));
  const timeline = all.slice(0, 6).map(o => `<div class="timeline-item"><span class="amt">${fmtMoney(o.revenue)}</span><b>${o.id} · ${o.status}</b><small>${fmtDate(o.date)} · ${o.payment} · ${o.product}</small></div>`).join("");

  openDrawer(`<div class="drawer-top">
    <div class="drawer-id">
      <div class="drawer-avatar">${initials(c.id)}</div>
      <div><h3>${c.id}</h3><p>${s.label} · ${esc(c.state)} · ${c.tier}</p></div>
    </div>
    <button class="icon-btn" data-action="close-drawer" aria-label="Close Customer 360"><svg class="icon"><use href="#i-x"/></svg></button>
  </div>
  <div class="drawer-body">
    <div class="drawer-section" style="border-color:${hexToRgba(s.color, .28)};background:linear-gradient(150deg,${hexToRgba(s.color, .09)},rgba(18,24,38,.02))">
      <div class="eyebrow" style="color:${s.color}"><span class="seg-dot" style="background:${s.color}"></span>${s.label}</div>
      <p style="font-size:10px;color:var(--muted);line-height:1.55;margin-top:7px">${s.description}</p>
      <div class="rfm-grid" style="margin-top:11px">
        <div class="rfm-box"><span>RECENCY</span><b>${fmtInt(c.r)}<small>d</small></b><small>days since last order</small></div>
        <div class="rfm-box"><span>FREQUENCY</span><b>${c.f}</b><small>delivered orders</small></div>
        <div class="rfm-box"><span>MONETARY</span><b>${inrCompact(c.m)}</b><small>lifetime spend</small></div>
      </div>
    </div>

    <div class="drawer-section">
      <h4>Value & behaviour</h4>
      <div class="stat-line"><span>Delivered revenue</span><b>${fmtMoney(revenue)}</b></div>
      <div class="stat-line"><span>Delivered profit</span><b>${fmtMoney(profit)}</b></div>
      <div class="stat-line"><span>Orders / delivered</span><b>${all.length} / ${delivered.length}</b></div>
      <div class="stat-line"><span>Avg discount received</span><b>${fmtPct(avgDiscount)}</b></div>
      <div class="stat-line"><span>Avg rating (delivered)</span><b>${fmtNum(rating, 2)} / 5</b></div>
      <div class="stat-line"><span>First / last order</span><b>${fmtDate(c.first)} → ${fmtDate(c.last)}</b></div>
      <div class="stat-line"><span>Favourite category</span><b>${esc(c.fav)}</b></div>
      <div class="stat-line"><span>Last payment mode</span><b>${c.pay}</b></div>
      <div class="risk-meter" style="margin-top:9px"><div class="track"><i style="width:${clamp(risk, 0, 100)}%"></i></div><div class="meta"><span>0% FAILED</span><span>${fmtPct(risk)} of this customer's orders</span><span>100%</span></div></div>
    </div>

    <div class="drawer-section">
      <h4>Category mix</h4>
      ${cats.length ? cats.slice(0, 4).map(x => `<div class="cat-row" style="cursor:default">
        <span class="cat-ico" style="color:${categoryColor(x.name)}">${categoryIcon(x.name)}</span>
        <div class="cat-main"><div class="cat-top"><span class="cat-name">${x.name}</span><span class="cat-val">${inrCompact(x.revenue)}</span></div><div class="cat-bar"><i style="width:${x.revenue / maxCat * 100}%;background:${categoryColor(x.name)}"></i></div></div>
        <span class="cat-share">${x.orders}×</span>
      </div>`).join("") : `<div class="mini-note">No delivered category mix.</div>`}
    </div>

    <div class="action-note"><b>Next best action:</b> ${s.action}</div>

    <div class="drawer-section">
      <h4>Recent orders</h4>
      <div class="timeline">${timeline || '<div class="mini-note">No orders found.</div>'}</div>
    </div>

    <div class="msg-actions">
      <button class="btn btn-sm btn-primary" data-action="add-to-campaign" data-value="${c.id}"><svg class="icon"><use href="#i-target"/></svg>ADD TO CAMPAIGN</button>
      <button class="btn btn-sm" data-action="view-customer-orders" data-value="${c.id}"><svg class="icon"><use href="#i-search"/></svg>VIEW ORDERS</button>
      <button class="btn btn-sm" data-action="copy-customer" data-value="${c.id}"><svg class="icon"><use href="#i-copy"/></svg>COPY ID</button>
    </div>
    <div class="mini-note">Customer ID reuse caveat: 259 IDs appear with different names in the source. Treat this profile as directional.</div>
  </div>`);
}

/* ---------------- AURA Copilot ---------------- */
function renderPaletteSuggestions() {
  const host = document.getElementById("paletteSuggests");
  if (!host) return;
  const questions = [
    "What is driving revenue?",
    "Which segment should I win back?",
    "Where is value leaking?",
    "Is discounting working?",
    "Compare mobile app and website",
    "Top 5 products",
    "What should I do next?"
  ];
  host.innerHTML = questions.map(q => `<button class="suggest" data-ask="${esc(q)}">${q}</button>`).join("");
}

function ensurePaletteWelcome() {
  const thread = document.getElementById("paletteThread");
  if (!thread || thread.dataset.started) return;
  thread.dataset.started = "1";
  thread.innerHTML = `<div class="palette-empty"><b>Ask in plain English.</b> Every answer is computed live from the current filtered dataset, inside this browser. There is no external API and no network call.<br><br>Try a question below, or ask about revenue, products, states, payments, returns, discounts or customer segments.</div>`;
}

function askAura(query) {
  const thread = document.getElementById("paletteThread");
  if (!thread) return;
  ensurePaletteWelcome();
  const q = String(query || "").trim();
  if (!q) return;
  thread.querySelector(".palette-empty")?.remove();
  thread.insertAdjacentHTML("beforeend", `<div class="msg user"><div class="msg-user-bubble">${esc(q)}</div></div>`);
  state.paletteHistory.push({ role: "user", text: q });

  let ans;
  try {
    ans = answerQuestion(q);
  } catch (err) {
    console.error("AURA copilot error", err);
    ans = auraAnswer(`I hit a snag computing that answer. Try a different question, or reset the scope if the filter combination is unusual.`, { actions: [{ label: "Reset scope", action: "reset-filters", icon: "i-refresh" }] });
  }
  const actions = (ans.actions || []).map(a => a.goto
    ? `<button class="btn btn-tiny" data-goto="${a.goto}"><svg class="icon"><use href="#${a.icon || "i-arrow"}"/></svg>${a.label}</button>`
    : `<button class="btn btn-tiny" data-action="${a.action}" ${a.value ? `data-value="${esc(a.value)}"` : ""}><svg class="icon"><use href="#${a.icon || "i-arrow"}"/></svg>${a.label}</button>`
  ).join("");
  thread.insertAdjacentHTML("beforeend", `<div class="msg"><div class="msg-avatar"><svg class="icon"><use href="#i-spark"/></svg></div><div class="msg-body">
    <div class="msg-answer">${currentScopeNote()}${ans.html}</div>
    ${ans.card || ""}
    ${actions ? `<div class="msg-actions">${actions}</div>` : ""}
  </div></div>`);
  state.paletteHistory.push({ role: "aura", text: ans.html });
  thread.scrollTop = thread.scrollHeight;
}

function currentScopeNote() {
  const active = Object.entries(state.filters).filter(([k, v]) => k === "period" ? v !== "all" : !!v);
  if (!active.length) return "";
  return `<div class="mini-note" style="margin-bottom:7px">SCOPE · ${active.map(([k, v]) => esc(filterLabel(k, v))).join(" · ")}</div>`;
}

function auraAnswer(html, { actions = [], card = "" } = {}) {
  return { html, actions, card };
}

function barsCard(items, formatter, color = "#A8DC00") {
  const max = Math.max(1, ...items.map(i => Math.abs(i.value)));
  return `<div class="msg-card"><div class="mini-bars">${items.map(i => `
    <div class="msg-bar"><span title="${esc(i.label)}">${esc(i.label)}</span><div class="bar-track"><i style="width:${Math.max(2, Math.abs(i.value) / max * 100)}%;background:${i.color || color}"></i></div><b>${formatter(i.value)}</b></div>`).join("")}</div></div>`;
}

function statCard(rows) {
  return `<div class="msg-card">${rows.map(r => `<div class="stat-line"><span>${r[0]}</span><b>${r[1]}</b></div>`).join("")}</div>`;
}

function answerQuestion(query) {
  const q = query.toLowerCase();
  const m = computeMetrics();
  const scope = getRfmScope();
  const segs = segmentAggregates(scope);
  const seg = key => segs.find(s => s.key === key) || { customers: 0, shareRevenue: 0, avgRecency: 0, avgMonetary: 0, shareCustomers: 0 };
  const hv = seg("high_value");
  const repeat = seg("repeat");
  const recent = seg("recent");
  const dormant = seg("dormant");
  const has = (...words) => words.some(w => q.includes(w));

  if (!m.counts.all) {
    return auraAnswer("This scope has no orders, so there is nothing to model. Reset the filters and ask again.", {
      actions: [{ label: "Reset scope", action: "reset-filters", icon: "i-refresh" }]
    });
  }

  if (q.length < 3 || has("help", "what can you do", "how does this work")) {
    return auraAnswer(`I am a deterministic analytics copilot. I read the same filtered dataset as the page and compute an answer on the spot. Ask me about <b>revenue, profit, products, categories, states, city tiers, payments, channels, returns, discounts, ratings, seasons or customer segments</b>.`, {
      actions: [{ label: "Command Center", goto: "overview", icon: "i-grid" }, { label: "Data Trust", goto: "trust", icon: "i-shield" }]
    });
  }

  if (has("summary", "overview", "how is the business", "how are we doing", "headline", "snapshot")) {
    return auraAnswer(`The business delivered <b>${inrCompact(m.revenue)}</b> across <b>${fmtInt(m.counts.delivered)}</b> orders at a <b>${fmtPct(m.margin)}</b> margin. <b>${inrCompact(m.failedValue)}</b> (${fmtPct(m.failureValueShare)} of gross value) is trapped in returns and cancellations. Repeat buyers are only <b>${fmtPct(m.repeatRate)}</b>, while the high-value one-time pool is <b>${fmtPct(hv.shareRevenue)}</b> of revenue and has been idle for roughly <b>${Math.round(hv.avgRecency)} days</b>.`, {
      card: barsCard(segs.map(s => ({ label: s.short, value: s.shareRevenue, color: s.color })), v => fmtPct(v)),
      actions: [{ label: "Leakage Lab", goto: "leakage", icon: "i-alert" }, { label: "Customer Intelligence", goto: "customers", icon: "i-users" }, { label: "Board plan", goto: "actions", icon: "i-target" }]
    });
  }

  if (has("what should", "recommend", "next step", "priority", "priorities", "action", "plan", "opportunity")) {
    const actions = buildActions(m, segs).slice().sort((a, b) => b.profit - a.profit).slice(0, 3);
    return auraAnswer(`The three highest-value moves in this scope are: ${actions.map((a, i) => `<b>${i + 1}. ${a.title}</b> — ${a.revenue ? inrCompact(a.revenue) + " gross revenue" : inrCompact(a.profit) + " direct profit"} upside (${a.horizon})`).join("; ")}. They overlap, so read the plan as a portfolio rather than a sum.`, {
      actions: [{ label: "Open Action Center", goto: "actions", icon: "i-target" }, { label: "Executive brief", action: "open-brief", icon: "i-book" }]
    });
  }

  if (has("return", "returns", "refund", "leak", "cancel", "cancellation", "failed", "failure", "risk", "loss")) {
    const topLeak = m.categories.slice().sort((a, b) => b.failedValue - a.failedValue).slice(0, 4);
    const channelGap = m.channels.find(c => c.name === "Mobile App");
    return auraAnswer(`Value at risk is <b>${inrCompact(m.failedValue)}</b>, or <b>${fmtPct(m.failureValueShare)}</b> of gross value. Returns account for <b>${inrCompact(sum(m.returned, o => o.revenue))}</b> and cancellations <b>${inrCompact(sum(m.cancelled, o => o.revenue))}</b>. ${topLeak[0] ? `${topLeak[0].name} leaks the most at ${inrCompact(topLeak[0].failedValue)}.` : ""} The mobile app returns <b>${fmtPp(m.channelFailGap)}</b> more than the website${channelGap ? ` (${fmtPct(channelGap.returnRate)} vs ${fmtPct(m.channels.find(c => c.name === "Website")?.returnRate || 0)})` : ""}.`, {
      card: barsCard(topLeak.map(c => ({ label: c.name, value: c.failedValue, color: c.color })), v => inrCompact(v)),
      actions: [{ label: "Leakage Lab", goto: "leakage", icon: "i-alert" }, { label: "Recovery plan", goto: "actions", icon: "i-target" }]
    });
  }

  if (has("discount", "offer", "promo", "price", "pricing")) {
    const bands = m.bands.map(b => ({ label: b.label, value: b.qty }));
    return auraAnswer(`Discounts average <b>${fmtPct(m.avgDiscount)}</b>. Across the observed bands, the correlation with quantity is <b>${fmtNum(m.correlations.discountQty, 3)}</b>, with margin <b>${fmtNum(m.correlations.discountMargin, 3)}</b> and rating <b>${fmtNum(m.correlations.discountRating, 3)}</b>. In plain English: deeper discounts are not buying more units or better reviews. That makes blanket discounting a margin decision, not a growth lever.`, {
      card: barsCard(bands, v => `${fmtNum(v, 2)}u`),
      actions: [{ label: "Discount lab", goto: "sales", icon: "i-percent" }, { label: "Cap the discount", action: "open-action", value: "discount", icon: "i-target" }]
    });
  }

  if (has("mobile", "app", "website", "web", "channel")) {
    return auraAnswer(`The two channels behave differently. ${m.channels.map(c => `<b>${c.name}</b>: ${fmtPct(c.share)} of orders, ${fmtPct(c.returnRate)} returns, ${fmtPct(c.cancelRate)} cancellations and ${fmtMoney(c.aov)} AOV`).join(". ")}. The return gap is <b>${fmtPp(m.channelFailGap)}</b> in favour of the website. Closing mobile product detail and checkout friction is a focused operational fix.`, {
      actions: [{ label: "Leakage Lab", goto: "leakage", icon: "i-alert" }, { label: "Mobile playbook", action: "open-action", value: "mobile", icon: "i-phone" }]
    });
  }

  if (has("payment", "upi", "cod", "cash on delivery", "credit", "debit", "emi", "net banking")) {
    const topPay = m.payments.slice().sort((a, b) => b.orders - a.orders);
    const upi = m.payments.find(p => p.name === "UPI");
    return auraAnswer(`Payment is spread evenly. ${topPay.slice(0, 3).map(p => `<b>${p.name}</b> ${fmtPct(p.share)} of orders`).join(", ")}. UPI cancellation is <b>${upi ? fmtPct(upi.cancelRate) : "—"}</b>, one of the clearest risk signals in the file. The value is in confirmation and dispatch discipline, not in chasing a single payment method.`, {
      card: barsCard(topPay.map(p => ({ label: p.name, value: p.orders, color: p.color })), v => fmtInt(v)),
      actions: [{ label: "Payment risk map", goto: "leakage", icon: "i-alert" }]
    });
  }

  if (has("season", "seasonal", "month", "november", "october", "festive", "diwali", "peak", "q4", "quarter")) {
    return auraAnswer(`${m.peakMonth ? `<b>${m.peakMonth.long}</b> is the peak month at <b>${inrCompact(m.peakMonth.revenue)}</b>` : "No monthly peak is available"}. October–November runs <b>${fmtPct(m.festive.uplift)}</b> above the other months in the complete years, driven by November (${inrCompact(m.festive.novAvg)} average vs ${inrCompact(m.festive.octAvg)} in October). Order counts rise much less than value, so this is a high-value basket effect, not just more traffic.`, {
      card: barsCard(m.monthly.slice(-8).map(x => ({ label: x.label, value: x.revenue })), v => inrCompact(v), "#6D5AE6"),
      actions: [{ label: "Seasonality matrix", goto: "sales", icon: "i-chart" }]
    });
  }

  if (has("state", "region", "geography", "tier", "city", "location", "north", "south", "east", "west", "central")) {
    if (has("tier", "city tier")) {
      return auraAnswer(`Tier-3 cities buy fewer orders but larger baskets. ${m.tiers.map(t => `<b>${t.name}</b>: ${fmtPct(t.share)} of revenue, ${fmtMoney(t.aov)} AOV, ${fmtPct(t.failureRate)} failure`).join(". ")}. That supports delivery-network investment and premium assortment in Tier-3, not a blanket discount.`, {
        card: barsCard(m.tiers.map(t => ({ label: t.name, value: t.aov, color: t.color })), v => inrCompact(v)),
        actions: [{ label: "Sales Studio", goto: "sales", icon: "i-chart" }, { label: "Tier-3 playbook", action: "open-action", value: "tier3", icon: "i-pin" }]
      });
    }
    const top = m.states.slice(0, 5);
    return auraAnswer(`Demand is spread across ${m.states.length} states. ${top.map(s => `<b>${s.name}</b> ${fmtPct(s.share)}`).join(", ")}. The top five states account for <b>${fmtPct(pctOf(sum(top, s => s.revenue), m.revenue))}</b> of delivered revenue, so a national approach still makes sense; use state-level interventions only where failure or AOV is clearly out of line.`, {
      card: barsCard(top.map(s => ({ label: s.name, value: s.revenue })), v => inrCompact(v)),
      actions: [{ label: "Demand map", goto: "overview", icon: "i-pin" }, { label: "Leakage by state", goto: "leakage", icon: "i-alert" }]
    });
  }

  if (has("product", "sku", "item", "seller", "best seller", "bestseller")) {
    const top = m.products.slice(0, 5);
    return auraAnswer(`The top product is <b>${esc(top[0]?.name || "—")}</b> at <b>${inrCompact(top[0]?.revenue || 0)}</b>. The long tail is steep: <b>${m.pareto.eightyRank}</b> of ${m.products.length} products produce 80% of revenue, and the top ten account for <b>${fmtPct(sum(m.products.slice(0, 10), p => p.share))}</b>. Protect availability and delivery quality for the head; do not treat the tail equally.`, {
      card: barsCard(top.map(p => ({ label: p.name, value: p.revenue })), v => inrCompact(v), "#6D5AE6"),
      actions: [{ label: "Product Pareto", goto: "sales", icon: "i-chart" }]
    });
  }

  if (has("category", "categories", "electronics", "home & kitchen", "beauty", "fashion", "sports", "books")) {
    const specific = m.categories.find(c => q.includes(c.name.toLowerCase()));
    if (specific) {
      return auraAnswer(`<b>${specific.name}</b> delivers <b>${inrCompact(specific.revenue)}</b>, <b>${fmtPct(specific.share)}</b> of revenue from ${fmtPct(specific.orderShare)} of orders. Its margin is <b>${fmtPct(specific.margin)}</b>, AOV <b>${fmtMoney(specific.aov)}</b>, average discount <b>${fmtPct(specific.avgDiscount)}</b> and failed value <b>${inrCompact(specific.failedValue)}</b>.`, {
        actions: [{ label: `Filter to ${specific.name}`, action: "filter-category", value: specific.name, icon: "i-filter" }, { label: "Category scorecard", goto: "sales", icon: "i-chart" }]
      });
    }
    const top = m.categories.slice(0, 5);
    return auraAnswer(`<b>${top[0]?.name || "—"}</b> is the revenue engine with <b>${fmtPct(top[0]?.share || 0)}</b> of delivered revenue. Margins are remarkably even across categories (${fmtPct(Math.min(...m.categories.map(c => c.margin)))} to ${fmtPct(Math.max(...m.categories.map(c => c.margin)))}), so the category story is about scale, not profitability.`, {
      card: barsCard(top.map(c => ({ label: c.name, value: c.revenue, color: c.color })), v => inrCompact(v)),
      actions: [{ label: "Sales Studio", goto: "sales", icon: "i-chart" }]
    });
  }

  if (has("segment", "rfm", "repeat", "loyal", "win back", "winback", "high value", "high-value", "dormant", "churn", "retention")) {
    if (has("repeat", "loyal")) {
      return auraAnswer(`Repeat buyers are <b>${fmtInt(repeat.customers)}</b> customers, just <b>${fmtPct(repeat.shareCustomers)}</b> of the base, but they carry <b>${fmtPct(repeat.shareRevenue)}</b> of revenue and average <b>${fmtNum(repeat.avgFrequency || 2, 2)}</b> orders. Protect them with service recovery and early access rather than deeper discounts.`, {
        actions: [{ label: "Customer Intelligence", goto: "customers", icon: "i-users" }, { label: "Loyalty play", action: "open-action", value: "recent", icon: "i-heart" }]
      });
    }
    return auraAnswer(`The first win-back target is the <b>high-value one-time</b> group: <b>${fmtInt(hv.customers)}</b> customers, <b>${fmtPct(hv.shareRevenue)}</b> of lifetime revenue, idle for about <b>${Math.round(hv.avgRecency)} days</b>. Recent buyers (<b>${fmtInt(recent.customers)}</b>) are the second-purchase audience. Dormant low-value (<b>${fmtInt(dormant.customers)}</b>) is only <b>${fmtPct(dormant.shareRevenue)}</b> of revenue; keep it low-cost.`, {
      card: barsCard(segs.map(s => ({ label: s.short, value: s.shareRevenue, color: s.color })), v => fmtPct(v)),
      actions: [{ label: "Build win-back", action: "campaign-segment", value: "high_value", icon: "i-target" }, { label: "Customer Intelligence", goto: "customers", icon: "i-users" }]
    });
  }

  if (has("best customer", "top customer", "who buys", "biggest customer", "highest spend")) {
    const top = scope.slice().sort((a, b) => b.m - a.m).slice(0, 5);
    return auraAnswer(`The highest lifetime spend in this scope is <b>${top[0]?.id || "—"}</b> at <b>${fmtMoney(top[0]?.m || 0)}</b>. Top five listed below. Click one to open its Customer 360 profile.`, {
      card: `<div class="msg-card"><div class="mini-bars">${top.map(c => `<div class="msg-bar"><span>${c.id}</span><b style="width:65px;color:var(--muted)">${inrCompact(c.m)}</b><button class="text-btn" data-action="open-customer" data-value="${c.id}">OPEN</button></div>`).join("")}</div></div>`,
      actions: [{ label: "Customer book", goto: "customers", icon: "i-users" }]
    });
  }

  if (has("rating", "satisfaction", "review", "star")) {
    return auraAnswer(`The average rating is <b>${fmtNum(m.avgRating, 3)} / 5</b> on delivered orders. The discount–rating correlation is <b>${fmtNum(m.correlations.discountRating, 3)}</b>, effectively zero. Ratings are nearly uniform and also present on failed orders, so they should not be used as a satisfaction driver without better review data.`, {
      actions: [{ label: "Data Trust caveats", goto: "trust", icon: "i-shield" }]
    });
  }

  if (has("profit", "margin", "contribution")) {
    return auraAnswer(`Net profit is <b>${inrCompact(m.profit)}</b> at a <b>${fmtPct(m.margin)}</b> gross margin. Every category sits in a narrow 39–41% band, so profit is driven by revenue scale and failure control, not by category mix. The biggest profit lever is recovering failed value, followed by discount discipline.`, {
      card: barsCard(m.categories.map(c => ({ label: c.name, value: c.profit, color: c.color })), v => inrCompact(v), "#6D5AE6"),
      actions: [{ label: "Sales Studio", goto: "sales", icon: "i-chart" }, { label: "Plan", goto: "actions", icon: "i-target" }]
    });
  }

  if (has("order", "orders", "aov", "basket", "units", "volume")) {
    return auraAnswer(`There are <b>${fmtInt(m.counts.all)}</b> orders in scope; <b>${fmtInt(m.counts.delivered)}</b> were delivered (<b>${fmtPct(pctOf(m.counts.delivered, m.counts.all))}</b>). Average order value is <b>${fmtMoney(m.aov)}</b> and the delivered basket averages <b>${fmtNum(m.delivered.length ? m.units / m.delivered.length : 0, 2)}</b> units.`, {
      actions: [{ label: "Sales Studio", goto: "sales", icon: "i-chart" }, { label: "Leakage Lab", goto: "leakage", icon: "i-alert" }]
    });
  }

  if (has("revenue", "sales", "money", "top line", "growth", "value")) {
    return auraAnswer(`Delivered revenue is <b>${inrCompact(m.revenue)}</b> from <b>${fmtInt(m.counts.delivered)}</b> delivered orders, with an AOV of <b>${fmtMoney(m.aov)}</b>. <b>${m.topCategory?.name || "—"}</b> contributes <b>${fmtPct(m.topCategory?.share || 0)}</b>, and ${m.peakMonth ? `<b>${m.peakMonth.long}</b> is the peak month at <b>${inrCompact(m.peakMonth.revenue)}</b>` : "no peak month is available"}.`, {
      card: barsCard(m.monthly.slice(-8).map(x => ({ label: x.label, value: x.revenue })), v => inrCompact(v)),
      actions: [{ label: "Sales Studio", goto: "sales", icon: "i-chart" }, { label: "Category mix", goto: "overview", icon: "i-grid" }]
    });
  }

  return auraAnswer(`I do not have a model for that exact question yet. I can answer questions about <b>revenue, profit, orders, products, categories, states, city tiers, payments, channels, returns, discounts, ratings, seasons or customer segments</b>. Try one of the suggestion chips, or ask "what should I do next?"`, {
    actions: [{ label: "Ask about leakage", goto: "leakage", icon: "i-alert" }, { label: "Ask about customers", goto: "customers", icon: "i-users" }]
  });
}

/* ---------------- boot ---------------- */
init();

