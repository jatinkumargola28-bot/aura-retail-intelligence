/* ============================================================
   AURA · core data engine, state, formatters and shared helpers
   ============================================================ */

let DATA = window.AURA_DATA;
let ORDERS = DATA.orders;
let RFM = DATA.rfm;
let RFM_BY_ID = new Map(RFM.map(c => [c.id, c]));
let SEGMENTS = DATA.segments;
let SEG_BY_KEY = Object.fromEntries(SEGMENTS.map(s => [s.key, s]));
let META = DATA.meta;
let CATEGORY_META = META.category_meta;
let MONTH_KEYS = META.months;
let STATUS_COLORS = META.status_color;

const MONTH_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
let CATEGORY_ORDER = ["Electronics", "Home & Kitchen", "Sports", "Fashion", "Beauty", "Books"];
let PAYMENTS = ["Net Banking", "EMI", "Debit Card", "Credit Card", "Cash on Delivery", "UPI"];
let PAY_COLORS = {
  "Net Banking": "#A8DC00", "EMI": "#6D5AE6", "Debit Card": "#00BFA8",
  "Credit Card": "#F4763B", "Cash on Delivery": "#E8A100", "UPI": "#E8548E"
};
const TIER_COLORS = { "Tier-1": "#A8DC00", "Tier-2": "#6D5AE6", "Tier-3": "#00BFA8" };
const ZONE_COLORS = { North: "#A8DC00", South: "#6D5AE6", East: "#00BFA8", West: "#F4763B", Central: "#E8A100", Other: "#8B8FA0" };
let PERIODS = [
  { v: "all", label: "All time" },
  { v: "2024", label: "2024 · Q1" },
  { v: "2023", label: "2023" },
  { v: "2022", label: "2022" },
  { v: "last12", label: "Last 12 months" }
];
let LAST12_START = "2023-04-01";

function rebuildGlobal() {
  const delivered = ORDERS.filter(o => o.status === "Delivered");
  const failed = ORDERS.filter(o => o.status !== "Delivered");
  const revenue = delivered.reduce((a, o) => a + o.revenue, 0);
  const profit = delivered.reduce((a, o) => a + o.profit, 0);
  const returned = ORDERS.filter(o => o.status === "Returned");
  const cancelled = ORDERS.filter(o => o.status === "Cancelled");
  return {
    revenue,
    profit,
    margin: revenue ? (profit / revenue) * 100 : 0,
    aov: delivered.length ? revenue / delivered.length : 0,
    failedValue: failed.reduce((a, o) => a + o.revenue, 0),
    returnedValue: returned.reduce((a, o) => a + o.revenue, 0),
    cancelledValue: cancelled.reduce((a, o) => a + o.revenue, 0),
    highValueRevenue: SEGMENTS.find(s => s.key === "high_value")?.revenue || 0,
    highValueCustomers: SEGMENTS.find(s => s.key === "high_value")?.customers || 0,
    deliveredOrders: delivered.length,
    allOrders: ORDERS.length
  };
}
let GLOBAL = rebuildGlobal();

const state = {
  page: "overview",
  filters: { period: "all", category: "", state: "", tier: "", channel: "", payment: "" },
  chartMetric: "revenue",
  chartGrain: "month",
  heatMetric: "revenue",
  salesTrajectory: "revenue",
  segmentLens: "all",
  discountBand: 1,
  discountExtra: 5,
  discountLift: 10,
  recovery: { returns: 20, cancels: 15 },
  scenario: { leak: 20, winback: 10, cost: 5 },
  selectedCustomers: new Set(),
  paletteHistory: [],
  orderTable: { q: "", status: "all", page: 1, sort: "date-desc" },
  customerTable: { q: "", segment: "all", page: 1, sort: "m-desc" },
  campaign: { segment: "high_value", offer: 15, response: 5, audience: 500 },
  actionPlan: new Set(["winback", "leakage", "discount", "mobile", "recent"]),
  lastMetrics: null
};

let chartSeq = 0;

/* ---------------- data helpers ---------------- */
const sum = (arr, fn = x => x) => arr.reduce((a, x) => a + (Number(fn(x)) || 0), 0);
const mean = (arr, fn = x => x) => {
  const vals = arr.map(fn).filter(v => v !== null && v !== undefined && v !== "" && Number.isFinite(Number(v)));
  return vals.length ? vals.reduce((a, b) => a + Number(b), 0) / vals.length : 0;
};
const median = (arr, fn = x => x) => {
  if (!arr.length) return 0;
  const v = arr.map(fn).sort((a, b) => a - b);
  const mid = Math.floor(v.length / 2);
  return v.length % 2 ? v[mid] : (v[mid - 1] + v[mid]) / 2;
};
const uniq = arr => [...new Set(arr)];
const debounce = (fn, ms = 180) => {
  let t;
  return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); };
};
const by = (arr, fn) => {
  const m = new Map();
  for (const item of arr) {
    const k = fn(item);
    if (!m.has(k)) m.set(k, []);
    m.get(k).push(item);
  }
  return m;
};
const pearson = (xs, ys) => {
  const n = xs.length;
  if (n < 3) return 0;
  const mx = mean(xs), my = mean(ys);
  let num = 0, dx = 0, dy = 0;
  for (let i = 0; i < n; i++) {
    const a = xs[i] - mx, b = ys[i] - my;
    num += a * b; dx += a * a; dy += b * b;
  }
  return dx && dy ? num / Math.sqrt(dx * dy) : 0;
};

function getFiltered() {
  const f = state.filters;
  return ORDERS.filter(o => {
    if (f.period === "2024" && !o.date.startsWith("2024")) return false;
    if (f.period === "2023" && !o.date.startsWith("2023")) return false;
    if (f.period === "2022" && !o.date.startsWith("2022")) return false;
    if (f.period === "last12" && o.date < LAST12_START) return false;
    if (f.category && o.category !== f.category) return false;
    if (f.state && o.state !== f.state) return false;
    if (f.tier && o.tier !== f.tier) return false;
    if (f.channel && o.channel !== f.channel) return false;
    if (f.payment && o.payment !== f.payment) return false;
    return true;
  });
}

function hasActiveFilters() {
  return Object.entries(state.filters).some(([k, v]) => k !== "period" ? !!v : v !== "all");
}

function activeFilterCount() {
  return Object.entries(state.filters).filter(([k, v]) => k === "period" ? v !== "all" : !!v).length;
}

function monthKey(date) { return date.slice(0, 7); }
function monthLabel(key) {
  const [y, m] = key.split("-");
  return `${MONTH_SHORT[Number(m) - 1]} ${String(y).slice(2)}`;
}
function monthLong(key) {
  const [y, m] = key.split("-");
  return `${MONTH_SHORT[Number(m) - 1]} ${y}`;
}
function quarterOf(key) {
  const [y, m] = key.split("-");
  return `${y}-Q${Math.floor((Number(m) - 1) / 3) + 1}`;
}
function quarterLabel(q) {
  const [y, n] = q.split("-");
  return `${n} ${String(y).slice(2)}`;
}
function fmtDate(date) {
  if (!date) return "—";
  const [y, m, d] = date.split("-");
  return `${Number(d)} ${MONTH_SHORT[Number(m) - 1]} ${String(y).slice(2)}`;
}
function fmtDateLong(date) {
  if (!date) return "—";
  const [y, m, d] = date.split("-");
  return `${Number(d)} ${MONTH_SHORT[Number(m) - 1]} ${y}`;
}
function daysBetween(a, b) {
  const da = new Date(a + "T00:00:00");
  const db = new Date(b + "T00:00:00");
  return Math.max(0, Math.round((db - da) / 86400000));
}
function dateRangeOf(orders) {
  if (!orders.length) return { start: null, end: null };
  let start = orders[0].date, end = orders[0].date;
  for (const o of orders) {
    if (o.date < start) start = o.date;
    if (o.date > end) end = o.date;
  }
  return { start, end };
}
function monthsBetween(start, end) {
  const out = [];
  if (!start || !end) return out;
  let [y, m] = start.slice(0, 7).split("-").map(Number);
  const [ey, em] = end.slice(0, 7).split("-").map(Number);
  while (y < ey || (y === ey && m <= em)) {
    out.push(`${y}-${String(m).padStart(2, "0")}`);
    m++;
    if (m > 12) { m = 1; y++; }
  }
  return out;
}

/* ---------------- formatters ---------------- */
const fmtInt = n => Math.round(Number(n) || 0).toLocaleString("en-IN");
const fmtNum = (n, d = 1) => (Number(n) || 0).toFixed(d);
const fmtPct = (n, d = 1) => `${(Number(n) || 0).toFixed(d)}%`;
const fmtPp = n => `${(Number(n) || 0).toFixed(1)} pp`;
const fmtMoney = n => `₹${Math.round(Number(n) || 0).toLocaleString("en-IN")}`;
const fmtDecimals = (n, d = 2) => (Number(n) || 0).toLocaleString("en-IN", { minimumFractionDigits: d, maximumFractionDigits: d });

function moneyParts(n) {
  const num = Number(n) || 0;
  const abs = Math.abs(num);
  if (abs >= 10000000) return { sign: num < 0 ? "−" : "", value: (abs / 10000000).toFixed(2), unit: "Cr" };
  if (abs >= 100000) return { sign: num < 0 ? "−" : "", value: (abs / 100000).toFixed(2), unit: "L" };
  if (abs >= 1000) return { sign: num < 0 ? "−" : "", value: (abs / 1000).toFixed(1), unit: "K" };
  return { sign: num < 0 ? "−" : "", value: Math.round(abs).toString(), unit: "" };
}
function inrCompact(n) {
  const p = moneyParts(n);
  return `${p.sign}₹${p.value}${p.unit ? ` ${p.unit}` : ""}`;
}
function moneyHTML(n) {
  const p = moneyParts(n);
  return `<span class="cur">₹</span>${p.sign}${p.value}${p.unit ? `<span class="unit">${p.unit}</span>` : ""}`;
}
function shortMoney(n) {
  const p = moneyParts(n);
  return `${p.sign}₹${p.value}${p.unit ? " " + p.unit : ""}`;
}
function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
function pctOf(a, b) { return b ? (a / b) * 100 : 0; }
function clamp(v, a, b) { return Math.min(b, Math.max(a, v)); }
function hexToRgba(hex, a) {
  const h = hex.replace("#", "");
  const n = parseInt(h.length === 3 ? h.split("").map(c => c + c).join("") : h, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}
function heatColor(t) {
  const v = clamp(t, 0, 1);
  const h = 150 - 76 * v;
  const s = 55 + 35 * v;
  const l = 92 - 32 * v;
  return `hsl(${h.toFixed(1)} ${s.toFixed(1)}% ${l.toFixed(1)}%)`;
}
function categoryColor(name) { return CATEGORY_META[name]?.color || "#8B8FA0"; }
function categoryIcon(name) {
  const icon = CATEGORY_META[name]?.icon || "box";
  const map = { chip: "i-cpu", home: "i-home", sport: "i-sport", shirt: "i-shirt", sparkle: "i-spark", book: "i-book", box: "i-box" };
  return `<svg class="icon"><use href="#${map[icon] || "i-box"}"/></svg>`;
}
function paymentIcon(name) {
  const map = { "UPI": "i-phone", "Credit Card": "i-card", "Debit Card": "i-card", "Net Banking": "i-globe", "EMI": "i-calendar", "Cash on Delivery": "i-truck" };
  return `<svg class="icon"><use href="#${map[name] || "i-card"}"/></svg>`;
}
function statusPill(status) {
  const cls = status.toLowerCase();
  return `<span class="status-pill ${cls}">${status}</span>`;
}
function initials(id) {
  const digits = String(id).replace(/\D/g, "");
  return digits.slice(-2) || "CU";
}
function segmentOf(id) { return RFM_BY_ID.get(id)?.segment || null; }
function segmentColorOf(id) {
  const s = segmentOf(id);
  return s ? SEG_BY_KEY[s].color : "#8B8FA0";
}

/* ---------------- data aggregation ---------------- */
function aggregateCategories(orders, delivered) {
  const names = uniq(orders.map(o => o.category)).sort((a, b) => {
    return CATEGORY_ORDER.indexOf(a) - CATEGORY_ORDER.indexOf(b);
  });
  const totalRev = sum(delivered, o => o.revenue);
  return names.map(name => {
    const all = orders.filter(o => o.category === name);
    const del = delivered.filter(o => o.category === name);
    const rev = sum(del, o => o.revenue);
    const profit = sum(del, o => o.profit);
    return {
      name, color: categoryColor(name),
      orders: all.length, delivered: del.length,
      revenue: rev, profit, margin: rev ? (profit / rev) * 100 : 0,
      aov: del.length ? rev / del.length : 0,
      units: sum(del, o => o.quantity),
      avgDiscount: mean(del, o => o.discount),
      rating: mean(del, o => o.rating),
      share: totalRev ? (rev / totalRev) * 100 : 0,
      orderShare: orders.length ? (all.length / orders.length) * 100 : 0,
      returned: all.filter(o => o.status === "Returned").length,
      cancelled: all.filter(o => o.status === "Cancelled").length,
      returnRate: all.length ? (all.filter(o => o.status === "Returned").length / all.length) * 100 : 0,
      cancelRate: all.length ? (all.filter(o => o.status === "Cancelled").length / all.length) * 100 : 0,
      failedValue: sum(all.filter(o => o.status !== "Delivered"), o => o.revenue),
      returnValue: sum(all.filter(o => o.status === "Returned"), o => o.revenue),
      cancelledValue: sum(all.filter(o => o.status === "Cancelled"), o => o.revenue)
    };
  }).sort((a, b) => b.revenue - a.revenue);
}

function aggregatePayments(orders) {
  return PAYMENTS.map(name => {
    const arr = orders.filter(o => o.payment === name);
    const del = arr.filter(o => o.status === "Delivered");
    const rev = sum(arr, o => o.revenue);
    return {
      name, color: PAY_COLORS[name] || "#8B8FA0",
      orders: arr.length,
      share: orders.length ? (arr.length / orders.length) * 100 : 0,
      revenue: rev,
      aov: arr.length ? rev / arr.length : 0,
      returned: arr.filter(o => o.status === "Returned").length,
      cancelled: arr.filter(o => o.status === "Cancelled").length,
      returnRate: arr.length ? (arr.filter(o => o.status === "Returned").length / arr.length) * 100 : 0,
      cancelRate: arr.length ? (arr.filter(o => o.status === "Cancelled").length / arr.length) * 100 : 0,
      failedValue: sum(arr.filter(o => o.status !== "Delivered"), o => o.revenue),
      returnValue: sum(arr.filter(o => o.status === "Returned"), o => o.revenue),
      cancelledValue: sum(arr.filter(o => o.status === "Cancelled"), o => o.revenue),
      delivered: del.length
    };
  }).filter(p => p.orders > 0);
}

function aggregateChannels(orders) {
  return ["Mobile App", "Website"].map(name => {
    const arr = orders.filter(o => o.channel === name);
    const del = arr.filter(o => o.status === "Delivered");
    const rev = sum(del, o => o.revenue);
    return {
      name, orders: arr.length,
      share: orders.length ? (arr.length / orders.length) * 100 : 0,
      delivered: del.length,
      revenue: rev,
      aov: del.length ? rev / del.length : 0,
      returned: arr.filter(o => o.status === "Returned").length,
      cancelled: arr.filter(o => o.status === "Cancelled").length,
      returnRate: arr.length ? (arr.filter(o => o.status === "Returned").length / arr.length) * 100 : 0,
      cancelRate: arr.length ? (arr.filter(o => o.status === "Cancelled").length / arr.length) * 100 : 0,
      failedValue: sum(arr.filter(o => o.status !== "Delivered"), o => o.revenue),
      returnValue: sum(arr.filter(o => o.status === "Returned"), o => o.revenue),
      cancelledValue: sum(arr.filter(o => o.status === "Cancelled"), o => o.revenue),
      rating: mean(del, o => o.rating)
    };
  }).filter(c => c.orders > 0);
}

function aggregateStates(orders, delivered) {
  const map = by(delivered, o => o.state);
  const allMap = by(orders, o => o.state);
  const totalRev = sum(delivered, o => o.revenue);
  return [...allMap.keys()].map(name => {
    const del = map.get(name) || [];
    const all = allMap.get(name) || [];
    const rev = sum(del, o => o.revenue);
    return {
      name, zone: META.zones[name] || "—",
      revenue: rev, orders: all.length, delivered: del.length,
      aov: del.length ? rev / del.length : 0,
      margin: rev ? (sum(del, o => o.profit) / rev) * 100 : 0,
      share: totalRev ? (rev / totalRev) * 100 : 0,
      failed: all.filter(o => o.status !== "Delivered").length,
      failedValue: sum(all.filter(o => o.status !== "Delivered"), o => o.revenue),
      failureRate: all.length ? (all.filter(o => o.status !== "Delivered").length / all.length) * 100 : 0
    };
  }).sort((a, b) => b.revenue - a.revenue);
}

function monthlySeries(orders, delivered) {
  const { start, end } = dateRangeOf(orders);
  if (!start) return [];
  const keys = monthsBetween(start, end);
  const dmap = by(delivered, o => monthKey(o.date));
  const omap = by(orders, o => monthKey(o.date));
  return keys.map(key => {
    const d = dmap.get(key) || [];
    const all = omap.get(key) || [];
    const revenue = sum(d, o => o.revenue);
    return {
      key, label: monthLabel(key), long: monthLong(key),
      revenue,
      profit: sum(d, o => o.profit),
      orders: d.length,
      allOrders: all.length,
      aov: d.length ? revenue / d.length : 0,
      margin: revenue ? (sum(d, o => o.profit) / revenue) * 100 : 0,
      units: sum(d, o => o.quantity)
    };
  });
}

function quarterlySeries(monthly) {
  const map = new Map();
  for (const m of monthly) {
    const q = quarterOf(m.key);
    if (!map.has(q)) map.set(q, { key: q, label: quarterLabel(q), revenue: 0, profit: 0, orders: 0 });
    const t = map.get(q);
    t.revenue += m.revenue; t.profit += m.profit; t.orders += m.orders;
  }
  return [...map.values()];
}

function computeMetrics() {
  const orders = getFiltered();
  const delivered = orders.filter(o => o.status === "Delivered");
  const returned = orders.filter(o => o.status === "Returned");
  const cancelled = orders.filter(o => o.status === "Cancelled");
  const failed = orders.filter(o => o.status !== "Delivered");
  const revenue = sum(delivered, o => o.revenue);
  const profit = sum(delivered, o => o.profit);
  const units = sum(delivered, o => o.quantity);
  const aov = delivered.length ? revenue / delivered.length : 0;
  const margin = revenue ? (profit / revenue) * 100 : 0;
  const customers = uniq(delivered.map(o => o.customer));
  const customerCounts = [...by(delivered, o => o.customer).values()].map(v => v.length);
  const repeatCustomers = customerCounts.filter(v => v > 1).length;
  const repeatRevenue = sum(
    delivered.filter(o => (by(delivered, x => x.customer).get(o.customer) || []).length > 1),
    o => o.revenue
  );
  const gmv = sum(orders, o => o.revenue);
  const failedValue = sum(failed, o => o.revenue);
  const categories = aggregateCategories(orders, delivered);
  const payments = aggregatePayments(orders);
  const channels = aggregateChannels(orders);
  const states = aggregateStates(orders, delivered);
  const tiers = ["Tier-1", "Tier-2", "Tier-3"].map(name => {
    const arr = orders.filter(o => o.tier === name);
    const del = arr.filter(o => o.status === "Delivered");
    const rev = sum(del, o => o.revenue);
    return {
      name, color: TIER_COLORS[name], orders: arr.length, delivered: del.length,
      revenue: rev, aov: del.length ? rev / del.length : 0,
      share: revenue ? (rev / revenue) * 100 : 0,
      failureRate: arr.length ? (arr.filter(o => o.status !== "Delivered").length / arr.length) * 100 : 0,
      failedValue: sum(arr.filter(o => o.status !== "Delivered"), o => o.revenue)
    };
  }).filter(t => t.orders > 0);
  const zones = uniq(orders.map(o => o.zone)).map(name => {
    const del = delivered.filter(o => o.zone === name);
    const rev = sum(del, o => o.revenue);
    return {
      name, color: ZONE_COLORS[name] || "#8B8FA0", orders: orders.filter(o => o.zone === name).length,
      revenue: rev, share: revenue ? (rev / revenue) * 100 : 0,
      aov: del.length ? rev / del.length : 0
    };
  }).sort((a, b) => b.revenue - a.revenue);
  const monthly = monthlySeries(orders, delivered);
  const quarterly = quarterlySeries(monthly);
  const weekdayMap = by(delivered, o => new Date(o.date + "T00:00:00").getDay());
  const weekdays = [1, 2, 3, 4, 5, 6, 0].map(d => {
    const arr = weekdayMap.get(d) || [];
    return { day: WEEKDAYS[d], orders: arr.length, revenue: sum(arr, o => o.revenue), share: delivered.length ? (arr.length / delivered.length) * 100 : 0 };
  });
  const products = [...by(delivered, o => o.product).entries()].map(([name, arr]) => {
    const rev = sum(arr, o => o.revenue);
    return {
      name, category: arr[0].category, revenue: rev, orders: arr.length,
      units: sum(arr, o => o.quantity), aov: arr.length ? rev / arr.length : 0,
      margin: rev ? (sum(arr, o => o.profit) / rev) * 100 : 0,
      share: revenue ? (rev / revenue) * 100 : 0,
      returned: orders.filter(o => o.product === name && o.status === "Returned").length
    };
  }).sort((a, b) => b.revenue - a.revenue);
  const bands = [
    { label: "1–10%", min: 1, max: 10 },
    { label: "11–20%", min: 11, max: 20 },
    { label: "21–30%", min: 21, max: 30 },
    { label: "31–40%", min: 31, max: 40 },
    { label: "41–50%", min: 41, max: 50 }
  ].map(b => {
    const all = orders.filter(o => o.discount >= b.min && o.discount <= b.max);
    const del = delivered.filter(o => o.discount >= b.min && o.discount <= b.max);
    const rev = sum(del, o => o.revenue);
    return {
      ...b, orders: all.length, delivered: del.length, revenue: rev,
      qty: mean(del, o => o.quantity), margin: mean(del, o => o.margin),
      rating: mean(del, o => o.rating), aov: del.length ? rev / del.length : 0,
      returnRate: all.length ? (all.filter(o => o.status === "Returned").length / all.length) * 100 : 0,
      cancelRate: all.length ? (all.filter(o => o.status === "Cancelled").length / all.length) * 100 : 0,
      failedValue: sum(all.filter(o => o.status !== "Delivered"), o => o.revenue)
    };
  });
  const discounts = delivered.map(o => o.discount);
  const customerSpend = [...by(delivered, o => o.customer).values()].map(arr => sum(arr, o => o.revenue)).sort((a, b) => b - a);
  const decileSize = Math.max(1, Math.ceil(customerSpend.length / 10));
  const deciles = [];
  for (let i = 0; i < 10; i++) {
    const part = customerSpend.slice(i * decileSize, (i + 1) * decileSize);
    deciles.push({
      decile: i + 1, customers: part.length, revenue: sum(part),
      share: revenue ? (sum(part) / revenue) * 100 : 0
    });
  }
  const customerOrdersMap = by(delivered, o => o.customer);
  const repeatDistribution = [1, 2, 3].map(n => ({
    n,
    customers: n === 3 ? customerCounts.filter(v => v >= 3).length : customerCounts.filter(v => v === n).length,
    revenue: sum([...customerOrdersMap.values()].filter(arr => n === 3 ? arr.length >= 3 : arr.length === n), arr => sum(arr, o => o.revenue))
  }));
  const fest = monthly.filter(m => ["2022", "2023"].includes(m.key.slice(0, 4)));
  const festiveMonths = fest.filter(m => [10, 11].includes(Number(m.key.slice(5, 7))));
  const otherMonths = fest.filter(m => ![10, 11].includes(Number(m.key.slice(5, 7))));
  const novMonths = fest.filter(m => Number(m.key.slice(5, 7)) === 11);
  const octMonths = fest.filter(m => Number(m.key.slice(5, 7)) === 10);
  const peak = monthly.length ? monthly.reduce((a, b) => b.revenue > a.revenue ? b : a) : null;
  const low = monthly.length ? monthly.reduce((a, b) => b.revenue < a.revenue ? b : a) : null;
  const highValueSegment = SEGMENTS.find(s => s.key === "high_value");
  const repeatRevenueShare = revenue ? (repeatRevenue / revenue) * 100 : 0;
  const topCategory = categories[0] || null;
  const topProduct = products[0] || null;
  const topState = states[0] || null;
  const topPayment = payments.slice().sort((a, b) => b.orders - a.orders)[0] || null;
  const channelFailGap = (channels.find(c => c.name === "Mobile App")?.returnRate || 0) - (channels.find(c => c.name === "Website")?.returnRate || 0);
  const correlations = {
    discountQty: pearson(delivered.map(o => o.discount), delivered.map(o => o.quantity)),
    discountMargin: pearson(delivered.map(o => o.discount), delivered.map(o => o.margin)),
    discountRating: pearson(delivered.map(o => o.discount), delivered.map(o => o.rating)),
    discountRevenue: pearson(delivered.map(o => o.discount), delivered.map(o => o.revenue))
  };
  const pareto = (() => {
    let cum = 0;
    const total = revenue || 1;
    const items = products.map((p, i) => {
      cum += p.revenue;
      return { ...p, rank: i + 1, cumulative: cum, cumShare: (cum / total) * 100 };
    });
    const eighty = items.find(p => p.cumShare >= 80);
    return { items, eightyRank: eighty ? eighty.rank : items.length };
  })();
  const m = {
    orders, delivered, returned, cancelled, failed,
    counts: { all: orders.length, delivered: delivered.length, returned: returned.length, cancelled: cancelled.length, failed: failed.length },
    revenue, profit, units, aov, margin, gmv, failedValue,
    customers: customers.length, repeatCustomers,
    repeatRate: customers.length ? (repeatCustomers / customers.length) * 100 : 0,
    repeatRevenue, repeatRevenueShare,
    ordersPerCustomer: customers.length ? delivered.length / customers.length : 0,
    categories, payments, channels, states, tiers, zones,
    monthly, quarterly, weekdays, products, bands, pareto, deciles,
    repeatDistribution, avgDiscount: mean(delivered, o => o.discount),
    avgRating: mean(delivered, o => o.rating),
    peakMonth: peak, lowMonth: low,
    festive: {
      avg: mean(festiveMonths, x => x.revenue),
      other: mean(otherMonths, x => x.revenue),
      uplift: mean(otherMonths, x => x.revenue) ? (mean(festiveMonths, x => x.revenue) / mean(otherMonths, x => x.revenue) - 1) * 100 : 0,
      novAvg: mean(novMonths, x => x.revenue), octAvg: mean(octMonths, x => x.revenue)
    },
    topCategory, topProduct, topState, topPayment,
    channelFailGap, correlations,
    highValueSegment,
    failureRate: orders.length ? (failed.length / orders.length) * 100 : 0,
    failureValueShare: gmv ? (failedValue / gmv) * 100 : 0,
    deliveredValueShare: gmv ? (revenue / gmv) * 100 : 0,
    top10Share: revenue ? (sum(customerSpend.slice(0, Math.max(1, Math.ceil(customerSpend.length * 0.1)))) / revenue) * 100 : 0,
    medianSpend: median(customerSpend),
    avgSpend: customerSpend.length ? mean(customerSpend) : 0,
    discounts,
    monthCount: monthly.length
  };
  state.lastMetrics = m;
  return m;
}

function getRfmScope() {
  if (!hasActiveFilters()) return RFM;
  const ids = new Set(getFiltered().filter(o => o.status === "Delivered").map(o => o.customer));
  return RFM.filter(c => ids.has(c.id));
}

function segmentAggregates(rfmScope = getRfmScope()) {
  const totalRev = sum(rfmScope, c => c.m);
  return SEGMENTS.map(s => {
    const arr = rfmScope.filter(c => c.segment === s.key);
    return {
      ...s,
      customers: arr.length,
      shareCustomers: rfmScope.length ? (arr.length / rfmScope.length) * 100 : 0,
      revenue: sum(arr, c => c.m),
      shareRevenue: totalRev ? (sum(arr, c => c.m) / totalRev) * 100 : 0,
      avgRecency: mean(arr, c => c.r),
      avgFrequency: mean(arr, c => c.f),
      avgMonetary: mean(arr, c => c.m)
    };
  });
}

function correlationLabel(r) {
  const a = Math.abs(r);
  if (a < 0.05) return "effectively zero";
  if (a < 0.15) return "very weak";
  if (a < 0.3) return "weak";
  if (a < 0.5) return "moderate";
  return "strong";
}

function filterLabel(key, value) {
  if (key === "period") return PERIODS.find(p => p.v === value)?.label || value;
  return value;
}

/* ---------------- scope / CSV / clipboard / toast ---------------- */
function filteredOrdersCSV(orders) {
  const head = ["Order_ID", "Order_Date", "Customer_ID", "State", "City_Tier", "Category", "Product_Name", "MRP", "Discount_Pct", "Sale_Price", "Quantity", "Revenue", "COGS", "Profit", "Profit_Margin", "Payment_Mode", "Order_Status", "Channel", "Rating"];
  const lines = [head.join(",")];
  for (const o of orders) {
    const row = [o.id, o.date, o.customer, o.state, o.tier, o.category, o.product, o.mrp, o.discount, o.price, o.quantity, o.revenue, o.cogs, o.profit, o.margin, o.payment, o.status, o.channel, o.rating];
    lines.push(row.map(v => {
      const s = String(v);
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    }).join(","));
  }
  return lines.join("\n");
}

function downloadFile(filename, content, mime = "text/csv;charset=utf-8") {
  const blob = new Blob(["\uFEFF" + content], { type: mime });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1500);
}

function copyText(text) {
  if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(text);
  return new Promise((resolve, reject) => {
    const ta = document.createElement("textarea");
    ta.value = text; ta.style.position = "fixed"; ta.style.opacity = "0";
    document.body.appendChild(ta); ta.select();
    try { document.execCommand("copy"); resolve(); } catch (e) { reject(e); }
    ta.remove();
  });
}

let toastTimer = null;
function showToast(message, icon = "i-check") {
  const el = document.getElementById("toast");
  el.innerHTML = `<svg class="icon"><use href="#${icon}"/></svg><span>${message}</span>`;
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), 3200);
}

/* ---------------- tooltip ---------------- */
const tooltipEl = () => document.getElementById("tooltip");
function showTip(html, x, y) {
  const el = tooltipEl();
  el.innerHTML = html;
  el.classList.add("show");
  const w = el.offsetWidth, h = el.offsetHeight;
  let left = clamp(x, w / 2 + 8, window.innerWidth - w / 2 - 8);
  let top = y - 12;
  if (top - h < 8) { top = y + 24; el.style.transform = "translate(-50%, 0)"; }
  else { el.style.transform = "translate(-50%, -100%)"; }
  el.style.left = left + "px";
  el.style.top = top + "px";
}
function hideTip() {
  tooltipEl().classList.remove("show");
}
function tipRows(title, rows) {
  return `<div class="tt-title">${title}</div>` + rows.map(([k, v]) => `<div class="tt-row"><span>${k}</span><b>${v}</b></div>`).join("");
}
function bindTips(root = document) {
  root.querySelectorAll("[data-tip]").forEach(el => {
    el.addEventListener("mouseenter", e => {
      const title = el.dataset.tipTitle || "";
      const body = el.dataset.tip || "";
      showTip(`${title ? `<div class="tt-title">${title}</div>` : ""}<div>${body}</div>`, e.clientX, e.clientY);
    });
    el.addEventListener("mousemove", e => {
      const el2 = tooltipEl();
      el2.style.left = clamp(e.clientX, el2.offsetWidth / 2 + 8, window.innerWidth - el2.offsetWidth / 2 - 8) + "px";
      el2.style.top = (e.clientY - 12) + "px";
    });
    el.addEventListener("mouseleave", hideTip);
  });
}

/* ---------------- mini html blocks ---------------- */
function sparkSVG(values, color = "#A8DC00", w = 96, h = 30) {
  if (!values || values.length < 2) return "";
  const max = Math.max(...values), min = Math.min(...values);
  const span = max - min || 1;
  const pts = values.map((v, i) => [i / (values.length - 1) * (w - 2) + 1, h - 2 - ((v - min) / span) * (h - 6)]);
  const d = pts.map((p, i) => `${i ? "L" : "M"}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(" ");
  const area = `${d} L${pts[pts.length - 1][0].toFixed(1)},${h} L${pts[0][0].toFixed(1)},${h} Z`;
  const id = "sp" + (++chartSeq);
  return `<svg class="kpi-spark" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true">
    <defs><linearGradient id="${id}" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="${color}" stop-opacity=".3"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></linearGradient></defs>
    <path d="${area}" fill="url(#${id})"/>
    <path d="${d}" fill="none" stroke="${color}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>
    <circle cx="${pts[pts.length - 1][0].toFixed(1)}" cy="${pts[pts.length - 1][1].toFixed(1)}" r="1.8" fill="${color}"/>
  </svg>`;
}
