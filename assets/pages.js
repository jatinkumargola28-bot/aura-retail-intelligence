/* ============================================================
   AURA · page compositions
   ============================================================ */

const view = () => document.getElementById("view");

function pageHead({ idx, section, title, sub, actions = "", meta = "" }) {
  return `<div class="page-head">
    <div>
      <div class="eyebrow"><span class="idx">${idx}</span><span>${section}</span><span class="sep">/</span><span class="live">LIVE MODEL</span></div>
      <h1>${title}</h1>
      <p class="sub">${sub}</p>
      ${meta ? `<div class="meta-line">${meta}</div>` : ""}
    </div>
    ${actions ? `<div class="page-actions">${actions}</div>` : ""}
  </div>`;
}

function scopeMeta(m) {
  const range = dateRangeOf(m.orders);
  const activeBits = Object.entries(state.filters)
    .filter(([k, v]) => (k === "period" ? v !== "all" : !!v))
    .map(([k, v]) => filterLabel(k, v));
  return [
    `${fmtInt(m.counts.all)} orders`,
    range.start ? `${fmtDate(range.start)} – ${fmtDate(range.end)}` : "No orders",
    activeBits.length ? `Filtered: ${activeBits.join(" · ")}` : "Full dataset",
    META.mode === "imported" ? "Imported file" : "Simulated data"
  ].join(`<i></i>`);
}

function ring(pct, color = "#A8DC00") {
  const C = 2 * Math.PI * 18;
  const off = C * (1 - clamp(pct, 0, 100) / 100);
  return `<svg class="kpi-meter" viewBox="0 0 48 48" aria-hidden="true">
    <circle cx="24" cy="24" r="18" fill="none" stroke="rgba(18,24,38,.10)" stroke-width="4"/>
    <circle cx="24" cy="24" r="18" fill="none" stroke="${color}" stroke-width="4" stroke-linecap="round" stroke-dasharray="${C.toFixed(1)}" stroke-dashoffset="${off.toFixed(1)}" transform="rotate(-90 24 24)"/>
  </svg>`;
}

function sourceBadge(label = "DELIVERED BASE") {
  return `<span class="kpi-badge"><svg class="icon"><use href="#i-info"/></svg>${label}</span>`;
}

function catTip(c) {
  return `Revenue ${fmtMoney(c.revenue)}<br>Orders ${fmtInt(c.orders)} · AOV ${fmtMoney(c.aov)}<br>Margin ${fmtPct(c.margin)} · Avg discount ${fmtPct(c.avgDiscount)}`;
}

function attachCardGlow(root = document) {
  root.querySelectorAll(".card").forEach(card => {
    card.addEventListener("mousemove", e => {
      const r = card.getBoundingClientRect();
      card.style.setProperty("--mx", `${e.clientX - r.left}px`);
      card.style.setProperty("--my", `${e.clientY - r.top}px`);
    });
  });
}

/* ============================================================
   01 · COMMAND CENTER
   ============================================================ */
function renderOverview() {
  const m = computeMetrics();
  const segs = segmentAggregates(getRfmScope());
  const cat = m.topCategory;
  const hv = SEG_BY_KEY.high_value;
  const returnedValue = sum(m.returned, o => o.revenue);
  const cancelledValue = sum(m.cancelled, o => o.revenue);
  const tier3 = m.tiers.find(t => t.name === "Tier-3");

  const kpis = [
    {
      hero: true,
      label: "Delivered revenue",
      icon: "i-chart",
      val: moneyHTML(m.revenue),
      sub: `<b>${fmtPct(m.margin)}</b> net margin <span class="dot-sep"></span> ${inrCompact(m.profit)} profit`,
      spark: sparkSVG(m.monthly.map(x => x.revenue), "#A8DC00"),
      badge: "DELIVERED ORDERS ONLY"
    },
    {
      label: "Net profit",
      icon: "i-dollar",
      val: moneyHTML(m.profit),
      sub: `Profit after COGS <span class="dot-sep"></span> ${m.units ? fmtNum(m.units / m.delivered.length, 2) : "0"} units / order`,
      spark: sparkSVG(m.monthly.map(x => x.profit), "#6D5AE6"),
      badge: "GROSS MARGIN MODEL"
    },
    {
      label: "Delivered orders",
      icon: "i-package",
      val: `${fmtInt(m.counts.delivered)}<span class="unit">orders</span>`,
      sub: `${fmtPct(pctOf(m.counts.delivered, m.counts.all))} of ${fmtInt(m.counts.all)} total orders`,
      spark: sparkSVG(m.monthly.map(x => x.orders), "#00BFA8"),
      badge: "67.0% SUCCESS RATE"
    },
    {
      label: "Avg order value",
      icon: "i-card",
      val: `<span class="cur">₹</span>${fmtInt(m.aov)}`,
      sub: `Highest in Tier-3 at ${tier3 ? fmtMoney(tier3.aov) : "—"}`,
      spark: sparkSVG(m.monthly.map(x => x.aov), "#E8A100"),
      badge: "PER DELIVERED ORDER"
    },
    {
      danger: true,
      label: "Value at risk",
      icon: "i-alert",
      val: moneyHTML(m.failedValue),
      sub: `${fmtPct(m.failureValueShare)} of gross value <span class="dot-sep"></span> ${fmtInt(m.counts.failed)} failed orders`,
      meter: ring(m.failureValueShare, "#E23E5C"),
      badge: "RETURNS + CANCELLATIONS"
    },
    {
      label: "Repeat rate",
      icon: "i-users",
      val: `${fmtPct(m.repeatRate)}`,
      sub: `${fmtInt(m.repeatCustomers)} repeat buyers <span class="dot-sep"></span> ${fmtPct(m.repeatRevenueShare)} of revenue`,
      meter: ring(m.repeatRate, "#A8DC00"),
      badge: "OF DELIVERED CUSTOMERS"
    }
  ];

  const kpiHTML = kpis.map((k, i) => `
    <article class="kpi reveal ${k.hero ? "kpi-hero" : ""}" style="--i:${i}%3B;
      ${k.danger ? "border-color:rgba(255,122,144,.2);background:radial-gradient(120% 150% at 0% 0%, rgba(255,122,144,.07), transparent 52%), linear-gradient(160deg, rgba(18,24,38,.04), rgba(18,24,38,.02));" : ""}">
      <div class="kpi-top">
        <span class="kpi-label">${k.label}</span>
        <span class="kpi-ico"><svg class="icon"><use href="#${k.icon}"/></svg></span>
      </div>
      <div class="kpi-val">${k.val}</div>
      <div class="kpi-sub">${k.sub}</div>
      ${k.spark || ""}
      ${k.meter || ""}
      <div class="kpi-badge"><svg class="icon"><use href="#i-info"/></svg>${k.badge}</div>
    </article>`).join("");

  const signals = [
    {
      tone: "red", icon: "i-alert", kicker: "Leakage signal",
      title: `<b>${inrCompact(m.failedValue)}</b> is trapped in returns &amp; cancellations`,
      meta: `${fmtPct(m.failureRate)} of orders · ${fmtPct(m.failureValueShare)} of gross value`,
      goto: "leakage"
    },
    {
      tone: "iris", icon: "i-users", kicker: "Retention signal",
      title: `High-value one-time buyers are <b>${fmtInt(hv.customers)}</b> people and <b>${fmtPct(hv.share_revenue)}</b> of revenue`,
      meta: `Average inactivity ${Math.round(hv.avg_recency)} days · top win-back pool`,
      goto: "customers"
    },
    {
      tone: "lime", icon: "i-cpu", kicker: "Concentration signal",
      title: cat ? `<b>${cat.name}</b> drives <b>${fmtPct(cat.share)}</b> of revenue from just ${fmtPct(cat.orderShare)} of orders` : "No category data",
      meta: cat ? `${inrCompact(cat.revenue)} delivered revenue · protect availability` : "",
      goto: "sales"
    },
    {
      tone: "amber", icon: "i-percent", kicker: "Pricing signal",
      title: `Discounts average <b>${fmtPct(m.avgDiscount)}</b> — with an <b>${correlationLabel(m.correlations.discountQty)}</b> effect on quantity`,
      meta: `r = ${m.correlations.discountQty.toFixed(3)} with units · r = ${m.correlations.discountMargin.toFixed(3)} with margin`,
      goto: "sales"
    }
  ];

  const actions = `
    <button class="btn btn-primary" data-action="open-palette"><svg class="icon"><use href="#i-spark"/></svg><span>Ask AURA</span></button>
    <button class="btn" data-goto="actions"><svg class="icon"><use href="#i-target"/></svg><span>Board brief</span></button>`;

  view().innerHTML = `<section class="page">
    ${pageHead({
      idx: "01", section: "Overview / Enterprise pulse", title: "Command Center",
      sub: `A living read of <b>${fmtInt(m.counts.all)} orders</b> across India. Filter the business, see what moves, and follow the signal to the decision.`,
      actions, meta: scopeMeta(m)
    })}
    <div class="kpi-grid">${kpiHTML}</div>
    <div class="grid">
      <article class="card col-8 reveal" style="--i:1">
        <div class="card-head">
          <div><h3>Revenue trajectory</h3><p>Delivered value against delivered order volume <b>· ${state.chartGrain === "month" ? "monthly" : "quarterly"}</b></p></div>
          <div class="card-tools">
            <div class="seg">
              <button class="${state.chartMetric === "revenue" ? "on" : ""}" data-action="traj-metric" data-value="revenue">Revenue</button>
              <button class="${state.chartMetric === "profit" ? "on" : ""}" data-action="traj-metric" data-value="profit">Profit</button>
            </div>
            <div class="seg">
              <button class="${state.chartGrain === "month" ? "on" : ""}" data-action="traj-grain" data-value="month">M</button>
              <button class="${state.chartGrain === "quarter" ? "on" : ""}" data-action="traj-grain" data-value="quarter">Q</button>
            </div>
          </div>
        </div>
        <div class="chart" id="chartTrajectory"></div>
        <div class="card-foot">
          <span><span class="dot-sep"></span>${m.peakMonth ? `PEAK ${m.peakMonth.long.toUpperCase()} · ${inrCompact(m.peakMonth.revenue)}` : ""}</span>
          <span class="right">SHADED BANDS = OCT–DEC · HOVER FOR DETAIL</span>
        </div>
      </article>

      <article class="card col-4 reveal" style="--i:2">
        <div class="card-head">
          <div><h3>Order outcomes</h3><p>Gross order value by delivery status</p></div>
          <span class="chip coral">LEAK</span>
        </div>
        <div id="outcomeDonut"></div>
        <div class="leak-callout" data-goto="leakage">
          <div class="leak-icon"><svg class="icon"><use href="#i-alert"/></svg></div>
          <div><b>${inrCompact(returnedValue + cancelledValue)}</b> in failed orders <span>→</span></div>
          <small>${fmtPct(pctOf(returnedValue + cancelledValue, m.gmv))} of gross value could be recovered</small>
        </div>
      </article>

      <article class="card col-3 reveal" style="--i:3">
        <div class="card-head"><div><h3>Category mix</h3><p>Share of delivered revenue</p></div><span class="chip">6 CATS</span></div>
        <div class="cat-list" id="catList"></div>
        <div class="card-foot"><span>CLICK TO FILTER</span><span class="right">${cat ? fmtPct(cat.share) + " TOP" : ""}</span></div>
      </article>

      <article class="card col-5 reveal" style="--i:4">
        <div class="card-head">
          <div><h3>Demand map</h3><p>Revenue intensity across 15 states · click to isolate</p></div>
          <span class="chip lime">INDIA</span>
        </div>
        <div id="tileMap"></div>
      </article>

      <article class="card col-4 reveal" style="--i:5">
        <div class="card-head">
          <div><h3>Signal stack</h3><p>What the numbers are saying right now</p></div>
          <button class="text-btn" data-action="open-palette">ASK <svg class="icon"><use href="#i-arrow"/></svg></button>
        </div>
        <div class="signal-list">${signals.map(s => `
          <button class="signal" data-goto="${s.goto}">
            <span class="signal-ico ${s.tone}"><svg class="icon"><use href="#${s.icon}"/></svg></span>
            <span class="signal-body"><span class="signal-kicker">${s.kicker}</span><span class="signal-title">${s.title}</span><span class="signal-meta">${s.meta}</span></span>
          </button>`).join("")}
        </div>
        <div class="card-foot"><span>AUTO-GENERATED FROM CURRENT SCOPE</span><span class="right">LIVE</span></div>
      </article>

      <article class="card col-7 reveal" style="--i:6">
        <div class="card-head">
          <div><h3>Customer segments</h3><p>RFM + K-Means · ${fmtInt(segs.reduce((a, s) => a + s.customers, 0))} delivered customers</p></div>
          <button class="text-btn" data-goto="customers">EXPLORE <svg class="icon"><use href="#i-arrow"/></svg></button>
        </div>
        <div class="seg-strip">${segs.map(s => `
          <button class="seg-mini" data-segment="${s.key}">
            <div class="seg-mini-head"><span class="seg-dot" style="background:${s.color}"></span>${s.short}</div>
            <div class="seg-n">${fmtInt(s.customers)}</div>
            <div class="seg-sub">${fmtPct(s.shareRevenue)} revenue · ${Math.round(s.avgRecency)}d idle</div>
          </button>`).join("")}
        </div>
        <div class="card-foot"><span>SILHOUETTE 0.426 · k = 4</span><span class="right">${fmtPct(segs.find(s => s.key === "high_value")?.shareRevenue || 0)} OF REVENUE IS DORMANT HIGH-VALUE</span></div>
      </article>

      <article class="card col-5 reveal" style="--i:7">
        <div class="card-head">
          <div><h3>Order pulse</h3><p>Most recent orders in scope</p></div>
          <span class="chip good"><span class="pulse-dot"></span> LIVE</span>
        </div>
        <div class="feed" id="orderFeed"></div>
        <div class="card-foot"><button class="text-btn" data-goto="sales">OPEN ORDER BOOK <svg class="icon"><use href="#i-arrow"/></svg></button><span class="right">${fmtInt(m.counts.all)} ROWS</span></div>
      </article>
    </div>
  </section>`;

  renderTrajectory(document.getElementById("chartTrajectory"), m);
  renderDonut(document.getElementById("outcomeDonut"), [
    { key: "del", label: "Delivered", value: m.revenue, orders: m.counts.delivered, color: STATUS_COLORS.Delivered },
    { key: "ret", label: "Returned", value: returnedValue, orders: m.counts.returned, color: STATUS_COLORS.Returned },
    { key: "can", label: "Cancelled", value: cancelledValue, orders: m.counts.cancelled, color: STATUS_COLORS.Cancelled }
  ], inrCompact(m.gmv), "gross order value");

  document.getElementById("catList").innerHTML = m.categories.map(c => `
    <div class="cat-row" data-cat="${esc(c.name)}" data-tip-title="${esc(c.name)}" data-tip="${catTip(c)}">
      <span class="cat-ico" style="color:${c.color}">${categoryIcon(c.name)}</span>
      <div class="cat-main">
        <div class="cat-top"><span class="cat-name">${c.name}</span><span class="cat-val">${inrCompact(c.revenue)}</span></div>
        <div class="cat-bar"><i style="width:${c.share}%;background:${c.color}"></i></div>
      </div>
      <span class="cat-share">${fmtPct(c.share, 1)}</span>
    </div>`).join("");

  renderTileMap(document.getElementById("tileMap"), m);
  renderOrderFeed(document.getElementById("orderFeed"), m);
  bindTips(view());
  attachCardGlow(view());
}

function renderTileMap(container, m) {
  const positions = {
    "Punjab": [1, 2], "Haryana": [1, 3], "Delhi": [1, 4],
    "Rajasthan": [2, 2], "Uttar Pradesh": [2, 4], "Bihar": [2, 5], "West Bengal": [2, 6],
    "Gujarat": [3, 1], "Madhya Pradesh": [3, 3], "Odisha": [3, 5],
    "Maharashtra": [4, 1], "Telangana": [4, 4],
    "Karnataka": [5, 2], "Tamil Nadu": [5, 3], "Kerala": [5, 4]
  };
  const codes = { "Punjab": "PB", "Haryana": "HR", "Delhi": "DL", "Rajasthan": "RJ", "Uttar Pradesh": "UP", "Bihar": "BR", "West Bengal": "WB", "Gujarat": "GJ", "Madhya Pradesh": "MP", "Odisha": "OD", "Maharashtra": "MH", "Telangana": "TS", "Karnataka": "KA", "Tamil Nadu": "TN", "Kerala": "KL" };
  const states = m.states;
  if (!states.length) { container.innerHTML = emptyChart("No state demand in this scope."); return; }
  const vals = states.map(s => s.revenue);
  const max = Math.max(...vals), min = Math.min(...vals);
  const total = sum(states, s => s.revenue);
  const top = states[0];
  const cells = new Array(30).fill("");
  let topShare = 0;
  for (const s of states) {
    const pos = positions[s.name];
    if (!pos) continue;
    const t = max === min ? 1 : (s.revenue - min) / (max - min);
    const idx = (pos[0] - 1) * 6 + (pos[1] - 1);
    const dark = true;
    cells[idx] = `<button class="tile" data-state-filter="${esc(s.name)}" style="background:${heatColor(0.08 + t * 0.78)};border-color:${dark ? "rgba(80,120,0,.22)" : "rgba(18,24,38,.08)"}" data-tip-title="${esc(s.name)}" data-tip="Delivered revenue ${fmtMoney(s.revenue)}<br>Share ${fmtPct(s.share)} · orders ${fmtInt(s.orders)}<br>AOV ${fmtMoney(s.aov)} · failure ${fmtPct(s.failureRate)}">
      ${s.name === top.name ? '<span class="tile-pulse"></span>' : ""}
      <span class="tile-code" style="color:rgba(18,30,0,.82)">${codes[s.name] || s.name.slice(0, 2).toUpperCase()}</span>
      <span class="tile-val" style="color:rgba(18,30,0,.62)">${fmtPct(s.share, 1)}</span>
    </button>`;
  }
  const top5 = m.states.slice(0, 5).reduce((a, s) => a + s.revenue, 0);
  container.innerHTML = `<div class="tilemap">${cells.map(c => c || `<span class="tile tile-empty"></span>`).join("")}</div>
    <div class="map-foot">
      <div class="map-scale"><span>LOW</span>${[0.2, 0.4, 0.6, 0.8].map(t => `<i style="background:${heatColor(t)}"></i>`).join("")}<span>HIGH</span></div>
      <span>TOP 5 = ${fmtPct(pctOf(top5, total))}</span>
    </div>`;
  bindTips(container);
}

function renderOrderFeed(container, m) {
  const latest = m.orders.slice().sort((a, b) => b.date.localeCompare(a.date)).slice(0, 5);
  if (!latest.length) { container.innerHTML = emptyChart("No orders in this scope."); return; }
  container.innerHTML = latest.map(o => `
    <div class="feed-row clickable" data-customer="${o.customer}">
      <div class="feed-id">
        <span class="feed-dot" style="background:${STATUS_COLORS[o.status]}"></span>
        <div class="feed-main"><b>${o.id}</b><small>${esc(o.category)} · ${esc(o.state)} · ${o.payment}</small></div>
      </div>
      <div class="feed-right"><b>${fmtMoney(o.revenue)}</b><small>${fmtDate(o.date)} · <span style="color:${STATUS_COLORS[o.status]}">${o.status}</span></small></div>
    </div>`).join("");
}

/* ============================================================
   02 · SALES STUDIO
   ============================================================ */
function renderSales() {
  const m = computeMetrics();
  const unitsPerOrder = m.delivered.length ? m.units / m.delivered.length : 0;
  const actions = `
    <button class="btn" data-action="export-orders"><svg class="icon"><use href="#i-download"/></svg><span>Export view</span></button>
    <button class="btn btn-primary" data-action="open-palette"><svg class="icon"><use href="#i-spark"/></svg><span>Ask about sales</span></button>`;
  const q4s = m.quarterly.filter(q => q.key.endsWith("-Q4"));
  const q4a = q4s[0], q4b = q4s[1];

  view().innerHTML = `<section class="page">
    ${pageHead({
      idx: "02", section: "Sales / Products & pricing", title: "Sales Studio",
      sub: "Read the revenue engine end to end: seasonality, concentration, product depth, discount behaviour — and a live test bench for pricing decisions.",
      actions, meta: scopeMeta(m)
    })}
    <div class="kpi-grid">
      ${kpi({
        hero: true, label: "Delivered revenue", icon: "i-chart", val: moneyHTML(m.revenue),
        sub: `Across ${fmtInt(m.counts.delivered)} delivered orders`, spark: sparkSVG(m.monthly.map(x => x.revenue), "#A8DC00"), badge: "REVENUE BASE"
      })}
      ${kpi({ label: "Net profit", icon: "i-dollar", val: moneyHTML(m.profit), sub: `${fmtPct(m.margin)} margin after COGS`, spark: sparkSVG(m.monthly.map(x => x.profit), "#6D5AE6"), badge: "PROFIT" })}
      ${kpi({ label: "Gross margin", icon: "i-percent", val: `${fmtPct(m.margin)}`, sub: "Almost identical across categories", meter: ring(m.margin, "#6D5AE6"), badge: "39% – 41% BAND" })}
      ${kpi({ label: "Units delivered", icon: "i-package", val: fmtInt(m.units), sub: `${fmtNum(unitsPerOrder, 2)} units per delivered order`, spark: sparkSVG(m.monthly.map(x => x.units), "#00BFA8"), badge: "PRODUCT VOLUME" })}
      ${kpi({ label: "Avg order value", icon: "i-card", val: `<span class="cur">₹</span>${fmtInt(m.aov)}`, sub: `Range ${inrCompact(Math.min(...m.categories.map(c => c.aov)))} – ${inrCompact(Math.max(...m.categories.map(c => c.aov)))} by category`, spark: sparkSVG(m.monthly.map(x => x.aov), "#E8A100"), badge: "PER DELIVERED ORDER" })}
      ${kpi({ label: "Avg discount", icon: "i-percent", val: fmtPct(m.avgDiscount), sub: `Margins stay at ${fmtPct(m.bands[0]?.margin || 0)} in the deepest band`, meter: ring(m.avgDiscount, "#E8A100"), badge: "WEIGHTED BY ORDER" })}
    </div>

    <div class="grid">
      <article class="card col-7">
        <div class="card-head">
          <div><h3>Seasonality matrix</h3><p>Delivered performance by year and month</p></div>
          <div class="seg">
            <button class="${state.heatMetric === "revenue" ? "on" : ""}" data-action="heat-metric" data-value="revenue">Revenue</button>
            <button class="${state.heatMetric === "orders" ? "on" : ""}" data-action="heat-metric" data-value="orders">Orders</button>
          </div>
        </div>
        <div id="heatmap"></div>
        <div class="card-foot"><span>${m.peakMonth ? `${m.peakMonth.long.toUpperCase()} IS THE VALUE PEAK` : "NO MONTHLY DATA"}</span><span class="right">CLICK A CELL TO INSPECT THE MONTH</span></div>
      </article>

      <article class="card col-5">
        <div class="card-head"><div><h3>Quarterly rhythm</h3><p>${META.mode === "imported" ? "Delivered revenue by quarter" : "Q4 carries the year, both years"}</p></div><span class="chip lime">Q4</span></div>
        <div class="chart" id="quarterChart"></div>
        <div class="card-foot"><span>${q4a ? `${q4a.label.toUpperCase()} ${inrCompact(q4a.revenue)}` : "NO Q4 IN SCOPE"}</span><span class="right">${q4b ? `${q4b.label.toUpperCase()} ${inrCompact(q4b.revenue)}` : "—"}</span></div>
      </article>

      <article class="card col-4">
        <div class="card-head"><div><h3>Weekday rhythm</h3><p>${META.mode === "imported" ? "Delivered orders by weekday" : "Demand is almost flat across the week"}</p></div><span class="chip">${m.weekdays.reduce((a, b) => b.orders > a.orders ? b : a, m.weekdays[0]).day} PEAK</span></div>
        <div id="weekdayChart"></div>
        <div class="card-foot"><span>FRI ${fmtInt(m.weekdays.find(d => d.day === "Fri")?.orders || 0)}</span><span class="right">THU ${fmtInt(m.weekdays.find(d => d.day === "Thu")?.orders || 0)}</span></div>
      </article>

      <article class="card col-8">
        <div class="card-head"><div><h3>Category scorecard</h3><p>Revenue, margin and discount depth in one read</p></div><span class="chip">DELIVERED</span></div>
        <div class="table-wrap">
          <table class="table">
            <thead><tr><th>Category</th><th class="num">Revenue</th><th class="num">Share</th><th class="num">Orders</th><th class="num">AOV</th><th class="num">Margin</th><th class="num">Avg disc.</th><th></th></tr></thead>
            <tbody>${m.categories.map(c => `
              <tr class="clickable" data-cat="${esc(c.name)}">
                <td class="strong"><span style="display:inline-flex;align-items:center;gap:6px;color:${c.color}">${categoryIcon(c.name)}<span style="color:var(--text)">${c.name}</span></span></td>
                <td class="num strong">${inrCompact(c.revenue)}</td>
                <td class="num">${fmtPct(c.share)}</td>
                <td class="num">${fmtInt(c.orders)}</td>
                <td class="num">${fmtMoney(c.aov)}</td>
                <td class="num">${fmtPct(c.margin)}</td>
                <td class="num">${fmtPct(c.avgDiscount)}</td>
                <td class="num"><div class="mini-bar" style="width:52px"><i style="width:${c.share}%;background:${c.color}"></i></div></td>
              </tr>`).join("")}</tbody>
          </table>
        </div>
        <div class="card-foot"><span>EVEN MARGINS · UNEVEN REVENUE</span><span class="right">${m.topCategory ? m.topCategory.name.toUpperCase() + " = " + fmtPct(m.topCategory.share) : ""}</span></div>
      </article>

      <article class="card col-7">
        <div class="card-head"><div><h3>Revenue concentration</h3><p>Product Pareto · ${m.products.length} products, ranked</p></div><span class="chip iris">PARETO</span></div>
        <div class="chart" id="paretoChart"></div>
        <div class="card-foot"><span><b class="accent">${m.pareto.eightyRank} PRODUCTS = 80%</b> OF REVENUE</span><span class="right">${m.products.length} TOTAL PRODUCTS</span></div>
      </article>

      <article class="card col-5">
        <div class="card-head"><div><h3>Top products</h3><p>By delivered revenue</p></div><span class="chip">TOP 10</span></div>
        <div class="table-wrap table-scroll">
          <table class="table">
            <thead><tr><th>#</th><th>Product</th><th class="num">Revenue</th><th class="num">Share</th></tr></thead>
            <tbody>${m.products.slice(0, 10).map((p, i) => `
              <tr class="clickable" data-product="${esc(p.name)}">
                <td class="strong" style="color:var(--dim)">${String(i + 1).padStart(2, "0")}</td>
                <td><span class="id-cell">${esc(p.name)}</span><br><small style="color:var(--dim);font-size:8px">${p.category}</small></td>
                <td class="num strong">${inrCompact(p.revenue)}</td>
                <td class="num">${fmtPct(p.share)}</td>
              </tr>`).join("")}</tbody>
          </table>
        </div>
        <div class="card-foot"><span>TOP 10 = ${fmtPct(sum(m.products.slice(0, 10), p => p.share))} OF REVENUE</span><span class="right">CLICK TO INSPECT</span></div>
      </article>

      <article class="card col-12">
        <div class="card-head">
          <div><h3>Discount lab</h3><p>Observed discount behaviour, plus a live offer calculator. The data says depth is not buying volume.</p></div>
          <span class="chip amber">PRICING SANDBOX</span>
        </div>
        <div id="discountLab"></div>
        <div class="card-foot"><span>BASE: DELIVERED ORDERS · RETURN RATES: ALL ORDERS</span><span class="right">CORRELATION WITH DISCOUNT → QTY ${m.correlations.discountQty.toFixed(3)} · MARGIN ${m.correlations.discountMargin.toFixed(3)} · RATING ${m.correlations.discountRating.toFixed(3)}</span></div>
      </article>

      <article class="card col-12">
        <div class="card-head"><div><h3>Order book</h3><p>Every order in the current scope, searchable and sortable</p></div><span class="chip">${fmtInt(m.counts.all)} ORDERS</span></div>
        <div class="toolbar" style="margin-bottom:8px">
          <label class="search-mini"><svg class="icon"><use href="#i-search"/></svg><input id="orderSearch" placeholder="Order, customer, product, state…" value="${esc(state.orderTable.q)}"></label>
          <select id="orderStatus">
            <option value="all" ${state.orderTable.status === "all" ? "selected" : ""}>All statuses</option>
            <option value="Delivered" ${state.orderTable.status === "Delivered" ? "selected" : ""}>Delivered</option>
            <option value="Returned" ${state.orderTable.status === "Returned" ? "selected" : ""}>Returned</option>
            <option value="Cancelled" ${state.orderTable.status === "Cancelled" ? "selected" : ""}>Cancelled</option>
          </select>
          <select id="orderSort">
            <option value="date-desc" ${state.orderTable.sort === "date-desc" ? "selected" : ""}>Newest first</option>
            <option value="date-asc" ${state.orderTable.sort === "date-asc" ? "selected" : ""}>Oldest first</option>
            <option value="amount-desc" ${state.orderTable.sort === "amount-desc" ? "selected" : ""}>Highest value</option>
            <option value="amount-asc" ${state.orderTable.sort === "amount-asc" ? "selected" : ""}>Lowest value</option>
          </select>
          <span style="flex:1"></span>
          <button class="btn btn-tiny" data-action="export-orders"><svg class="icon"><use href="#i-download"/></svg>CSV</button>
        </div>
        <div class="table-wrap table-scroll" id="orderBookWrap"></div>
        <div class="pager" id="orderPager"></div>
      </article>
    </div>
  </section>`;

  renderHeatmap(document.getElementById("heatmap"), m);
  renderQuarterBars(document.getElementById("quarterChart"), m);
  renderWeekdays(document.getElementById("weekdayChart"), m);
  renderPareto(document.getElementById("paretoChart"), m);
  renderDiscountLab(m);
  renderOrderBook(m);
  bindOrderBook(m);
  bindTips(view());
  attachCardGlow(view());
}

function kpi({ hero, danger, label, icon, val, sub, spark, meter, badge }) {
  return `<article class="kpi ${hero ? "kpi-hero" : ""}" ${danger ? 'style="border-color:rgba(255,122,144,.2)"' : ""}>
    <div class="kpi-top"><span class="kpi-label">${label}</span><span class="kpi-ico"><svg class="icon"><use href="#${icon}"/></svg></span></div>
    <div class="kpi-val">${val}</div>
    <div class="kpi-sub">${sub}</div>
    ${spark || ""}${meter || ""}
    <div class="kpi-badge"><svg class="icon"><use href="#i-info"/></svg>${badge}</div>
  </article>`;
}

function renderDiscountLab(m) {
  const host = document.getElementById("discountLab");
  if (!host) return;
  const band = m.bands[state.discountBand] || m.bands[0];
  const bandsHTML = m.bands.map((b, i) => `<button class="band-tab ${i === state.discountBand ? "on" : ""}" data-band="${i}">${b.label}</button>`).join("");
  host.innerHTML = `<div class="lab">
    <div class="lab-col">
      <div class="lab-title">Observed band · select one</div>
      <div class="band-tabs">${bandsHTML}</div>
      <div class="band-stats">
        <div class="band-stat"><span>Avg quantity</span><b>${fmtNum(band.qty, 2)} units</b></div>
        <div class="band-stat"><span>Avg margin</span><b>${fmtPct(band.margin)}</b></div>
        <div class="band-stat"><span>Avg rating</span><b>${META.has_rating === false ? "—" : `${fmtNum(band.rating, 2)} / 5`}</b></div>
        <div class="band-stat"><span>Return rate</span><b>${fmtPct(band.returnRate)}</b></div>
      </div>
      <div class="mini-note">${band.orders} orders in band · ${inrCompact(band.revenue)} delivered revenue. Deeper discounts do not lift units (${fmtNum(band.qty, 2)} vs ${fmtNum(m.bands[0].qty, 2)} at 1–10%).</div>
    </div>
    <div class="lab-col">
      <div class="lab-title">Quantity vs margin across depth</div>
      <div class="chart" id="bandChart"></div>
      <div class="legend" style="margin-top:6px"><span><i style="background:rgba(168,220,0,.5)"></i>Avg quantity</span><span><i class="round" style="background:#6D5AE6"></i>Margin</span></div>
    </div>
    <div class="lab-col">
      <div class="lab-title">Test an offer before you run it</div>
      <div class="slider-row"><div class="lbl"><span>Extra discount</span><b id="extraLabel">${state.discountExtra}%</b></div><input type="range" id="discExtra" min="0" max="15" step="1" value="${state.discountExtra}"></div>
      <div class="slider-row"><div class="lbl"><span>Expected volume lift</span><b id="liftLabel">${state.discountLift}%</b></div><input type="range" id="discLift" min="0" max="40" step="1" value="${state.discountLift}"></div>
      <div id="calcOut">${discountCalcHTML(m)}</div>
    </div>
  </div>`;
  renderBandChart(document.getElementById("bandChart"), m);
  bindDiscountLab(m);
}

function discountCalcHTML(m) {
  const d = state.discountExtra / 100;
  const lift = state.discountLift / 100;
  const baseRev = m.revenue;
  const baseProfit = m.profit;
  const cogs = baseRev - baseProfit;
  const newRev = baseRev * (1 - d) * (1 + lift);
  const newProfit = newRev - cogs * (1 + lift);
  const newMargin = newRev ? (newProfit / newRev) * 100 : 0;
  const deltaProfit = newProfit - baseProfit;
  const denom = baseRev * (1 - d) - cogs;
  const reqLift = denom > 0 ? (baseProfit / denom - 1) * 100 : 999;
  const good = deltaProfit >= 0;
  return `<div class="verdict ${good ? "good" : ""}">
      <div class="v-head"><svg class="icon"><use href="#${good ? "i-check" : "i-alert"}"/></svg>${good ? "Offer pays for itself" : "Value destructive at this lift"}</div>
      <b>${good ? "Profitable" : "Profit falls"} ${inrCompact(deltaProfit)}</b> at ${state.discountExtra}% extra discount and ${state.discountLift}% lift.
      ${!good ? ` Needs <b>+${fmtPct(reqLift)}</b> volume just to break even.` : ""}
    </div>
    <div class="calc-rows">
      <div class="stat-line"><span>Revenue</span><b>${inrCompact(baseRev)} → ${inrCompact(newRev)}</b></div>
      <div class="stat-line"><span>Profit</span><b class="${deltaProfit >= 0 ? "pos" : "neg"}">${inrCompact(baseProfit)} → ${inrCompact(newProfit)}</b></div>
      <div class="stat-line"><span>Margin</span><b>${fmtPct(m.margin)} → ${fmtPct(newMargin)}</b></div>
    </div>`;
}

function bindDiscountLab(m) {
  document.querySelectorAll("[data-band]").forEach(btn => {
    btn.addEventListener("click", () => {
      state.discountBand = Number(btn.dataset.band);
      renderDiscountLab(m);
    });
  });
  const extra = document.getElementById("discExtra");
  const lift = document.getElementById("discLift");
  if (!extra || !lift) return;
  const update = () => {
    state.discountExtra = Number(extra.value);
    state.discountLift = Number(lift.value);
    document.getElementById("extraLabel").textContent = `${state.discountExtra}%`;
    document.getElementById("liftLabel").textContent = `${state.discountLift}%`;
    document.getElementById("calcOut").innerHTML = discountCalcHTML(m);
  };
  extra.addEventListener("input", update);
  lift.addEventListener("input", update);
}

function renderOrderBook(m) {
  const t = state.orderTable;
  let rows = m.orders.slice();
  if (t.status !== "all") rows = rows.filter(o => o.status === t.status);
  if (t.q) {
    const q = t.q.toLowerCase();
    rows = rows.filter(o => [o.id, o.customer, o.product, o.state, o.category, o.payment].some(v => String(v).toLowerCase().includes(q)));
  }
  const sorters = {
    "date-desc": (a, b) => b.date.localeCompare(a.date),
    "date-asc": (a, b) => a.date.localeCompare(b.date),
    "amount-desc": (a, b) => b.revenue - a.revenue,
    "amount-asc": (a, b) => a.revenue - b.revenue
  };
  rows.sort(sorters[t.sort] || sorters["date-desc"]);
  const pageSize = 10;
  const pages = Math.max(1, Math.ceil(rows.length / pageSize));
  const page = clamp(t.page, 1, pages);
  const pageRows = rows.slice((page - 1) * pageSize, page * pageSize);
  const wrap = document.getElementById("orderBookWrap");
  if (!wrap) return;
  wrap.innerHTML = `<table class="table">
    <thead><tr><th>Order</th><th>Date</th><th>Customer</th><th>Category</th><th>State</th><th>Payment</th><th class="num">Value</th><th>Status</th></tr></thead>
    <tbody>${pageRows.map(o => `
      <tr class="clickable" data-customer="${o.customer}">
        <td class="strong id-cell">${o.id}</td>
        <td>${fmtDate(o.date)}</td>
        <td class="id-cell">${o.customer}</td>
        <td>${esc(o.category)}</td>
        <td>${esc(o.state)}</td>
        <td>${o.payment}</td>
        <td class="num strong">${fmtMoney(o.revenue)}</td>
        <td>${statusPill(o.status)}</td>
      </tr>`).join("") || `<tr><td colspan="8"><div class="empty">No orders match this search.</div></td></tr>`}</tbody>
  </table>`;
  const pager = document.getElementById("orderPager");
  pager.innerHTML = `<span>${fmtInt(rows.length)} order${rows.length === 1 ? "" : "s"} · page ${page} of ${pages}</span><div class="pager-btns">
      <button data-order-page="${page - 1}" ${page <= 1 ? "disabled" : ""}>←</button>
      ${Array.from({ length: Math.min(5, pages) }, (_, i) => {
        const p = Math.min(pages, Math.max(1, page - 2)) + i;
        return p <= pages ? `<button data-order-page="${p}" class="${p === page ? "on" : ""}">${p}</button>` : "";
      }).join("")}
      <button data-order-page="${page + 1}" ${page >= pages ? "disabled" : ""}>→</button>
    </div>`;
  bindTips(wrap);
}

function bindOrderBook(m) {
  const q = document.getElementById("orderSearch");
  const status = document.getElementById("orderStatus");
  const sort = document.getElementById("orderSort");
  if (!q) return;
  q.addEventListener("input", debounce(() => {
    state.orderTable.q = q.value;
    state.orderTable.page = 1;
    renderOrderBook(m);
  }, 120));
  status.addEventListener("change", () => {
    state.orderTable.status = status.value;
    state.orderTable.page = 1;
    renderOrderBook(m);
  });
  sort.addEventListener("change", () => {
    state.orderTable.sort = sort.value;
    state.orderTable.page = 1;
    renderOrderBook(m);
  });
}

function openMonth(key) {
  const all = ORDERS.filter(o => o.date.startsWith(key));
  const del = all.filter(o => o.status === "Delivered");
  const rev = sum(del, o => o.revenue);
  const cats = aggregateCategories(all, del);
  const top = cats[0];
  const totalOrders = all.length || 1;
  openModal(`<div class="modal-head"><div><div class="eyebrow">MONTH DEEP DIVE</div><h3>${monthLong(key)}</h3></div><button class="icon-btn" data-action="close-modal"><svg class="icon"><use href="#i-x"/></svg></button></div>
    <div class="modal-stats">
      <div><span>Delivered revenue</span><b>${fmtMoney(rev)}</b></div>
      <div><span>Delivered orders</span><b>${fmtInt(del.length)} / ${fmtInt(all.length)}</b></div>
      <div><span>Failed value</span><b>${inrCompact(sum(all.filter(o => o.status !== "Delivered"), o => o.revenue))}</b></div>
      <div><span>Top category</span><b>${top ? top.name : "—"}</b></div>
    </div>
    <div class="table-wrap" style="margin-top:14px"><table class="table">
      <thead><tr><th>Category</th><th class="num">Revenue</th><th class="num">Share</th><th class="num">Orders</th><th class="num">Margin</th></tr></thead>
      <tbody>${cats.map(c => `<tr><td class="strong">${c.name}</td><td class="num">${fmtMoney(c.revenue)}</td><td class="num">${fmtPct(c.share)}</td><td class="num">${fmtInt(c.orders)}</td><td class="num">${fmtPct(c.margin)}</td></tr>`).join("")}</tbody>
    </table></div>`);
}

function openProduct(name) {
  const m = computeMetrics();
  const p = m.products.find(x => x.name === name);
  if (!p) return;
  const prodOrders = m.delivered.filter(o => o.product === name);
  const states = [...by(prodOrders, o => o.state).entries()].map(([k, v]) => ({ name: k, n: v.length, rev: sum(v, o => o.revenue) })).sort((a, b) => b.rev - a.rev).slice(0, 5);
  openModal(`<div class="modal-head"><div><div class="eyebrow">${esc(p.category).toUpperCase()} · PRODUCT INSPECTOR</div><h3>${esc(p.name)}</h3></div><button class="icon-btn" data-action="close-modal"><svg class="icon"><use href="#i-x"/></svg></button></div>
    <div class="modal-stats">
      <div><span>Delivered revenue</span><b>${fmtMoney(p.revenue)}</b></div>
      <div><span>Revenue share</span><b>${fmtPct(p.share)}</b></div>
      <div><span>Delivered orders</span><b>${fmtInt(p.orders)}</b></div>
      <div><span>Avg order value</span><b>${fmtMoney(p.aov)}</b></div>
      <div><span>Margin</span><b>${fmtPct(p.margin)}</b></div>
      <div><span>Units</span><b>${fmtInt(p.units)}</b></div>
    </div>
    <div class="modal-head" style="margin-top:16px"><h3 style="font-size:12px">Top states for this product</h3></div>
    <div class="table-wrap"><table class="table"><thead><tr><th>State</th><th class="num">Delivered orders</th><th class="num">Revenue</th></tr></thead>
    <tbody>${states.map(s => `<tr><td>${s.name}</td><td class="num">${s.n}</td><td class="num">${fmtMoney(s.rev)}</td></tr>`).join("")}</tbody></table>
    <div class="card-foot"><span>This product is part of ${esc(p.category)}</span><button class="text-btn" data-action="filter-category" data-value="${esc(p.category)}">FILTER CATEGORY →</button></div>`);
}

/* ============================================================
   shared empty-scope page
   ============================================================ */
function emptyScopePage(idx, section, title) {
  return `<section class="page">
    ${pageHead({ idx, section, title, sub: "This filter combination has no orders. Reset the scope or loosen one filter to bring the model back online." })}
    <article class="card" style="padding:44px 24px">
      <div class="empty" style="border:0;min-height:240px">
        <svg class="icon" style="width:28px;height:28px"><use href="#i-filter"/></svg>
        <div><b>No orders in scope</b><br>Try resetting filters. The full dataset has ${fmtInt(ORDERS.length)} orders across ${fmtInt(MONTH_KEYS.length)} months.</div>
        <button class="btn btn-primary" style="margin-top:8px" data-action="reset-filters"><svg class="icon"><use href="#i-refresh"/></svg><span>Reset filters</span></button>
      </div>
    </article>
  </section>`;
}

/* ============================================================
   03 · CUSTOMER INTELLIGENCE
   ============================================================ */
function renderCustomers() {
  const m = computeMetrics();
  if (!m.counts.all) { view().innerHTML = emptyScopePage("03", "Customers / RFM & lifecycle", "Customer Intelligence"); return; }
  const scope = getRfmScope();
  const segs = segmentAggregates(scope);
  const lens = state.segmentLens;
  const lensAgg = segs.find(s => s.key === lens);
  const repeat = segs.find(s => s.key === "repeat") || { customers: 0, shareRevenue: 0, avgRecency: 0, avgMonetary: 0 };
  const hv = segs.find(s => s.key === "high_value") || { customers: 0, shareRevenue: 0, avgRecency: 0, avgMonetary: 0, revenue: 0 };
  const recent = segs.find(s => s.key === "recent") || { customers: 0, avgMonetary: 0 };
  const dormant = segs.find(s => s.key === "dormant") || { customers: 0, shareRevenue: 0 };
  const avgRecency = mean(scope, c => c.r);
  const avgSpend = mean(scope, c => c.m);
  const medianSpend = median(scope, c => c.m);
  const active90 = scope.filter(c => c.r <= 90).length;
  const dormant365 = scope.filter(c => c.r > 365).length;

  const actions = `
    <button class="btn" data-action="export-campaign"><svg class="icon"><use href="#i-download"/></svg><span>Export audience</span></button>
    <button class="btn btn-primary" data-action="open-palette"><svg class="icon"><use href="#i-spark"/></svg><span>Ask about customers</span></button>`;

  const kpis = [
    { hero: true, label: "Delivered customers", icon: "i-users", val: fmtInt(scope.length), sub: `<b>${fmtInt(active90)}</b> active in 90 days <span class="dot-sep"></span> ${fmtPct(scope.length ? active90 / scope.length * 100 : 0)} of base`, spark: sparkSVG(segs.map(s => s.customers), "#A8DC00"), badge: "UNIQUE BUYERS IN SCOPE" },
    { label: "Repeat buyers", icon: "i-refresh", val: fmtInt(repeat.customers), sub: `<b>${fmtPct(scope.length ? repeat.customers / scope.length * 100 : 0)}</b> repeat rate <span class="dot-sep"></span> ${fmtPct(repeat.shareRevenue)} of revenue`, meter: ring(scope.length ? repeat.customers / scope.length * 100 : 0, "#A8DC00"), badge: "FREQUENCY > 1" },
    { label: "High-value one-time", icon: "i-heart", val: fmtInt(hv.customers), sub: `<b>${fmtPct(hv.shareRevenue)}</b> of lifetime revenue <span class="dot-sep"></span> ${Math.round(hv.avgRecency)}d idle`, spark: sparkSVG([hv.customers, recent.customers, dormant.customers, repeat.customers], "#6D5AE6"), badge: "LARGEST REVENUE POOL" },
    { label: "Avg recency", icon: "i-clock", val: `${Math.round(avgRecency)}<span class="unit">days</span>`, sub: `<b>${fmtInt(dormant365)}</b> customers quiet for 365+ days`, meter: ring(avgRecency / 6, "#E8A100"), badge: "DAYS SINCE LAST DELIVERED ORDER" },
    { label: "Avg lifetime spend", icon: "i-dollar", val: moneyHTML(avgSpend), sub: `Median ${moneyHTML(medianSpend)} <span class="dot-sep"></span> top 10% = ${fmtPct(m.top10Share)}`, spark: sparkSVG([medianSpend, avgSpend, hv.avgMonetary], "#00BFA8"), badge: "PER DELIVERED CUSTOMER" },
    { label: "Revenue concentration", icon: "i-chart", val: `${fmtPct(m.top10Share)}`, sub: `Top 10% of customers <span class="dot-sep"></span> ${m.customers ? fmtInt(Math.max(1, Math.ceil(scope.length * 0.1))) : "—"} people`, meter: ring(m.top10Share, "#6D5AE6"), badge: "DECILE 1 SHARE" }
  ];

  view().innerHTML = `<section class="page">
    ${pageHead({
      idx: "03", section: "Customers / RFM & lifecycle", title: "Customer Intelligence",
      sub: "Segment the base by recency, frequency and monetary value, find the quiet high-value pool, and build a win-back audience that can leave the room as a CSV.",
      actions, meta: scopeMeta(m)
    })}
    <div class="kpi-grid">${kpis.map((k, i) => `
      <article class="kpi ${k.hero ? "kpi-hero" : ""} reveal" style="--i:${i}">
        <div class="kpi-top"><span class="kpi-label">${k.label}</span><span class="kpi-ico"><svg class="icon"><use href="#${k.icon}"/></svg></span></div>
        <div class="kpi-val">${k.val}</div>
        <div class="kpi-sub">${k.sub}</div>
        ${k.spark || ""}${k.meter || ""}
        <div class="kpi-badge"><svg class="icon"><use href="#i-info"/></svg>${k.badge}</div>
      </article>`).join("")}</div>

    <div class="segment-cards">${segs.map(s => `
      <button class="segment-card ${lens === s.key ? "is-active" : ""}" style="--seg-color:${s.color}" data-segment="${s.key}">
        <div class="seg-card-head"><span class="dot" style="background:${s.color}"></span>${s.label}</div>
        <div class="seg-card-value">${fmtInt(s.customers)} <small>customers</small></div>
        <div class="seg-card-desc">${s.description}</div>
        <div class="seg-card-foot"><span>${fmtPct(s.shareRevenue)} revenue · ${fmtPct(s.shareCustomers)} base</span><b>${Math.round(s.avgRecency)}d idle</b></div>
      </button>`).join("")}</div>

    <div class="grid">
      <article class="card col-8 reveal" style="--i:1">
        <div class="card-head">
          <div><h3>RFM terrain</h3><p>Every delivered customer · recency vs lifetime spend (log) · colour = K-Means segment</p></div>
          <div class="seg">
            <button class="${lens === "all" ? "on" : ""}" data-seg-lens="all">All</button>
            ${SEGMENTS.map(s => `<button class="${lens === s.key ? "on" : ""}" data-seg-lens="${s.key}">${s.short}</button>`).join("")}
          </div>
        </div>
        <div class="scatter-wrap" id="rfmScatter"></div>
        <div class="card-foot"><span>CLICK A DOT FOR CUSTOMER 360</span><span class="right">${fmtInt(scope.length)} CUSTOMERS · k = 4 · SILHOUETTE 0.426</span></div>
      </article>

      <article class="card col-4 reveal" style="--i:2">
        <div class="card-head">
          <div><h3>${lensAgg ? lensAgg.label : "Segment readout"}</h3><p>${lensAgg ? "Selected segment · click a card to change" : "Select a segment to inspect its economics"}</p></div>
          <span class="chip" style="${lensAgg ? `color:${lensAgg.color};border-color:${hexToRgba(lensAgg.color, .3)}` : ""}">${lensAgg ? "LENS ON" : "ALL"}</span>
        </div>
        <div id="segmentDetail">${segmentDetailHTML(lensAgg, scope, m)}</div>
      </article>

      <article class="card col-7 reveal" style="--i:3">
        <div class="card-head"><div><h3>Customer concentration</h3><p>Lifetime delivered spend, ranked into ten equal customer groups</p></div><span class="chip iris">DECILES</span></div>
        <div id="decileChart"></div>
        <div class="card-foot"><span>TOP 10% = ${fmtPct(m.top10Share)} OF REVENUE</span><span class="right">MEDIAN ${inrCompact(medianSpend)} · AVG ${inrCompact(avgSpend)}</span></div>
      </article>

      <article class="card col-5 reveal" style="--i:4">
        <div class="card-head"><div><h3>Purchase frequency</h3><p>How many delivered orders each customer placed</p></div><span class="chip amber">ONE-TIME BASE</span></div>
        <div id="repeatChart"></div>
        <div class="card-foot"><span>REPEAT REVENUE = ${fmtPct(m.repeatRevenueShare)}</span><span class="right">${fmtPct(m.repeatRate)} REPEAT RATE</span></div>
      </article>

      <article class="card col-7 reveal" style="--i:5">
        <div class="card-head">
          <div><h3>Win-back builder</h3><p>Turn the quiet pool into a contactable audience. Change the offer, response and size.</p></div>
          <span class="chip lime">SIMULATOR</span>
        </div>
        <div id="campaignInner"></div>
        <div class="card-foot"><span>MODEL: OBSERVED AOV · CURRENT MARGIN · NO FIXED CAMPAIGN COST</span><span class="right">EXPORT IS READY FOR CRM / EXCEL</span></div>
      </article>

      <article class="card col-5 reveal" style="--i:6">
        <div class="card-head"><div><h3>Segment economics</h3><p>The same four clusters, condensed</p></div><span class="chip">K-MEANS</span></div>
        <div class="table-wrap">
          <table class="table">
            <thead><tr><th>Segment</th><th class="num">Customers</th><th class="num">Rev. share</th><th class="num">Avg spend</th><th class="num">Idle</th></tr></thead>
            <tbody>${segs.map(s => `
              <tr class="clickable" data-segment="${s.key}">
                <td class="strong"><span style="display:inline-flex;align-items:center;gap:5px"><span class="seg-dot" style="background:${s.color}"></span>${s.short}</span></td>
                <td class="num">${fmtInt(s.customers)}</td>
                <td class="num">${fmtPct(s.shareRevenue)}</td>
                <td class="num">${inrCompact(s.avgMonetary)}</td>
                <td class="num">${Math.round(s.avgRecency)}d</td>
              </tr>`).join("")}</tbody>
          </table>
        </div>
        <div class="action-note" style="margin-top:10px"><b>So what?</b> The high-value one-time group is ${fmtPct(hv.shareRevenue)} of revenue and has been idle for ${Math.round(hv.avgRecency)} days on average. It is the first win-back target; the dormant low-value group is not worth expensive media.</div>
      </article>

      <article class="card col-12 reveal" style="--i:7">
        <div class="card-head"><div><h3>Customer book</h3><p>Search, sort and hand-pick the audience. Selections feed the win-back builder and export.</p></div><span class="chip">${fmtInt(scope.length)} CUSTOMERS</span></div>
        <div class="campaign-bar" style="margin-bottom:9px">
          <svg class="icon" style="width:13px;height:13px;color:var(--lime)"><use href="#i-users"/></svg>
          <span><b id="custSelectionCount">${state.selectedCustomers.size}</b> customers hand-picked for the next campaign</span>
          <span class="spacer"></span>
          <button class="text-btn" data-action="clear-selection"><svg class="icon"><use href="#i-x"/></svg>CLEAR</button>
          <button class="text-btn" data-action="export-campaign"><svg class="icon"><use href="#i-download"/></svg>EXPORT AUDIENCE</button>
        </div>
        <div class="toolbar" style="margin-bottom:8px">
          <label class="search-mini"><svg class="icon"><use href="#i-search"/></svg><input id="custSearch" placeholder="Customer, state, favourite category…" value="${esc(state.customerTable.q)}"></label>
          <select id="custSegment">
            <option value="all" ${state.customerTable.segment === "all" ? "selected" : ""}>All segments</option>
            ${SEGMENTS.map(s => `<option value="${s.key}" ${state.customerTable.segment === s.key ? "selected" : ""}>${s.label}</option>`).join("")}
          </select>
          <select id="custSort">
            <option value="m-desc" ${state.customerTable.sort === "m-desc" ? "selected" : ""}>Highest spend</option>
            <option value="r-asc" ${state.customerTable.sort === "r-asc" ? "selected" : ""}>Most recent</option>
            <option value="f-desc" ${state.customerTable.sort === "f-desc" ? "selected" : ""}>Most orders</option>
            <option value="id-asc" ${state.customerTable.sort === "id-asc" ? "selected" : ""}>Customer ID</option>
          </select>
          <span style="flex:1"></span>
          <span class="chart-note" id="custResultCount"></span>
        </div>
        <div class="table-wrap table-scroll" id="customerTableWrap"></div>
        <div class="pager" id="customerPager"></div>
      </article>
    </div>
  </section>`;

  renderScatter(document.getElementById("rfmScatter"), scope);
  renderDeciles(document.getElementById("decileChart"), m);
  renderRepeatDist(document.getElementById("repeatChart"), m);
  renderCampaignCard(m, scope);
  renderCustomerTable();
  bindCustomerPage(m, scope);
  bindTips(view());
  attachCardGlow(view());
}

function segmentDetailHTML(s, scope, m) {
  if (!s) {
    return `<div class="stat-line"><span>Customers in scope</span><b>${fmtInt(scope.length)}</b></div>
      <div class="stat-line"><span>High-value revenue pool</span><b>${fmtPct(SEG_BY_KEY.high_value.share_revenue)}</b></div>
      <div class="stat-line"><span>Avg lifetime spend</span><b>${inrCompact(mean(scope, c => c.m))}</b></div>
      <div class="stat-line"><span>Avg recency</span><b>${Math.round(mean(scope, c => c.r))} days</b></div>
      <div class="stat-line"><span>Top 10% revenue share</span><b>${fmtPct(m.top10Share)}</b></div>
      <div class="action-note" style="margin-top:10px"><b>Read it this way.</b> Four clusters separate loyal repeat buyers from big one-time buyers, recent low-value buyers and long-dormant low-value customers. Click any segment card to see the play.</div>`;
  }
  return `<div class="stat-line"><span>Customers</span><b>${fmtInt(s.customers)} · ${fmtPct(s.shareCustomers)}</b></div>
    <div class="stat-line"><span>Revenue</span><b>${inrCompact(s.revenue)} · ${fmtPct(s.shareRevenue)}</b></div>
    <div class="stat-line"><span>Avg lifetime spend</span><b>${fmtMoney(s.avgMonetary)}</b></div>
    <div class="stat-line"><span>Avg orders</span><b>${fmtNum(s.avgFrequency, 2)}</b></div>
    <div class="stat-line"><span>Avg recency</span><b>${Math.round(s.avgRecency)} days</b></div>
    <div class="risk-meter"><div class="track"><i style="width:${clamp(s.avgRecency / 600 * 100, 2, 100)}%"></i></div><div class="meta"><span>RECENT</span><span>${Math.round(s.avgRecency)}d IDLE</span><span>DORMANT</span></div></div>
    <div class="action-note" style="margin-top:10px"><b>Play:</b> ${s.action}</div>
    <div class="msg-actions"><button class="btn btn-tiny" data-action="campaign-segment" data-value="${s.key}"><svg class="icon"><use href="#i-target"/></svg>BUILD CAMPAIGN</button>
    <button class="btn btn-tiny" data-action="open-palette" data-question="Tell me about the ${esc(s.label)} segment">ASK AURA</button></div>`;
}

/* ---------------- campaign builder ---------------- */
function selectedRfmForScope(scope) {
  const inScope = new Set(scope.map(c => c.id));
  return [...state.selectedCustomers].map(id => RFM_BY_ID.get(id)).filter(c => c && inScope.has(c.id));
}

function campaignAudience(m, scope) {
  const seg = SEG_BY_KEY[state.campaign.segment] || SEGMENTS[0];
  const picked = selectedRfmForScope(scope);
  const pool = scope.filter(c => c.segment === seg.key).slice().sort((a, b) => b.m - a.m);
  const limit = clamp(state.campaign.audience, 1, Math.max(1, pool.length));
  const audience = picked.length ? picked : pool.slice(0, limit);
  const ids = new Set(audience.map(c => c.id));
  const orders = m.delivered.filter(o => ids.has(o.customer));
  const aov = orders.length ? sum(orders, o => o.revenue) / orders.length : (audience.length ? mean(audience, c => c.m) : 0);
  return { seg, picked, pool, audience, aov, limit };
}

function campaignSummaryHTML(m, scope) {
  const c = campaignAudience(m, scope);
  if (!c.audience.length) return `<div class="scenario-result"><div class="empty" style="min-height:120px"><div><b>No audience</b><br>Change segment or scope.</div></div></div>`;
  const response = state.campaign.response / 100;
  const responders = c.audience.length * response;
  const gross = responders * c.aov;
  const offerCost = gross * state.campaign.offer / 100;
  const contribution = gross * (m.margin / 100) - offerCost;
  const roi = offerCost ? contribution / offerCost : 0;
  const basis = c.picked.length ? `${fmtInt(c.picked.length)} hand-picked customers` : `${fmtInt(c.audience.length)} highest-spend ${c.seg.short.toLowerCase()} customers`;
  return `<div class="scenario-result">
    <div class="lab-title">Projected impact</div>
    <div class="big-impact"><b class="${contribution >= 0 ? "accent" : "down"}">+${inrCompact(contribution)}</b><span>net contribution</span></div>
    <div class="mini-note" style="margin-bottom:8px">${basis} · ${fmtPct(state.campaign.response)} response · ${state.campaign.offer}% offer</div>
    <div class="stat-line"><span>Projected responders</span><b>${responders >= 10 ? fmtInt(responders) : fmtNum(responders, 1)}</b></div>
    <div class="stat-line"><span>Expected order value</span><b>${fmtMoney(c.aov)}</b></div>
    <div class="stat-line"><span>Gross campaign revenue</span><b>${inrCompact(gross)}</b></div>
    <div class="stat-line"><span>Offer cost</span><b class="neg">−${inrCompact(offerCost)}</b></div>
    <div class="stat-line"><span>Net contribution</span><b class="${contribution >= 0 ? "pos" : "neg"}">${inrCompact(contribution)}</b></div>
    <div class="stat-line"><span>Return per ₹1 of offer</span><b>${fmtNum(roi, 2)}×</b></div>
    <div class="msg-actions">
      <button class="btn btn-tiny btn-primary" data-action="export-campaign"><svg class="icon"><use href="#i-download"/></svg>EXPORT AUDIENCE CSV</button>
      <button class="btn btn-tiny" data-action="copy-campaign"><svg class="icon"><use href="#i-copy"/></svg>COPY PLAN</button>
    </div>
  </div>`;
}

function renderCampaignCard(m, scope) {
  const host = document.getElementById("campaignInner");
  if (!host) return;
  const c = campaignAudience(m, scope);
  const maxAudience = Math.max(25, c.pool.length);
  const audienceValue = Math.min(c.limit, maxAudience);
  host.innerHTML = `<div class="scenario campaign-scenario">
    <div class="scenario-sliders">
      <div>
        <div class="lab-title">Target segment</div>
        <select id="campaignSegment" class="field-select">
          ${SEGMENTS.map(s => `<option value="${s.key}" ${state.campaign.segment === s.key ? "selected" : ""}>${s.label} · ${fmtInt(s.customers)}</option>`).join("")}
        </select>
      </div>
      <div class="slider-row"><div class="lbl"><span>Audience size</span><b id="campaignAudienceLabel">${fmtInt(audienceValue)}</b></div><input type="range" id="campaignAudience" min="25" max="${maxAudience}" step="25" value="${audienceValue}"></div>
      <div class="slider-row"><div class="lbl"><span>Offer depth</span><b id="campaignOfferLabel">${state.campaign.offer}%</b></div><input type="range" id="campaignOffer" min="0" max="40" step="1" value="${state.campaign.offer}"></div>
      <div class="slider-row"><div class="lbl"><span>Expected response</span><b id="campaignResponseLabel">${fmtPct(state.campaign.response)}</b></div><input type="range" id="campaignResponse" min="1" max="25" step="1" value="${state.campaign.response}"></div>
      <div class="mini-note" id="campaignSelectionNote">${c.picked.length ? `<b class="accent">${fmtInt(c.picked.length)} hand-picked ${c.picked.length === 1 ? "customer" : "customers"}</b> override the segment audience. Clear selection in the customer book to use segment top-N.` : `Using the top ${fmtInt(audienceValue)} ${c.seg.short.toLowerCase()} customers by lifetime spend. Tick customers in the book below to hand-pick instead.`}</div>
    </div>
    <div id="campaignSummary">${campaignSummaryHTML(m, scope)}</div>
  </div>`;
  bindCampaignCard(m, scope);
}

function bindCampaignCard(m, scope) {
  const seg = document.getElementById("campaignSegment");
  const audience = document.getElementById("campaignAudience");
  const offer = document.getElementById("campaignOffer");
  const response = document.getElementById("campaignResponse");
  if (seg) {
    seg.addEventListener("change", () => {
      state.campaign.segment = seg.value;
      state.campaign.audience = clamp(state.campaign.audience, 25, Math.max(25, campaignAudience(m, scope).pool.length));
      renderCampaignCard(m, scope);
    });
  }
  const refresh = () => {
    if (audience) { state.campaign.audience = Number(audience.value); document.getElementById("campaignAudienceLabel").textContent = fmtInt(state.campaign.audience); }
    if (offer) { state.campaign.offer = Number(offer.value); document.getElementById("campaignOfferLabel").textContent = state.campaign.offer + "%"; }
    if (response) { state.campaign.response = Number(response.value); document.getElementById("campaignResponseLabel").textContent = fmtPct(state.campaign.response); }
    const out = document.getElementById("campaignSummary");
    if (out) out.innerHTML = campaignSummaryHTML(m, scope);
  };
  [audience, offer, response].forEach(el => el && el.addEventListener("input", refresh));
}

function campaignPlanText(m = computeMetrics(), scope = getRfmScope()) {
  const c = campaignAudience(m, scope);
  const responders = c.audience.length * state.campaign.response / 100;
  const gross = responders * c.aov;
  const offerCost = gross * state.campaign.offer / 100;
  const contribution = gross * (m.margin / 100) - offerCost;
  return `AURA · WIN-BACK CAMPAIGN PLAN
Generated: ${new Date().toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })}
Target segment: ${c.seg.label}
Audience: ${fmtInt(c.audience.length)} customers${c.picked.length ? " (hand-picked)" : " (top spend)"}
Offer depth: ${state.campaign.offer}%
Expected response: ${state.campaign.response}%
Expected order value: ₹${fmtDecimals(c.aov, 2)}
Projected responders: ${fmtInt(responders)}
Projected gross revenue: ₹${fmtDecimals(gross, 2)}
Offer cost: ₹${fmtDecimals(offerCost, 2)}
Net contribution after COGS and offer: ₹${fmtDecimals(contribution, 2)}
Model assumptions: observed AOV for this audience, current gross margin of ${fmtPct(m.margin)}, no fixed campaign cost.
Caveat: ${META.mode === "imported" ? `imported file ${META.file_name || META.dataset}; auto-cleaned values may change the audience.` : "simulated dataset; Customer_ID reuse may merge distinct customers."} Use as a planning aid, not a forecast.`;
}

/* ---------------- customer table ---------------- */
function renderCustomerTable() {
  const host = document.getElementById("customerTableWrap");
  if (!host) return;
  const scope = getRfmScope();
  const t = state.customerTable;
  let rows = scope.slice();
  if (t.segment !== "all") rows = rows.filter(c => c.segment === t.segment);
  if (t.q) {
    const q = t.q.toLowerCase();
    rows = rows.filter(c => [c.id, c.state, c.tier, c.fav, c.pay, SEG_BY_KEY[c.segment]?.label].some(v => String(v).toLowerCase().includes(q)));
  }
  const sorters = {
    "m-desc": (a, b) => b.m - a.m,
    "r-asc": (a, b) => a.r - b.r,
    "f-desc": (a, b) => b.f - a.f || b.m - a.m,
    "id-asc": (a, b) => a.id.localeCompare(b.id)
  };
  rows.sort(sorters[t.sort] || sorters["m-desc"]);
  const pageSize = 12;
  const pages = Math.max(1, Math.ceil(rows.length / pageSize));
  const page = clamp(t.page, 1, pages);
  const pageRows = rows.slice((page - 1) * pageSize, page * pageSize);
  host.innerHTML = `<table class="table">
    <thead><tr><th style="width:26px"></th><th>Customer</th><th>Segment</th><th class="num">Recency</th><th class="num">Orders</th><th class="num">Lifetime spend</th><th>State</th><th>Tier</th><th>Last order</th><th></th></tr></thead>
    <tbody>${pageRows.map(c => {
      const s = SEG_BY_KEY[c.segment];
      const checked = state.selectedCustomers.has(c.id);
      return `<tr class="clickable ${checked ? "is-selected" : ""}" data-customer="${c.id}">
        <td><label class="checkbox"><input type="checkbox" data-cust-check="${c.id}" ${checked ? "checked" : ""}><span class="box"><svg class="icon"><use href="#i-check"/></svg></span></label></td>
        <td class="id-cell strong">${c.id}</td>
        <td><span style="display:inline-flex;align-items:center;gap:5px;color:${s.color}"><span class="seg-dot" style="background:${s.color}"></span>${s.short}</span></td>
        <td class="num">${fmtInt(c.r)}d</td>
        <td class="num">${c.f}</td>
        <td class="num strong">${fmtMoney(c.m)}</td>
        <td>${esc(c.state)}</td>
        <td>${c.tier}</td>
        <td>${fmtDate(c.last)}</td>
        <td class="arrow-cell">→</td>
      </tr>`;
    }).join("") || `<tr><td colspan="10"><div class="empty">No customers match this search.</div></td></tr>`}</tbody>
  </table>`;
  const pager = document.getElementById("customerPager");
  if (pager) pager.innerHTML = `<span>${fmtInt(rows.length)} customers · page ${page} of ${pages}</span><div class="pager-btns">
    <button data-cust-page="${page - 1}" ${page <= 1 ? "disabled" : ""}>←</button>
    ${Array.from({ length: Math.min(5, pages) }, (_, i) => {
      const p = Math.min(pages, Math.max(1, page - 2)) + i;
      return p <= pages ? `<button data-cust-page="${p}" class="${p === page ? "on" : ""}">${p}</button>` : "";
    }).join("")}
    <button data-cust-page="${page + 1}" ${page >= pages ? "disabled" : ""}>→</button></div>`;
  const count = document.getElementById("custResultCount");
  if (count) count.textContent = `${fmtInt(rows.length)} in view · ${fmtInt(state.selectedCustomers.size)} selected`;
  const sel = document.getElementById("custSelectionCount");
  if (sel) sel.textContent = fmtInt(state.selectedCustomers.size);
}

function bindCustomerPage(m, scope) {
  const q = document.getElementById("custSearch");
  const segment = document.getElementById("custSegment");
  const sort = document.getElementById("custSort");
  if (q) q.addEventListener("input", debounce(() => {
    state.customerTable.q = q.value;
    state.customerTable.page = 1;
    renderCustomerTable();
  }, 140));
  if (segment) segment.addEventListener("change", () => {
    state.customerTable.segment = segment.value;
    state.customerTable.page = 1;
    renderCustomerTable();
  });
  if (sort) sort.addEventListener("change", () => {
    state.customerTable.sort = sort.value;
    state.customerTable.page = 1;
    renderCustomerTable();
  });
  const wrap = document.getElementById("customerTableWrap");
  if (wrap) {
    wrap.addEventListener("change", e => {
      const cb = e.target.closest("[data-cust-check]");
      if (!cb) return;
      const id = cb.dataset.custCheck;
      if (cb.checked) state.selectedCustomers.add(id); else state.selectedCustomers.delete(id);
      cb.closest("tr")?.classList.toggle("is-selected", cb.checked);
      const curM = computeMetrics();
      const curScope = getRfmScope();
      renderCampaignCard(curM, curScope);
      renderCustomerTable();
    });
  }
}

/* ============================================================
   04 · LEAKAGE LAB
   ============================================================ */
function renderLeakage() {
  const m = computeMetrics();
  if (!m.counts.all) { view().innerHTML = emptyScopePage("04", "Risk / Returns & cancellations", "Leakage Lab"); return; }
  const returnedValue = sum(m.returned, o => o.revenue);
  const cancelledValue = sum(m.cancelled, o => o.revenue);
  const returnRate = m.counts.all ? m.counts.returned / m.counts.all * 100 : 0;
  const cancelRate = m.counts.all ? m.counts.cancelled / m.counts.all * 100 : 0;
  const mobile = m.channels.find(c => c.name === "Mobile App");
  const web = m.channels.find(c => c.name === "Website");
  const upi = m.payments.find(p => p.name === "UPI");
  const categoriesLeak = m.categories.slice().sort((a, b) => b.failedValue - a.failedValue);
  const statesLeak = m.states.slice().sort((a, b) => b.failed - a.failed).slice(0, 9);
  const recovery = state.recovery;

  const actions = `
    <button class="btn" data-action="export-orders"><svg class="icon"><use href="#i-download"/></svg><span>Export orders</span></button>
    <button class="btn btn-primary" data-action="open-palette"><svg class="icon"><use href="#i-spark"/></svg><span>Ask about leakage</span></button>`;

  const kpis = `
    ${kpi({ hero: true, danger: true, label: "Value at risk", icon: "i-alert", val: moneyHTML(m.failedValue), sub: `<b>${fmtPct(m.failureValueShare)}</b> of gross value <span class="dot-sep"></span> ${fmtInt(m.counts.failed)} failed orders`, meter: ring(m.failureValueShare, "#E23E5C"), badge: "RETURNS + CANCELLATIONS" })}
    ${kpi({ label: "Returned value", icon: "i-refresh", val: moneyHTML(returnedValue), sub: `${fmtInt(m.counts.returned)} orders <span class="dot-sep"></span> ${fmtPct(returnRate)} return rate`, spark: sparkSVG(m.monthly.map(x => x.revenue * 0.08), "#E8A100"), badge: "MONEY THAT CAME BACK" })}
    ${kpi({ label: "Cancelled value", icon: "i-x", val: moneyHTML(cancelledValue), sub: `${fmtInt(m.counts.cancelled)} orders <span class="dot-sep"></span> ${fmtPct(cancelRate)} cancel rate`, spark: sparkSVG(m.monthly.map(x => x.revenue * 0.04), "#E23E5C"), badge: "NEVER LEFT THE WAREHOUSE" })}
    ${kpi({ label: "Return rate", icon: "i-percent", val: fmtPct(returnRate), sub: `One in ${fmtNum(returnRate ? 100 / returnRate : 0, 1)} orders comes back`, meter: ring(returnRate, "#E8A100"), badge: "ALL ORDERS IN SCOPE" })}
    ${kpi({ label: "Cancel rate", icon: "i-clock", val: fmtPct(cancelRate), sub: `UPI cancellation is ${upi ? fmtPct(upi.cancelRate) : "—"}`, meter: ring(cancelRate, "#E23E5C"), badge: "ALL ORDERS IN SCOPE" })}
    ${kpi({ label: "Channel gap", icon: "i-phone", val: fmtPp(m.channelFailGap), sub: `Mobile ${mobile ? fmtPct(mobile.returnRate) : "—"} vs web ${web ? fmtPct(web.returnRate) : "—"} returns`, spark: sparkSVG([web?.returnRate || 0, mobile?.returnRate || 0], "#6D5AE6"), badge: "MOBILE APP − WEBSITE" })}
  `;

  view().innerHTML = `<section class="page">
    ${pageHead({
      idx: "04", section: "Risk / Returns & cancellations", title: "Leakage Lab",
      sub: "Follow the money that never lands. See where value exits, which channels leak hardest, and how much of it is recoverable before you spend on growth.",
      actions, meta: scopeMeta(m)
    })}
    <div class="kpi-grid">${kpis}</div>

    <div class="grid">
      <article class="card col-7 reveal" style="--i:1">
        <div class="card-head">
          <div><h3>Value flow</h3><p>Gross order value divided by final outcome</p></div>
          <span class="chip coral">${fmtPct(m.failureValueShare)} EXITS</span>
        </div>
        <div class="sankey" id="leakSankey"></div>
        <div class="card-foot"><span>DELIVERED VALUE IS REVENUE · FAILED VALUE IS NOT</span><span class="right">HOVER A RIBBON</span></div>
      </article>

      <article class="card col-5 reveal" style="--i:2">
        <div class="card-head"><div><h3>Recovery simulator</h3><p>What if returns and cancellations were pulled back?</p></div><span class="chip lime">SCENARIO</span></div>
        <div class="recovery">
          <div class="slider-row"><div class="lbl"><span>Returned value recovered</span><b id="recReturnsLabel">${recovery.returns}%</b></div><input type="range" id="recReturns" min="0" max="60" step="5" value="${recovery.returns}"></div>
          <div class="slider-row"><div class="lbl"><span>Cancelled value recovered</span><b id="recCancelsLabel">${recovery.cancels}%</b></div><input type="range" id="recCancels" min="0" max="60" step="5" value="${recovery.cancels}"></div>
          <div class="presets">${[["Conservative", 10, 5], ["Base case", 20, 15], ["Aggressive", 40, 30]].map(([label, r, c]) => `<button data-recovery-preset="${r},${c}" class="${recovery.returns === r && recovery.cancels === c ? "on" : ""}">${label}</button>`).join("")}</div>
          <div id="recoveryOut">${recoveryOutHTML(m)}</div>
          <div class="mini-note">Contribution uses the current gross margin and a 6% programme cost. It is an opportunity estimate, not a guaranteed saving.</div>
        </div>
      </article>

      <article class="card col-7 reveal" style="--i:3">
        <div class="card-head"><div><h3>Leak by category</h3><p>Which product groups give back the most value</p></div><span class="chip coral">FAILED VALUE</span></div>
        <div class="table-wrap">
          <table class="table">
            <thead><tr><th>Category</th><th class="num">Orders</th><th class="num">Return</th><th class="num">Cancel</th><th class="num">Failed value</th><th class="num">Share</th><th></th></tr></thead>
            <tbody>${categoriesLeak.map(c => `
              <tr class="clickable" data-cat="${esc(c.name)}">
                <td class="strong"><span style="display:inline-flex;align-items:center;gap:6px;color:${c.color}">${categoryIcon(c.name)}<span style="color:var(--text)">${c.name}</span></span></td>
                <td class="num">${fmtInt(c.orders)}</td>
                <td class="num">${fmtPct(c.returnRate)}</td>
                <td class="num">${fmtPct(c.cancelRate)}</td>
                <td class="num strong">${inrCompact(c.failedValue)}</td>
                <td class="num">${fmtPct(pctOf(c.failedValue, m.failedValue))}</td>
                <td class="num"><div class="mini-bar" style="width:52px"><i style="width:${pctOf(c.failedValue, m.failedValue)}%;background:${c.color}"></i></div></td>
              </tr>`).join("")}</tbody>
          </table>
        </div>
        <div class="card-foot"><span>CATEGORY RETURN RATE IS RETURNED / ALL ORDERS</span><span class="right">${categoriesLeak[0] ? categoriesLeak[0].name.toUpperCase() + " LEADS THE LEAK" : ""}</span></div>
      </article>

      <article class="card col-5 reveal" style="--i:4">
        <div class="card-head"><div><h3>Payment risk map</h3><p>Return rate vs cancellation rate · bubble = failed value</p></div><span class="chip amber">FAILURE</span></div>
        <div class="risk-bubbles" id="paymentRisk"></div>
        <div class="card-foot"><span>CLICK A BUBBLE TO FILTER</span><span class="right">UPI CANCELS ${upi ? fmtPct(upi.cancelRate) : "—"}</span></div>
      </article>

      <article class="card col-5 reveal" style="--i:5">
        <div class="card-head"><div><h3>Channel comparison</h3><p>Same business, two journeys, different leak profiles</p></div><span class="chip iris">MOBILE VS WEB</span></div>
        <div class="channel-grid">${m.channels.map(ch => `
          <div class="channel-card">
            <div class="channel-head">
              <span class="channel-ico"><svg class="icon"><use href="#${ch.name === "Mobile App" ? "i-phone" : "i-globe"}"/></svg></span>
              <div><b>${ch.name}</b><small>${fmtPct(ch.share)} of orders · ${fmtInt(ch.orders)} orders</small></div>
            </div>
            <div class="channel-metrics">
              <div><span>Returns</span><b style="color:var(--amber)">${fmtPct(ch.returnRate)}</b></div>
              <div><span>Cancels</span><b style="color:var(--red)">${fmtPct(ch.cancelRate)}</b></div>
              <div><span>AOV</span><b>${inrCompact(ch.aov)}</b></div>
              <div><span>At risk</span><b>${inrCompact(ch.failedValue)}</b></div>
            </div>
            <div class="channel-bar"><i style="width:${clamp(ch.returnRate + ch.cancelRate, 0, 100) * 1.4}%;background:${ch.name === "Mobile App" ? "#6D5AE6" : "#A8DC00"}"></i></div>
          </div>`).join("")}
        </div>
        <div class="channel-gap"><svg class="icon"><use href="#i-alert"/></svg><span>The mobile app returns <b>${fmtPp(m.channelFailGap)}</b> more than the website. Close that gap before scaling app installs.</span></div>
        <div class="card-foot"><span>CHANNEL RATES USE ALL ORDERS</span><span class="right">AOV USES DELIVERED</span></div>
      </article>

      <article class="card col-7 reveal" style="--i:6">
        <div class="card-head"><div><h3>State risk board</h3><p>Where failed orders concentrate · click to isolate</p></div><span class="chip">TOP 9</span></div>
        <div class="table-wrap table-scroll" style="max-height:310px">
          <table class="table">
            <thead><tr><th>State</th><th>Zone</th><th class="num">Orders</th><th class="num">Failure rate</th><th class="num">Failed value</th><th class="num">AOV</th></tr></thead>
            <tbody>${statesLeak.map(s => `
              <tr class="clickable" data-state-filter="${esc(s.name)}">
                <td class="strong">${s.name}</td>
                <td>${s.zone}</td>
                <td class="num">${fmtInt(s.orders)}</td>
                <td class="num" style="color:${s.failureRate > m.failureRate ? "var(--red)" : "var(--good)"}">${fmtPct(s.failureRate)}</td>
                <td class="num strong">${inrCompact(s.failedValue || 0)}</td>
                <td class="num">${fmtMoney(s.aov)}</td>
              </tr>`).join("")}</tbody>
          </table>
        </div>
        <div class="card-foot"><span>FAILED VALUE ESTIMATED FROM STATE AOV</span><span class="right">SCOPE FAILURE RATE ${fmtPct(m.failureRate)}</span></div>
      </article>

      <article class="card col-12 reveal" style="--i:7">
        <div class="card-head"><div><h3>Leakage playbook</h3><p>Three moves that attack the largest exits first</p></div><button class="text-btn" data-goto="actions">BUILD THE PLAN <svg class="icon"><use href="#i-arrow"/></svg></button></div>
        <div class="playbook">
          <div class="play-card">
            <div class="play-kicker">01 · DIAGNOSE</div>
            <b>Record a reason for every return</b>
            <p>There is no return-reason field today, so root causes are invisible. One mandatory reason at pickup turns the next iteration from guesswork into triage.</p>
            <div class="play-impact">Unlocks targeted recovery on <b>${inrCompact(returnedValue)}</b></div>
          </div>
          <div class="play-card">
            <div class="play-kicker">02 · FIX THE APP</div>
            <b>Close the mobile journey gap</b>
            <p>Mobile returns run ${mobile ? fmtPct(mobile.returnRate) : "—"} against ${web ? fmtPct(web.returnRate) : "—"} on the web. Audit product pages, size/spec clarity and checkout confirmation.</p>
            <div class="play-impact">25% of mobile returns = <b>${inrCompact((mobile?.returnValue || 0) * 0.25)}</b></div>
          </div>
          <div class="play-card">
            <div class="play-kicker">03 · CONFIRM</div>
            <b>Confirm high-risk orders before dispatch</b>
            <p>UPI and cash-on-delivery cancellations are large. A confirmation step before dispatch protects fulfilment cost and keeps the promise credible.</p>
            <div class="play-impact">UPI cancellation sits at <b>${upi ? fmtPct(upi.cancelRate) : "—"}</b></div>
          </div>
        </div>
        <div class="card-foot"><span>EACH MOVE LINKS TO A QUANTIFIED INITIATIVE IN THE ACTION CENTER</span><span class="right">${META.mode === "imported" ? "IMPORTED DATA · OBSERVATIONAL" : "SIMULATED DATA · OBSERVATIONAL"}</span></div>
      </article>
    </div>
  </section>`;

  renderSankey(document.getElementById("leakSankey"), m);
  renderPaymentRisk(document.getElementById("paymentRisk"), m);
  bindRecovery(m);
  bindTips(view());
  attachCardGlow(view());
}

function recoveryOutHTML(m) {
  const returnedValue = sum(m.returned, o => o.revenue);
  const cancelledValue = sum(m.cancelled, o => o.revenue);
  const recovered = returnedValue * state.recovery.returns / 100 + cancelledValue * state.recovery.cancels / 100;
  const ordersRecovered = m.counts.returned * state.recovery.returns / 100 + m.counts.cancelled * state.recovery.cancels / 100;
  const programmeCost = recovered * 0.06;
  const contribution = recovered * (m.margin / 100) - programmeCost;
  return `<div class="recovery-out">
    <div class="recovery-stat"><span>Value recovered</span><b>${inrCompact(recovered)}</b><small>${fmtPct(pctOf(recovered, m.failedValue))} of value at risk</small></div>
    <div class="recovery-stat"><span>Net contribution</span><b>${inrCompact(contribution)}</b><small>after 6% programme cost</small></div>
  </div>
  <div class="stat-line" style="margin-top:9px"><span>Orders brought back</span><b>${fmtInt(ordersRecovered)}</b></div>
  <div class="stat-line"><span>Recovered value / failed value</span><b>${fmtPct(pctOf(recovered, m.failedValue))}</b></div>
  <div class="stat-line"><span>Gross margin used</span><b>${fmtPct(m.margin)}</b></div>`;
}

function bindRecovery(m) {
  const returns = document.getElementById("recReturns");
  const cancels = document.getElementById("recCancels");
  const out = document.getElementById("recoveryOut");
  if (!returns || !cancels || !out) return;
  const update = () => {
    state.recovery.returns = Number(returns.value);
    state.recovery.cancels = Number(cancels.value);
    document.getElementById("recReturnsLabel").textContent = state.recovery.returns + "%";
    document.getElementById("recCancelsLabel").textContent = state.recovery.cancels + "%";
    out.innerHTML = recoveryOutHTML(m);
    document.querySelectorAll("[data-recovery-preset]").forEach(b => {
      const [r, c] = b.dataset.recoveryPreset.split(",").map(Number);
      b.classList.toggle("on", r === state.recovery.returns && c === state.recovery.cancels);
    });
  };
  returns.addEventListener("input", update);
  cancels.addEventListener("input", update);
}

/* ============================================================
   05 · ACTION CENTER
   ============================================================ */
function buildActions(m, segs = segmentAggregates(getRfmScope())) {
  const hv = segs.find(s => s.key === "high_value") || { customers: 0, avgMonetary: 0, shareRevenue: 0, avgRecency: 0 };
  const recent = segs.find(s => s.key === "recent") || { customers: 0, avgMonetary: 0 };
  const mobile = m.channels.find(c => c.name === "Mobile App");
  const web = m.channels.find(c => c.name === "Website");
  const upi = m.payments.find(p => p.name === "UPI");
  const tier3 = m.tiers.find(t => t.name === "Tier-3");
  const highDiscountRev = sum(m.delivered.filter(o => o.discount >= 31), o => o.revenue);
  const winbackRevenue = hv.customers * 0.05 * hv.avgMonetary;
  const leakRevenue = m.failedValue * 0.20;
  const mobileRevenue = (mobile?.returnValue || 0) * 0.25;
  const tier3Revenue = (tier3?.revenue || 0) * 0.05;
  const recentRevenue = recent.customers * 0.12 * recent.avgMonetary;
  const discountProfit = highDiscountRev * 0.04;

  return [
    {
      id: "winback", rank: 1, color: "#6D5AE6", icon: "i-heart", effort: "Low effort", horizon: "0–30 days",
      title: "Win back the quiet high-value pool",
      finding: `${fmtInt(hv.customers)} customers hold <b>${fmtPct(hv.shareRevenue)}</b> of revenue and average <b>${Math.round(hv.avgRecency)} days</b> since their last delivered order. A 5% reactivation at their observed spend is the cleanest upside in the base.`,
      revenue: winbackRevenue, profit: winbackRevenue * m.margin / 100,
      assumption: "5% reactivation · observed average lifetime spend · current gross margin.",
      tags: ["Retention", "CRM", "High confidence"],
      playbook: [
        "Export the high-value one-time audience from Customer Intelligence and remove anyone who bought in the last 45 days.",
        "Lead with the product category they actually bought, not a generic site-wide coupon.",
        "Run a 3-touch sequence: reason to return, category edit, final time-boxed offer.",
        "Hold a 10% control group so response is measured rather than assumed.",
        "Review conservatively at 30 days; scale only if incremental contribution clears the offer cost."
      ]
    },
    {
      id: "leakage", rank: 2, color: "#E23E5C", icon: "i-alert", effort: "Medium effort", horizon: "0–60 days",
      title: "Pull back one-fifth of failed value",
      finding: `<b>${inrCompact(m.failedValue)}</b> exits through returns and cancellations. A 20% relative reduction is worth <b>${inrCompact(leakRevenue)}</b> in recovered order value without buying a single new customer.`,
      revenue: leakRevenue, profit: leakRevenue * m.margin / 100,
      assumption: "20% relative reduction in failed value · current average gross margin.",
      tags: ["Operations", "Returns", "Board priority"],
      playbook: [
        "Make return reason mandatory at pickup and split the top reasons by category and channel.",
        "Add a pre-dispatch confirmation for UPI and cash-on-delivery orders above the median value.",
        "Audit the top ten products by failed value for description, sizing and packaging issues.",
        "Track 30-day failure rate by channel and category in the weekly operating review.",
        "Ring-fence the recovered contribution in the plan; do not count it as revenue growth."
      ]
    },
    {
      id: "mobile", rank: 3, color: "#00BFA8", icon: "i-phone", effort: "Medium effort", horizon: "30–60 days",
      title: "Close the mobile return gap",
      finding: `The app returns <b>${fmtPp(m.channelFailGap)}</b> more than the website (${mobile ? fmtPct(mobile.returnRate) : "—"} vs ${web ? fmtPct(web.returnRate) : "—"}). Recovering a quarter of mobile return value is a focused, measurable fix.`,
      revenue: mobileRevenue, profit: mobileRevenue * m.margin / 100,
      assumption: "25% of mobile-app returned value recovered · current margin.",
      tags: ["Product", "Mobile", "Experiment"],
      playbook: [
        "Compare the top mobile return reasons with the website; isolate app-only causes such as imagery, specs or checkout friction.",
        "Add a clear delivery/return promise and expected-date component to the app product page.",
        "Run a 50/50 experiment on product detail clarity and measure return rate, not clicks.",
        "Fix the winning variant before scaling installs; do not spend on acquisition into a leaking funnel."
      ]
    },
    {
      id: "discount", rank: 4, color: "#E8A100", icon: "i-percent", effort: "Low effort", horizon: "0–30 days",
      title: "Stop paying for discounts that do nothing",
      finding: `Discounts average <b>${fmtPct(m.avgDiscount)}</b>; the correlation with quantity is <b>${fmtNum(m.correlations.discountQty, 3)}</b>, with margin <b>${fmtNum(m.correlations.discountMargin, 3)}</b> and rating <b>${fmtNum(m.correlations.discountRating, 3)}</b>. Pulling four points of extra discount on deep-discount orders is a direct margin decision.`,
      revenue: 0, profit: discountProfit,
      assumption: "4 percentage points less discount on delivered orders discounted 31%+ · all saving flows to profit.",
      tags: ["Pricing", "Margin", "Guardrail"],
      playbook: [
        "Set a discount guardrail by category; cap blanket offers and require a reason for exceptions.",
        "Split deep-discount orders into test and control cells before changing price.",
        "Protect high-value electronics with availability and service, not a deeper coupon.",
        "Move the saved margin into the win-back and returns programmes so the plan is self-funding."
      ]
    },
    {
      id: "tier3", rank: 5, color: "#A8DC00", icon: "i-pin", effort: "High effort", horizon: "30–90 days",
      title: "Build the Tier-3 premium route",
      finding: `Tier-3 cities buy fewer but larger orders at <b>${tier3 ? fmtMoney(tier3.aov) : "—"}</b> AOV. A 5% revenue lift from better delivery confidence and premium assortment is a regional play, not a national discount.`,
      revenue: tier3Revenue, profit: tier3Revenue * m.margin / 100,
      assumption: "5% revenue growth in Tier-3 · current mix and margin.",
      tags: ["Regional", "Logistics", "Catalogue"],
      playbook: [
        "Identify the Tier-3 pin codes with the strongest electronics AOV and failed-value profile.",
        "Improve delivery promise clarity and service coverage before adding paid media.",
        "Test premium bundles and EMI messaging in the top two Tier-3 states.",
        "Measure AOV, failed value and repeat rate; do not judge the play on order volume alone."
      ]
    },
    {
      id: "recent", rank: 6, color: "#E8548E", icon: "i-refresh", effort: "Low effort", horizon: "0–45 days",
      title: "Convert the recent buyer into a second purchase",
      finding: `${fmtInt(recent.customers)} recent buyers are already warm. A 12% second-purchase conversion at their observed spend is a low-cost habit-building play.`,
      revenue: recentRevenue, profit: recentRevenue * m.margin / 100,
      assumption: "12% second-purchase conversion · observed average lifetime spend · current margin.",
      tags: ["Retention", "CRM", "Test"],
      playbook: [
        "Trigger a second-purchase message 14–21 days after delivery, not immediately at checkout.",
        "Recommend adjacent categories using the customer's own first purchase.",
        "Use a small, time-boxed incentive and hold a control group.",
        "Measure 60-day repeat rate and contribution, not opens or clicks."
      ]
    }
  ];
}

function actionTotals(actions) {
  const selected = actions.filter(a => state.actionPlan.has(a.id));
  return {
    selected,
    revenue: sum(selected, a => a.revenue),
    profit: sum(selected, a => a.profit),
    count: selected.length
  };
}

function renderActions() {
  const m = computeMetrics();
  if (!m.counts.all) { view().innerHTML = emptyScopePage("05", "Decisions / Plans & experiments", "Action Center"); return; }
  const segs = segmentAggregates(getRfmScope());
  const actions = buildActions(m, segs);
  const totals = actionTotals(actions);
  const hv = segs.find(s => s.key === "high_value") || { customers: 0 };
  const recent = segs.find(s => s.key === "recent") || { customers: 0 };
  const selectedIds = [...state.actionPlan];

  const kpis = `
    ${kpi({ hero: true, label: "Revenue upside in plan", icon: "i-target", val: moneyHTML(totals.revenue), sub: `${formatPlanInitiatives(totals.count, actions.length)} <span class="dot-sep"></span> gross, pre-overlap`, spark: sparkSVG([totals.revenue * .55, totals.revenue * .7, totals.revenue], "#A8DC00"), badge: "SELECTED INITIATIVES" })}
    ${kpi({ label: "Contribution upside", icon: "i-dollar", val: moneyHTML(totals.profit), sub: `${fmtPct(m.revenue ? totals.profit / m.revenue * 100 : 0)} of current delivered revenue`, spark: sparkSVG([totals.profit * .6, totals.profit * .78, totals.profit], "#6D5AE6"), badge: "AT CURRENT GROSS MARGIN" })}
    ${kpi({ danger: true, label: "Value at risk", icon: "i-alert", val: moneyHTML(m.failedValue), sub: `${fmtPct(m.failureValueShare)} of gross value <span class="dot-sep"></span> the problem to solve`, meter: ring(m.failureValueShare, "#E23E5C"), badge: "RETURNS + CANCELLATIONS" })}
    ${kpi({ label: "Win-back pool", icon: "i-users", val: fmtInt(hv.customers), sub: `High-value one-time <span class="dot-sep"></span> ${fmtInt(recent.customers)} recent buyers`, meter: ring(hv.customers ? hv.customers / Math.max(1, hv.customers + recent.customers) * 100 : 0, "#00BFA8"), badge: "ADDRESSABLE CUSTOMERS" })}
    ${kpi({ label: "Initiatives live", icon: "i-check", val: `${totals.count}<span class="unit">of ${actions.length}</span>`, sub: `${fmtPct(actions.length ? totals.count / actions.length * 100 : 0)} of the playbook is in the plan`, meter: ring(actions.length ? totals.count / actions.length * 100 : 0, "#E8A100"), badge: "TOGGLE CARDS BELOW" })}
    ${kpi({ label: "Plan contribution rate", icon: "i-percent", val: fmtPct(totals.revenue ? totals.profit / totals.revenue * 100 : 0), sub: `Every ₹1 of gross upside keeps ${fmtDecimals(totals.revenue ? totals.profit / totals.revenue : 0, 2)} contribution`, spark: sparkSVG([m.margin, totals.revenue ? totals.profit / totals.revenue * 100 : 0], "#E8548E"), badge: "GROSS, PRE-OVERLAP" })}
  `;

  view().innerHTML = `<section class="page">
    ${pageHead({
      idx: "05", section: "Decisions / Plans & experiments", title: "Action Center",
      sub: "A board-ready plan assembled from the findings: toggle the initiatives you want, test the economics, and take the brief into the room.",
      actions: `<button class="btn" data-action="download-brief"><svg class="icon"><use href="#i-download"/></svg><span>Download brief</span></button>
        <button class="btn btn-primary" data-action="open-brief"><svg class="icon"><use href="#i-book"/></svg><span>Open board brief</span></button>`,
      meta: scopeMeta(m)
    })}
    <div class="plan-bar">
      <div class="plan-metrics">
        <div class="plan-metric"><span>Gross revenue upside</span><b>${inrCompact(totals.revenue)}</b></div>
        <div class="plan-metric"><span>Contribution upside</span><b class="accent">${inrCompact(totals.profit)}</b></div>
        <div class="plan-metric"><span>Initiatives</span><b>${totals.count} / ${actions.length}</b></div>
        <div class="plan-metric"><span>Addressable customers</span><b>${fmtInt(hv.customers + recent.customers)}</b></div>
      </div>
      <div class="spacer"></div>
      <button class="btn btn-sm" data-action="open-brief"><svg class="icon"><use href="#i-book"/></svg>EXECUTIVE BRIEF</button>
      <button class="btn btn-sm btn-primary" data-action="download-brief"><svg class="icon"><use href="#i-download"/></svg>DOWNLOAD .MD</button>
    </div>
    <div class="kpi-grid">${kpis}</div>

    <div class="grid">
      <article class="card col-12 reveal" style="--i:1">
        <div class="card-head"><div><h3>Initiative portfolio</h3><p>Every card is tied to a measured finding. Tick the ones you want in the plan.</p></div><span class="chip lime">${totals.count} SELECTED</span></div>
        <div class="action-grid">${actions.map(a => actionCardHTML(a, state.actionPlan.has(a.id))).join("")}</div>
        <div class="card-foot"><span>GROSS UPSIDE · INITIATIVES OVERLAP · DO NOT ADD THEM AS REVENUE</span><span class="right">CLICK A CARD HEADER TO OPEN ITS PLAYBOOK</span></div>
      </article>

      <article class="card col-7 reveal" style="--i:2">
        <div class="card-head"><div><h3>Scenario lab</h3><p>Set two levers and see the contribution, not just the revenue.</p></div><span class="chip iris">LIVE MODEL</span></div>
        <div class="scenario">
          <div class="scenario-sliders">
            <div class="slider-row"><div class="lbl"><span>Failed value recovered</span><b id="scLeakLabel">${state.scenario.leak}%</b></div><input type="range" id="scLeak" min="0" max="50" step="5" value="${state.scenario.leak}"></div>
            <div class="slider-row"><div class="lbl"><span>High-value win-back</span><b id="scWinbackLabel">${state.scenario.winback}%</b></div><input type="range" id="scWinback" min="0" max="25" step="1" value="${state.scenario.winback}"></div>
            <div class="slider-row"><div class="lbl"><span>Programme cost</span><b id="scCostLabel">${state.scenario.cost}%</b></div><input type="range" id="scCost" min="0" max="20" step="1" value="${state.scenario.cost}"></div>
            <div class="mini-note">Uses the current filtered base. Win-back pool: ${fmtInt(hv.customers)} high-value one-time customers at ${fmtMoney(hv.avgMonetary || 0)} average spend.</div>
          </div>
          <div id="scenarioOut">${scenarioOutHTML(m, segs)}</div>
        </div>
        <div class="card-foot"><span>REVENUE UPLIFT IS GROSS · CONTRIBUTION AFTER MARGIN AND COST</span><span class="right">NOT A FORECAST</span></div>
      </article>

      <article class="card col-5 reveal" style="--i:3">
        <div class="card-head"><div><h3>90-day roadmap</h3><p>Sequence matters more than the size of the list</p></div><span class="chip">EXECUTION</span></div>
        <div class="roadmap">
          ${roadmapHTML()}
        </div>
        <div class="card-foot"><span>START WITH MEASUREMENT, END WITH A REPEATABLE CADENCE</span><span class="right">Q1</span></div>
      </article>

      <article class="card col-7 reveal" style="--i:4">
        <div class="card-head"><div><h3>Experiment backlog</h3><p>Small tests that turn recommendations into evidence</p></div><span class="chip amber">6 TESTS</span></div>
        <div class="table-wrap table-scroll" style="max-height:320px">
          <table class="table">
            <thead><tr><th>#</th><th>Experiment</th><th>Primary metric</th><th>Owner</th><th>Horizon</th><th>Status</th></tr></thead>
            <tbody>${experimentRows().map(e => `
              <tr>
                <td class="strong" style="color:var(--dim)">${e.n}</td>
                <td><span class="strong">${e.name}</span><br><small style="color:var(--dim);font-size:8px">${e.hypothesis}</small></td>
                <td>${e.metric}</td>
                <td>${e.owner}</td>
                <td>${e.horizon}</td>
                <td><span class="chip ${e.tone}">${e.status}</span></td>
              </tr>`).join("")}</tbody>
          </table>
        </div>
        <div class="card-foot"><span>RUN IN PARALLEL WHERE AUDIENCES DO NOT OVERLAP</span><span class="right">MEASURE CONTRIBUTION</span></div>
      </article>

      <article class="card col-5 reveal" style="--i:5">
        <div class="card-head"><div><h3>Board brief</h3><p>One page, generated from the current scope and selected plan</p></div><span class="chip lime">READY</span></div>
        ${buildBriefPreviewHTML(m, totals.selected)}
        <div class="msg-actions" style="margin-top:12px">
          <button class="btn btn-sm btn-primary" data-action="open-brief"><svg class="icon"><use href="#i-book"/></svg>OPEN BRIEF</button>
          <button class="btn btn-sm" data-action="download-brief"><svg class="icon"><use href="#i-download"/></svg>.MD</button>
          <button class="btn btn-sm" data-action="copy-brief"><svg class="icon"><use href="#i-copy"/></svg>COPY</button>
        </div>
      </article>
    </div>
  </section>`;

  bindScenario(m, segs);
  bindTips(view());
  attachCardGlow(view());
}

function formatPlanInitiatives(n, total) {
  return `${n} of ${total} initiatives selected`;
}

function actionCardHTML(a, checked) {
  return `<article class="action-card" style="--accent:${a.color}">
    <div class="action-top">
      <span class="action-rank">${String(a.rank).padStart(2, "0")} · ${a.horizon.toUpperCase()}</span>
      <label class="checkbox" title="Include in plan">
        <input type="checkbox" data-plan-toggle="${a.id}" ${checked ? "checked" : ""}>
        <span class="box"><svg class="icon"><use href="#i-check"/></svg></span>
      </label>
    </div>
    <button class="action-title" data-action="open-action" data-value="${a.id}" style="background:none;border:0;padding:0;text-align:left;color:var(--text);font-family:var(--display)">${a.title}</button>
    <div class="action-finding">${a.finding}</div>
    <div class="action-impact">
      <svg class="icon"><use href="#${a.revenue ? "i-chart" : "i-dollar"}"/></svg>
      <div><b>${a.revenue ? inrCompact(a.revenue) + " revenue" : inrCompact(a.profit) + " profit"}</b><small>${a.revenue ? inrCompact(a.profit) + " contribution at current margin" : "direct margin improvement"}</small></div>
    </div>
    <div class="action-tags">${a.tags.map(t => `<span class="chip">${t}</span>`).join("")}<span class="chip">${a.effort}</span></div>
    <button class="text-btn" data-action="open-action" data-value="${a.id}">OPEN PLAYBOOK <svg class="icon"><use href="#i-arrow"/></svg></button>
  </article>`;
}

function scenarioOutHTML(m, segs) {
  const hv = segs.find(s => s.key === "high_value") || { customers: 0, avgMonetary: 0 };
  const recovered = m.failedValue * state.scenario.leak / 100;
  const winback = hv.customers * state.scenario.winback / 100 * hv.avgMonetary;
  const uplift = recovered + winback;
  const cost = uplift * state.scenario.cost / 100;
  const contribution = uplift * m.margin / 100 - cost;
  const max = Math.max(recovered, winback, contribution, 1);
  return `<div class="scenario-result">
    <div class="lab-title">Net contribution</div>
    <div class="big-impact"><b class="accent">+${inrCompact(contribution)}</b><span>after margin and programme cost</span></div>
    <div class="impact-bars">
      <div class="impact-bar"><span><span>Leak recovery</span><b>${inrCompact(recovered)}</b></span><div class="track"><i style="width:${recovered / max * 100}%"></i></div></div>
      <div class="impact-bar iris"><span><span>Win-back revenue</span><b>${inrCompact(winback)}</b></span><div class="track"><i style="width:${winback / max * 100}%"></i></div></div>
      <div class="impact-bar"><span><span>Programme cost</span><b class="down">−${inrCompact(cost)}</b></span><div class="track"><i style="width:${cost / max * 100}%;background:rgba(255,122,144,.55)"></i></div></div>
    </div>
    <div class="stat-line" style="margin-top:10px"><span>Gross revenue uplift</span><b>${inrCompact(uplift)}</b></div>
    <div class="stat-line"><span>Contribution margin</span><b>${fmtPct(uplift ? contribution / uplift * 100 : 0)}</b></div>
    <div class="stat-line"><span>Win-back responders</span><b>${fmtInt(hv.customers * state.scenario.winback / 100)}</b></div>
  </div>`;
}

function bindScenario(m, segs) {
  const leak = document.getElementById("scLeak");
  const winback = document.getElementById("scWinback");
  const cost = document.getElementById("scCost");
  if (!leak) return;
  const update = () => {
    state.scenario.leak = Number(leak.value);
    state.scenario.winback = Number(winback.value);
    state.scenario.cost = Number(cost.value);
    document.getElementById("scLeakLabel").textContent = state.scenario.leak + "%";
    document.getElementById("scWinbackLabel").textContent = state.scenario.winback + "%";
    document.getElementById("scCostLabel").textContent = state.scenario.cost + "%";
    document.getElementById("scenarioOut").innerHTML = scenarioOutHTML(m, segs);
  };
  [leak, winback, cost].forEach(el => el.addEventListener("input", update));
}

function roadmapHTML() {
  const phases = [
    { tag: "0–30", title: "Measure & stop the obvious leak", items: ["Make return reason mandatory at pickup", "Add pre-dispatch confirmation for UPI/COD", "Pilot a 250-customer high-value win-back", "Cap blanket discounts with a guardrail"] },
    { tag: "31–60", title: "Scale what works", items: ["Scale the winning win-back offer", "Automate second-purchase messages", "Fix mobile product-detail clarity", "Plan electronics stock for the Q4 peak"] },
    { tag: "61–90", title: "Make it a habit", items: ["Launch a repeat-buyer loyalty tier", "Extend the Tier-3 delivery promise", "Publish a monthly board scorecard", "Re-run RFM and refresh segments"] }
  ];
  return phases.map((p, i) => `<div class="roadmap-phase">
    <div class="phase-head"><span class="phase-tag">${p.tag}</span><b>${p.title}</b></div>
    <ul class="phase-list">${p.items.map(x => `<li>${x}</li>`).join("")}</ul>
  </div>`).join("");
}

function experimentRows() {
  return [
    { n: "E1", name: "Win-back creative", hypothesis: "Category-led beats generic offer.", metric: "30-day repeat rate", owner: "CRM", horizon: "30d", status: "READY", tone: "lime" },
    { n: "E2", name: "Mobile detail clarity", hypothesis: "Better specs reduce app returns.", metric: "Return rate", owner: "Product", horizon: "45d", status: "READY", tone: "lime" },
    { n: "E3", name: "Discount guardrail", hypothesis: "4pp less depth holds volume.", metric: "Units + margin", owner: "Pricing", horizon: "30d", status: "QUEUED", tone: "amber" },
    { n: "E4", name: "Pre-dispatch confirm", hypothesis: "Confirmation cuts UPI cancels.", metric: "Cancel rate", owner: "Ops", horizon: "30d", status: "QUEUED", tone: "amber" },
    { n: "E5", name: "Tier-3 bundle", hypothesis: "EMI + bundle lifts AOV.", metric: "AOV + failure", owner: "Merch", horizon: "60d", status: "DESIGN", tone: "iris" },
    { n: "E6", name: "Second-purchase nudge", hypothesis: "A timed nudge creates habit.", metric: "60-day repeat", owner: "CRM", horizon: "60d", status: "READY", tone: "lime" }
  ];
}

function buildBriefPreviewHTML(m, selected) {
  const top = selected.slice().sort((a, b) => (b.profit - a.profit)).slice(0, 3);
  return `<div class="brief-preview">
    <div class="eyebrow" style="margin-bottom:6px"><span>EXECUTIVE BRIEF</span><span class="sep">/</span><span class="live">GENERATED</span></div>
    <h4>One-third of value is leaking. The fix is operational, not more traffic.</h4>
    <p>Delivered revenue is <b>${inrCompact(m.revenue)}</b> at <b>${fmtPct(m.margin)}</b> margin, but <b>${inrCompact(m.failedValue)}</b> sits in returns and cancellations. The high-value one-time pool holds <b>${fmtPct(SEG_BY_KEY.high_value.share_revenue)}</b> of revenue and has been quiet for roughly <b>${Math.round(SEG_BY_KEY.high_value.avg_recency)} days</b>.</p>
    <ul>${top.map(a => `<li><b>${a.title}.</b> ${a.revenue ? inrCompact(a.revenue) + " gross revenue upside" : inrCompact(a.profit) + " direct profit upside"}; ${a.horizon.toLowerCase()}.</li>`).join("")}</ul>
    <p><b>Ask:</b> approve a 90-day programme with a measurement control, and review contribution — not gross revenue — at the end of each sprint.</p>
  </div>`;
}

function openBriefModal() {
  const m = computeMetrics();
  const actions = buildActions(m);
  const totals = actionTotals(actions);
  openModal(`<div class="modal-head"><div><div class="eyebrow">EXECUTIVE BRIEF · ${fmtDateLong(META.period_end)}</div><h3>AURA · Retail Intelligence</h3></div><button class="icon-btn" data-action="close-modal"><svg class="icon"><use href="#i-x"/></svg></button></div>
    ${buildBriefPreviewHTML(m, totals.selected)}
    <div class="modal-stats" style="margin-top:14px">
      <div><span>Delivered revenue</span><b>${fmtMoney(m.revenue)}</b></div>
      <div><span>Gross margin</span><b>${fmtPct(m.margin)}</b></div>
      <div><span>Value at risk</span><b>${fmtMoney(m.failedValue)}</b></div>
      <div><span>High-value pool</span><b>${fmtInt(SEG_BY_KEY.high_value.customers)}</b></div>
    </div>
    <div class="action-note" style="margin-top:14px">${META.mode === "imported" ? `Imported file <b>${esc(META.file_name || META.dataset)}</b>, auto-cleaned in the browser. Findings describe this file only. Contribution estimates are planning aids, not forecasts.` : "Simulated data. Findings describe this dataset, not Amazon India's real business. Customer IDs are reused, so RFM segments are directional. Contribution estimates are planning aids, not forecasts."}</div>
    <div class="msg-actions" style="margin-top:14px">
      <button class="btn btn-sm btn-primary" data-action="download-brief"><svg class="icon"><use href="#i-download"/></svg>DOWNLOAD .MD</button>
      <button class="btn btn-sm" data-action="copy-brief"><svg class="icon"><use href="#i-copy"/></svg>COPY</button>
      <button class="btn btn-sm" data-action="close-modal">CLOSE</button>
    </div>`);
}

function buildBriefMarkdown() {
  const m = computeMetrics();
  const segs = segmentAggregates(getRfmScope());
  const actions = buildActions(m, segs);
  const totals = actionTotals(actions);
  const top = totals.selected.slice().sort((a, b) => b.profit - a.profit);
  const hv = segs.find(s => s.key === "high_value") || { shareRevenue: 0, avgRecency: 0, customers: 0 };
  const range = dateRangeOf(m.orders);
  return `# AURA · RETAIL INTELLIGENCE — EXECUTIVE BRIEF

**Scope:** ${fmtInt(m.counts.all)} orders · ${range.start ? fmtDateLong(range.start) + " to " + fmtDateLong(range.end) : "no dates"} · ${META.mode === "imported" ? `imported file ${META.file_name || META.dataset}` : "simulated Amazon India dataset"}
**Generated:** ${new Date().toLocaleDateString("en-IN", { day: "2-digit", month: "long", year: "numeric" })}

## The headline

Delivered revenue is **₹${fmtDecimals(m.revenue, 2)}** from **${fmtInt(m.counts.delivered)} delivered orders**, at a **${fmtPct(m.margin)}** gross margin and **₹${fmtDecimals(m.aov, 2)}** average order value. But **₹${fmtDecimals(m.failedValue, 2)}** — **${fmtPct(m.failureValueShare)}** of gross value — is tied up in returns and cancellations.

The customer base is overwhelmingly one-time. Repeat buyers are **${fmtPct(m.repeatRate)}** of delivered customers. The high-value one-time segment is **${fmtInt(hv.customers)}** customers, **${fmtPct(hv.shareRevenue)}** of lifetime revenue, and averages **${Math.round(hv.avgRecency)} days** since the last delivered order.

## What the data says

- **Revenue is concentrated:** ${m.topCategory ? `${m.topCategory.name} is ${fmtPct(m.topCategory.share)} of delivered revenue; ${m.pareto.eightyRank} products produce 80% of revenue.` : "No category data in scope."}
- **Failure is the biggest leak:** ${fmtPct(m.failureRate)} of orders fail; the mobile app returns ${fmtPp(m.channelFailGap)} more than the website.
- **Discounts are not buying behaviour:** average discount is ${fmtPct(m.avgDiscount)}; correlation with quantity is ${fmtNum(m.correlations.discountQty, 3)}, with margin ${fmtNum(m.correlations.discountMargin, 3)} and rating ${fmtNum(m.correlations.discountRating, 3)}.
- **Seasonality is real:** ${m.peakMonth ? `${m.peakMonth.long} is the peak at ${inrCompact(m.peakMonth.revenue)} delivered revenue; Oct–Nov runs ${fmtPct(m.festive.uplift)} above other months.` : "No monthly data."}

## Recommended plan — ${totals.count} initiatives, ₹${fmtDecimals(totals.revenue, 2)} gross revenue upside

${top.map((a, i) => `${i + 1}. **${a.title}** — ${a.revenue ? `₹${fmtDecimals(a.revenue, 2)} gross revenue` : `₹${fmtDecimals(a.profit, 2)} direct profit`} upside. ${a.finding.replace(/<[^>]*>/g, "")} Horizon: ${a.horizon}.`).join("\n")}

**Contribution upside:** ₹${fmtDecimals(totals.profit, 2)} at the current gross margin. Initiatives overlap; do not add the gross figures as revenue.

## 90-day sequence

- **0–30 days:** instrument return reasons; confirm UPI/COD orders before dispatch; launch a 250-customer high-value win-back pilot; set a discount guardrail.
- **31–60 days:** scale the winning win-back offer; automate second-purchase nudges; fix mobile product-detail clarity; plan electronics stock for Q4.
- **61–90 days:** launch a repeat-buyer tier; extend the Tier-3 delivery promise; publish a monthly board scorecard; re-run RFM.

## Caveats

${META.mode === "imported" ? `- The dashboard is running on an imported file. Auto-clean can fix format, not truth.
- Missing profit or COGS was estimated at a 35% gross margin; treat margin as an assumption.
- Unknown statuses were treated as Delivered. Review the import audit before citing leakage.
- Correlation is not causation.` : `- The dataset is simulated. Findings describe this file, not Amazon India's real business.
- 259 customer identifiers are reused across different names, so repeat rate and RFM segments are directional.
- Ratings are present on failed orders and are excluded from delivery views.
- There is no return-reason, traffic, delivery-time or cost-to-serve data; correlations are not causation.`}
- Revenue and contribution figures are planning estimates, not forecasts.

---
AURA · ${META.institute} · ${META.team.map(t => t.name).join(" · ")} · Guide: ${META.guide}
`;
}

function openActionModal(id) {
  const m = computeMetrics();
  const actions = buildActions(m);
  const a = actions.find(x => x.id === id);
  if (!a) return;
  openModal(`<div class="modal-head">
    <div><div class="eyebrow">ACTION PLAYBOOK · ${a.horizon.toUpperCase()}</div><h3>${a.title}</h3></div>
    <button class="icon-btn" data-action="close-modal"><svg class="icon"><use href="#i-x"/></svg></button>
  </div>
  <div class="modal-stats">
    <div><span>Gross revenue upside</span><b>${a.revenue ? fmtMoney(a.revenue) : "—"}</b></div>
    <div><span>Contribution upside</span><b>${fmtMoney(a.profit)}</b></div>
    <div><span>Effort</span><b>${a.effort}</b></div>
    <div><span>Horizon</span><b>${a.horizon}</b></div>
  </div>
  <div class="action-finding" style="margin-top:12px;font-size:10px">${a.finding}</div>
  <div class="lab-title" style="margin-top:14px">How to run it</div>
  <ol class="playbook-steps">${a.playbook.map(x => `<li>${x}</li>`).join("")}</ol>
  <div class="action-note" style="margin-top:12px"><b>Assumption:</b> ${a.assumption} <br><b>Guardrail:</b> measure incremental contribution against a holdout; do not scale on correlation alone.</div>
  <div class="msg-actions" style="margin-top:14px">
    <button class="btn btn-sm btn-primary" data-action="toggle-plan" data-value="${a.id}">${state.actionPlan.has(a.id) ? "REMOVE FROM PLAN" : "ADD TO PLAN"}</button>
    <button class="btn btn-sm" data-action="download-brief"><svg class="icon"><use href="#i-download"/></svg>BRIEF</button>
    <button class="btn btn-sm" data-action="close-modal">CLOSE</button>
  </div>`);
}

/* ============================================================
   06 · DATA TRUST
   ============================================================ */
function renderTrust() {
  if (META.mode === "imported") { renderImportedTrust(); return; }
  const m = computeMetrics();
  const validation = DATA.validation || [];
  const quality = DATA.quality || [];
  const meta = META;
  const deliveredCustomers = meta.delivered_customers || RFM.length;
  const k4 = DATA.silhouette.find(s => s.k === 4)?.score || 0.426;
  const repeat = SEG_BY_KEY.repeat;

  const actions = `<button class="btn" data-action="copy-method"><svg class="icon"><use href="#i-copy"/></svg><span>Copy method</span></button>
    <button class="btn btn-primary" data-action="export-powerbi"><svg class="icon"><use href="#i-chart"/></svg><span>Power BI kit</span></button>
    <button class="btn" data-action="download-validation"><svg class="icon"><use href="#i-download"/></svg><span>Validation JSON</span></button>`;

  view().innerHTML = `<section class="page">
    ${pageHead({
      idx: "06", section: "Method / Validation & provenance", title: "Data Trust",
      sub: "The audit trail behind the dashboard: the six metrics that agree across SQL and Pandas, the quality gates, the RFM/K-Means configuration, and the caveats that keep the story honest.",
      actions, meta: `${fmtInt(meta.row_count)} rows<i></i>${fmtInt(meta.column_count)} columns<i></i>generated ${meta.generated}`
    })}

    <div class="kpi-grid">
      ${kpi({ hero: true, label: "SQL ↔ Pandas", icon: "i-shield", val: `${validation.filter(v => v.match).length}<span class="unit">/ ${validation.length}</span>`, sub: `Six headline metrics <span class="dot-sep"></span> tolerance 0.0005`, meter: ring(validation.length ? validation.filter(v => v.match).length / validation.length * 100 : 0, "#A8DC00"), badge: "CROSS-VALIDATED" })}
      ${kpi({ label: "Orders × months", icon: "i-database", val: `${fmtInt(meta.row_count)}<span class="unit">orders</span>`, sub: `${meta.months.length} months <span class="dot-sep"></span> Jan 2022 – Mar 2024`, spark: sparkSVG(monthlySeries(ORDERS, ORDERS.filter(o => o.status === "Delivered")).map(x => x.orders), "#00BFA8"), badge: "RAW SOURCE ROWS" })}
      ${kpi({ label: "Quality gates", icon: "i-check", val: `${quality.filter(q => q.state === "pass").length}<span class="unit">pass</span>`, sub: `0 missing <span class="dot-sep"></span> 0 duplicate rows`, meter: ring(quality.length ? quality.filter(q => q.state === "pass").length / quality.length * 100 : 0, "#A8DC00"), badge: "14 CHECKS" })}
      ${kpi({ label: "Delivered customers", icon: "i-users", val: fmtInt(deliveredCustomers), sub: `${fmtInt(meta.customers)} unique IDs <span class="dot-sep"></span> ${fmtPct(meta.customers ? deliveredCustomers / meta.customers * 100 : 0)} buy successfully`, meter: ring(meta.customers ? deliveredCustomers / meta.customers * 100 : 0, "#6D5AE6"), badge: "RFM BASE" })}
      ${kpi({ label: "K-Means fit", icon: "i-cpu", val: fmtNum(k4, 3), sub: `Silhouette at k = 4 <span class="dot-sep"></span> selected for actionability`, spark: sparkSVG(DATA.silhouette.map(s => s.score), "#E8A100"), badge: "k = 2–6 COMPARED" })}
      ${kpi({ label: "Repeat buyers", icon: "i-refresh", val: fmtInt(repeat.customers), sub: `${fmtPct(repeat.share_customers)} of base <span class="dot-sep"></span> ${fmtPct(repeat.share_revenue)} of revenue`, meter: ring(repeat.share_customers, "#E8548E"), badge: "ONLY TRUE LOYALTY CELL" })}
    </div>

    <div class="grid">
      <article class="card col-7 reveal" style="--i:1">
        <div class="card-head"><div><h3>Headline reconciliation</h3><p>Same questions asked twice: SQLite and Pandas</p></div><span class="match-pill"><svg class="icon"><use href="#i-check"/></svg>${validation.filter(v => v.match).length} / ${validation.length} MATCH</span></div>
        <div class="table-wrap">
          <table class="table audit-table">
            <thead><tr><th>Metric</th><th class="num">SQL</th><th class="num">Pandas</th><th class="num">Delta</th><th>Status</th></tr></thead>
            <tbody>${validation.map(v => `<tr>
              <td class="strong">${v.label}</td>
              <td class="num val">${formatValidationValue(v)}</td>
              <td class="num val">${formatValidationPandas(v)}</td>
              <td class="num val">${fmtDecimals(Math.abs(Number(v.sql) - Number(v.pandas)), 4)}</td>
              <td><span class="match-pill"><svg class="icon"><use href="#i-check"/></svg>${v.match ? "MATCH" : "CHECK"}</span></td>
            </tr>`).join("")}</tbody>
          </table>
        </div>
        <div class="card-foot"><span>ATOL = 0.0005 · REVENUE / PROFIT / AOV / RATING</span><span class="right">SQLITE ${fmtInt(meta.row_count)} ROWS</span></div>
      </article>

      <article class="card col-5 reveal" style="--i:2">
        <div class="card-head"><div><h3>Quality gates</h3><p>Checks run before any number reaches a chart</p></div><span class="chip lime">${quality.filter(q => q.state === "pass").length} PASS · ${quality.filter(q => q.state !== "pass").length} WARN</span></div>
        <div class="quality-list">${quality.map(q => `<div class="q-row">
          <span class="q-ico ${q.state}"><svg class="icon"><use href="#${q.state === "pass" ? "i-check" : "i-alert"}"/></svg></span>
          <span>${q.label}</span><b>${q.value}</b>
        </div>`).join("")}</div>
        <div class="card-foot"><span>WARNINGS ARE DISCLOSED, NOT HIDDEN</span><span class="right">SEE CAVEATS</span></div>
      </article>

      <article class="card col-12 reveal" style="--i:3">
        <div class="card-head"><div><h3>Method pipeline</h3><p>Every stage is reproducible from the raw file with free tools</p></div><span class="chip">6 STAGES</span></div>
        <div class="pipeline">
          ${pipelineHTML()}
        </div>
        <div class="card-foot"><span>EXCEL → PANDAS → SQLITE → EDA → RFM/K-MEANS → DECISION LAYER</span><span class="right">NO PAID TOOLING</span></div>
      </article>

      <article class="card col-5 reveal" style="--i:4">
        <div class="card-head"><div><h3>Model card</h3><p>How the four segments were produced</p></div><span class="chip iris">K-MEANS</span></div>
        <div class="method-grid">
          <div class="method"><h5>Snapshot</h5><p>Max delivered order date + 1 day. Recency is days since last delivered order.</p></div>
          <div class="method"><h5>Features</h5><p>Recency, frequency, monetary value per <code>Customer_ID</code>.</p></div>
          <div class="method"><h5>Transform</h5><p><code>log1p</code> then <code>StandardScaler</code>; monetary values are heavy-tailed.</p></div>
          <div class="method"><h5>Cluster</h5><p><code>KMeans(k=4, n_init=10, random_state=42)</code> on the scaled matrix.</p></div>
          <div class="method"><h5>Selection</h5><p>Silhouette for k = 2–6. k = 4 chosen for business actionability despite k = 2 fitting tighter.</p></div>
          <div class="method"><h5>Naming</h5><p>Clusters labelled by frequency, monetary value and recency, not by cluster number.</p></div>
        </div>
        <div style="margin-top:10px" id="silhouetteChart"></div>
        <div class="card-foot"><span>SILHOUETTE 0.426 AT k = 4</span><span class="right">SCIKIT-LEARN 1.9.1</span></div>
      </article>

      <article class="card col-7 reveal" style="--i:5">
        <div class="card-head"><div><h3>Segment audit</h3><p>The RFM output, exactly as reported</p></div><span class="chip">4 SEGMENTS</span></div>
        <div class="table-wrap">
          <table class="table">
            <thead><tr><th>Segment</th><th class="num">Customers</th><th class="num">Base</th><th class="num">Revenue</th><th class="num">Rev. share</th><th class="num">Avg recency</th><th class="num">Avg orders</th><th class="num">Avg spend</th></tr></thead>
            <tbody>${SEGMENTS.map(s => `<tr>
              <td class="strong"><span style="display:inline-flex;align-items:center;gap:5px"><span class="seg-dot" style="background:${s.color}"></span>${s.label}</span></td>
              <td class="num">${fmtInt(s.customers)}</td>
              <td class="num">${fmtPct(s.share_customers)}</td>
              <td class="num">${inrCompact(s.revenue)}</td>
              <td class="num strong">${fmtPct(s.share_revenue)}</td>
              <td class="num">${Math.round(s.avg_recency)}d</td>
              <td class="num">${fmtNum(s.avg_frequency, 2)}</td>
              <td class="num">${inrCompact(s.avg_monetary)}</td>
            </tr>`).join("")}</tbody>
          </table>
        </div>
        <div class="card-foot"><span>REPRODUCES REPORT TABLE 5.7</span><span class="right">SILHOUETTE 0.426 · k = 4</span></div>
      </article>

      <article class="card col-7 reveal" style="--i:6">
        <div class="card-head"><div><h3>SQL audit</h3><p>The exact queries behind the six headline metrics</p></div><span class="chip">SQLITE</span></div>
        ${SQL_QUERIES.map(q => `<details class="sql"><summary>${q.label}</summary><div class="code-block">${esc(q.sql)}</div></details>`).join("")}
        <div class="card-foot"><span>QUERIES RUN AGAINST data/amazon_india.db</span><span class="right">PANDAS MIRROR IN pipeline/build_data.py</span></div>
      </article>

      <article class="card col-5 reveal" style="--i:7">
        <div class="card-head"><div><h3>Data dictionary</h3><p>23 source columns + one engineered Zone field</p></div><span class="chip">${DATA_DICTIONARY.length} FIELDS</span></div>
        <div class="table-wrap table-scroll" style="max-height:338px">
          <table class="table">
            <thead><tr><th>Field</th><th>Type</th><th>Use</th></tr></thead>
            <tbody>${DATA_DICTIONARY.map(([f, t, u]) => `<tr><td class="id-cell strong">${f}</td><td>${t}</td><td>${u}</td></tr>`).join("")}</tbody>
          </table>
        </div>
        <div class="card-foot"><span>RAW: 5,000 × 23 · ENGINEERED: ZONE</span><span class="right">SOURCE: GITHUB / SHAKIRSYEED</span></div>
      </article>

      <article class="card col-7 reveal" style="--i:8">
        <div class="card-head"><div><h3>Caveats & limits</h3><p>What this dashboard cannot claim</p></div><span class="chip amber">READ BEFORE CITING</span></div>
        <div class="limits">${CAVEATS.map(c => `<div class="limit-row"><svg class="icon"><use href="#i-alert"/></svg><span>${c}</span></div>`).join("")}</div>
        <div class="card-foot"><span>SIMULATED DATA · OBSERVATIONAL · NOT CAUSAL</span><span class="right">SEE REPORT §8.1</span></div>
      </article>

      <article class="card col-5 reveal" style="--i:9">
        <div class="card-head"><div><h3>Reproduce it</h3><p>The whole model rebuilds from the CSV</p></div><span class="chip good">OFFLINE</span></div>
        <div class="code-block"><span class="cm"># 1 · install Python dependencies</span>
python -m pip install pandas numpy scikit-learn

<span class="cm"># 2 · validate, build SQLite, RFM + K-Means</span>
python pipeline/build_data.py

<span class="cm"># 3 · open the dashboard</span>
<span class="str">index.html</span></div>
        <div class="action-note" style="margin-top:10px"><b>No build step.</b> The dashboard is plain HTML/CSS/JS. The generated <code>assets/data.js</code> is the only data contract. Power BI remains the report's original presentation layer; this app is the interactive companion.</div>
        <div class="team-strip" style="margin-top:12px;border-top:1px solid var(--line);padding-top:10px">
          <div class="team-list">${META.team.map(t => `<div class="team-member"><b>${t.name}</b><small>${t.roll}</small></div>`).join("")}</div>
        </div>
        <div class="card-foot"><span>${META.institute}</span><span class="right">GUIDE · ${META.guide.split("·")[0].trim()}</span></div>
      </article>
    </div>
  </section>`;

  renderSilhouette(document.getElementById("silhouetteChart"));
  bindTips(view());
  attachCardGlow(view());
}

/* ============================================================
   06B · IMPORTED DATA TRUST
   ============================================================ */
function renderImportedTrust() {
  const imp = DATA.import || {};
  const audit = DATA.validation || [];
  const quality = DATA.quality || [];
  const mapping = imp.mapping || [];
  const fixes = imp.fixes || [];
  const warnings = imp.warnings || [];
  const rejected = imp.rejectedSample || [];
  const k4 = (DATA.silhouette || []).find(s => s.k === 4)?.score || 0;
  const repeat = SEG_BY_KEY.repeat || { customers: 0, share_customers: 0, share_revenue: 0 };
  const pass = quality.filter(q => q.state === "pass").length;
  const mapped = mapping.filter(x => x.header).length;
  const sourceRows = imp.rowsRead || META.raw_rows || META.row_count;
  const importedDate = META.imported_at ? fmtDateLong(META.imported_at.slice(0, 10)) : META.generated;

  const actions = `<button class="btn" data-action="copy-method"><svg class="icon"><use href="#i-copy"/></svg><span>Copy method</span></button>
    <button class="btn" data-action="download-validation"><svg class="icon"><use href="#i-download"/></svg><span>Validation JSON</span></button>
    <button class="btn btn-primary" data-action="export-powerbi"><svg class="icon"><use href="#i-download"/></svg><span>Power BI kit</span></button>`;

  view().innerHTML = `<section class="page">
    ${pageHead({
      idx: "06", section: "Import / Validation & provenance", title: "Data Trust",
      sub: `Yeh dashboard <b>${esc(META.file_name || META.dataset)}</b> file se chal raha hai. File browser me validate aur clean hui, phir RFM/K-Means dobara bana. Yahan har badlaav dikhaya gaya hai.`,
      actions, meta: `${fmtInt(META.row_count)} rows<i></i>${fmtInt(META.column_count)} source columns<i></i>imported ${importedDate}`
    })}

    <div class="kpi-grid">
      ${kpi({ hero: true, label: "Import audit", icon: "i-shield", val: `${pass}<span class="unit">/ ${quality.length}</span>`, sub: `Checks passed before any number reached a chart`, meter: ring(quality.length ? pass / quality.length * 100 : 0, "#6D5AE6"), badge: "BROWSER VALIDATED" })}
      ${kpi({ label: "Rows kept", icon: "i-database", val: fmtInt(META.row_count), sub: `${fmtInt(sourceRows)} read <span class="dot-sep"></span> ${fmtInt(imp.rejectedCount || 0)} rejected`, spark: sparkSVG(monthlySeries(ORDERS, ORDERS.filter(o => o.status === "Delivered")).map(x => x.orders), "#00BFA8"), badge: "CLEANED DATASET" })}
      ${kpi({ label: "Columns mapped", icon: "i-layers", val: `${mapped}<span class="unit">/ ${fmtInt(META.column_count)}</span>`, sub: `Flexible aliases matched your headers`, meter: ring(META.column_count ? mapped / META.column_count * 100 : 0, "#6D5AE6"), badge: "SOURCE → MODEL" })}
      ${kpi({ label: "Delivered customers", icon: "i-users", val: fmtInt(RFM.length), sub: `${fmtInt(META.customers)} unique IDs <span class="dot-sep"></span> ${fmtPct(META.customers ? RFM.length / META.customers * 100 : 0)} buy successfully`, meter: ring(META.customers ? RFM.length / META.customers * 100 : 0, "#6D5AE6"), badge: "RFM BASE" })}
      ${kpi({ label: "K-Means fit", icon: "i-cpu", val: fmtNum(k4, 3), sub: `Silhouette at k = 4 <span class="dot-sep"></span> ${esc(imp.method || "seeded K-Means")}`, spark: sparkSVG((DATA.silhouette || []).map(s => s.score), "#E8A100"), badge: "k = 2–6 COMPARED" })}
      ${kpi({ label: "Repeat buyers", icon: "i-refresh", val: fmtInt(repeat.customers), sub: `${fmtPct(repeat.share_customers)} of base <span class="dot-sep"></span> ${fmtPct(repeat.share_revenue)} of revenue`, meter: ring(repeat.share_customers, "#E8548E"), badge: "ONLY TRUE LOYALTY CELL" })}
    </div>

    <div class="grid">
      <article class="card col-7 reveal" style="--i:1">
        <div class="card-head"><div><h3>Import reconciliation</h3><p>Raw file checked against the cleaned model</p></div><span class="match-pill"><svg class="icon"><use href="#i-check"/></svg>${audit.filter(v => v.match).length} / ${audit.length} OK</span></div>
        <div class="table-wrap">
          <table class="table audit-table">
            <thead><tr><th>Check</th><th class="num">File</th><th class="num">Model</th><th class="num">Delta</th><th>Status</th></tr></thead>
            <tbody>${audit.map(v => `<tr>
              <td class="strong">${v.label}</td>
              <td class="num val">${formatValidationValue(v)}</td>
              <td class="num val">${formatValidationPandas(v)}</td>
              <td class="num val">${formatValidationDelta(v)}</td>
              <td><span class="match-pill"><svg class="icon"><use href="#${v.match ? "i-check" : "i-alert"}"/></svg>${v.match ? "OK" : "CHECK"}</span></td>
            </tr>`).join("")}</tbody>
          </table>
        </div>
        <div class="card-foot"><span>REVENUE = PRICE × QTY · PROFIT = REVENUE − COGS</span><span class="right">${fmtInt(META.row_count)} CLEAN ROWS</span></div>
      </article>

      <article class="card col-5 reveal" style="--i:2">
        <div class="card-head"><div><h3>Cleaning report</h3><p>Checks run before any number reaches a chart</p></div><span class="chip lime">${pass} PASS · ${quality.length - pass} WARN</span></div>
        <div class="quality-list">${quality.map(q => `<div class="q-row">
          <span class="q-ico ${q.state}"><svg class="icon"><use href="#${q.state === "pass" ? "i-check" : "i-alert"}"/></svg></span>
          <span>${q.label}</span><b>${q.value}</b>
        </div>`).join("")}</div>
        <div class="card-foot"><span>WARNINGS ARE DISCLOSED, NOT HIDDEN</span><span class="right">AUTO-CLEANED</span></div>
      </article>

      <article class="card col-7 reveal" style="--i:3">
        <div class="card-head"><div><h3>Auto-fixes applied</h3><p>Every change made before the dashboard rebuilt</p></div><span class="chip amber">${fixes.length} FIX GROUPS</span></div>
        ${fixes.length ? `<div class="import-audit-grid">${fixes.map(f => `<div class="import-audit-item">
          <span class="import-audit-count">${fmtInt(f.count)}</span>
          <div><b>${esc(f.title)}</b><small>${esc(f.detail)}</small></div>
        </div>`).join("")}</div>` : `<div class="panel-note" style="padding:18px 0">Koi automatic change nahi chahiye tha. Saari values pehle se clean thin.</div>`}
        <div class="card-foot"><span>TRANSPARENT, NOT MAGIC</span><span class="right">REVIEW BEFORE CITING</span></div>
      </article>

      <article class="card col-5 reveal" style="--i:4">
        <div class="card-head"><div><h3>Column mapping</h3><p>Your headers → model fields</p></div><span class="chip">${mapped} MAPPED</span></div>
        <div class="table-wrap table-scroll" style="max-height:360px">
          <table class="table">
            <thead><tr><th>Model field</th><th>Your column</th><th>Status</th></tr></thead>
            <tbody>${mapping.map(x => `<tr>
              <td class="strong">${esc(x.label)}${x.required ? " *" : ""}</td>
              <td class="id-cell">${esc(x.header || "—")}</td>
              <td><span class="mini-status ${x.header ? "ok" : x.required ? "warn" : ""}">${x.derived ? "DERIVED" : x.header ? (x.required ? "REQUIRED" : "MAPPED") : "NOT SUPPLIED"}</span></td>
            </tr>`).join("")}</tbody>
          </table>
        </div>
        <div class="card-foot"><span>* REQUIRED FIELD</span><span class="right">ALIASES + FUZZY MATCH</span></div>
      </article>

      <article class="card col-5 reveal" style="--i:5">
        <div class="card-head"><div><h3>Model card</h3><p>How the four segments were rebuilt</p></div><span class="chip iris">K-MEANS</span></div>
        <div class="method-grid">
          <div class="method"><h5>Snapshot</h5><p>Max delivered order date + 1 day. Recency = days since last delivered order.</p></div>
          <div class="method"><h5>Features</h5><p>Recency, frequency, monetary value per customer identifier.</p></div>
          <div class="method"><h5>Transform</h5><p><code>log1p</code> then z-score. Monetary values are heavy-tailed.</p></div>
          <div class="method"><h5>Cluster</h5><p>Seeded K-Means, k = 4, sample of up to 2,200 customers assigned to all.</p></div>
          <div class="method"><h5>Selection</h5><p>Silhouette compared for k = 2–6. k = 4 kept for actionability.</p></div>
          <div class="method"><h5>Naming</h5><p>Clusters labelled by frequency, monetary value and recency.</p></div>
        </div>
        <div style="margin-top:10px" id="silhouetteChart"></div>
        <div class="card-foot"><span>SILHOUETTE ${fmtNum(k4, 3)} AT k = 4</span><span class="right">SEEDED K-MEANS</span></div>
      </article>

      <article class="card col-7 reveal" style="--i:6">
        <div class="card-head"><div><h3>Segment audit</h3><p>RFM output rebuilt from your file</p></div><span class="chip">4 SEGMENTS</span></div>
        <div class="table-wrap">
          <table class="table">
            <thead><tr><th>Segment</th><th class="num">Customers</th><th class="num">Base</th><th class="num">Revenue</th><th class="num">Rev. share</th><th class="num">Avg recency</th><th class="num">Avg orders</th><th class="num">Avg spend</th></tr></thead>
            <tbody>${SEGMENTS.map(s => `<tr>
              <td class="strong"><span style="display:inline-flex;align-items:center;gap:5px"><span class="seg-dot" style="background:${s.color}"></span>${s.label}</span></td>
              <td class="num">${fmtInt(s.customers)}</td>
              <td class="num">${fmtPct(s.share_customers)}</td>
              <td class="num">${inrCompact(s.revenue)}</td>
              <td class="num strong">${fmtPct(s.share_revenue)}</td>
              <td class="num">${Math.round(s.avg_recency)}d</td>
              <td class="num">${fmtNum(s.avg_frequency, 2)}</td>
              <td class="num">${inrCompact(s.avg_monetary)}</td>
            </tr>`).join("")}</tbody>
          </table>
        </div>
        <div class="card-foot"><span>RECOMPUTED IN YOUR BROWSER</span><span class="right">SILHOUETTE ${fmtNum(k4, 3)} · k = 4</span></div>
      </article>

      <article class="card col-12 reveal" style="--i:7">
        <div class="card-head"><div><h3>Import pipeline</h3><p>Raw file → live dashboard, no server</p></div><span class="chip">6 STAGES</span></div>
        <div class="pipeline">${importPipelineHTML(imp)}</div>
        <div class="card-foot"><span>READ → MAP → VALIDATE → CLEAN → RFM/K-MEANS → DASHBOARD</span><span class="right">NO UPLOAD</span></div>
      </article>

      <article class="card col-7 reveal" style="--i:8">
        <div class="card-head"><div><h3>Warnings & limits</h3><p>What this import cannot claim</p></div><span class="chip amber">READ BEFORE CITING</span></div>
        <div class="limits">${warnings.length ? warnings.map(w => `<div class="limit-row"><svg class="icon"><use href="#i-alert"/></svg><span><b>${esc(w.title)}</b> — ${esc(w.detail)}</span></div>`).join("") : `<div class="limit-row"><svg class="icon"><use href="#i-check"/></svg><span>Koi warning nahi. File ne saare optional fields match kiye.</span></div>`}</div>
        <div class="card-foot"><span>IMPORTED DATA · OBSERVATIONAL · NOT CAUSAL</span><span class="right">SESSION ONLY</span></div>
      </article>

      <article class="card col-5 reveal" style="--i:9">
        <div class="card-head"><div><h3>Power BI & session</h3><p>Export the model, or go back to demo</p></div><span class="chip good">OFFLINE</span></div>
        <div class="action-note"><b>Imported file:</b> ${esc(META.file_name || META.dataset)}. Fetch the <b>Power BI kit</b> — Orders, Customers, Calendar, DAX measures aur Power Query included. Reload ya restore se demo wapas aa jayega.</div>
        <div class="stat-line" style="margin-top:10px"><span>Rows kept</span><b>${fmtInt(META.row_count)}</b></div>
        <div class="stat-line"><span>Rows rejected</span><b>${fmtInt(imp.rejectedCount || 0)}</b></div>
        <div class="stat-line"><span>Auto-fixes applied</span><b>${fmtInt(fixes.reduce((a, f) => a + f.count, 0))}</b></div>
        <div class="stat-line"><span>Source columns</span><b>${fmtInt(META.column_count)}</b></div>
        <div class="msg-actions" style="margin-top:14px">
          <button class="btn btn-sm btn-primary" data-action="export-powerbi"><svg class="icon"><use href="#i-download"/></svg>Power BI kit</button>
          <button class="btn btn-sm" data-action="restore-demo"><svg class="icon"><use href="#i-refresh"/></svg>Restore demo</button>
        </div>
        <div class="card-foot"><span>RELOAD RESTORES THE DEMO</span><span class="right">NO PERSISTENCE</span></div>
      </article>

      ${rejected.length ? `<article class="card col-12 reveal" style="--i:10">
        <div class="card-head"><div><h3>Rejected rows</h3><p>Rows that could not be used, with the reason</p></div><span class="chip amber">${fmtInt(imp.rejectedCount || rejected.length)} ROWS</span></div>
        <div class="table-wrap table-scroll" style="max-height:300px">
          <table class="table">
            <thead><tr><th class="num">Row</th><th>Reason</th><th>First values</th></tr></thead>
            <tbody>${rejected.slice(0, 12).map(r => `<tr>
              <td class="num">${fmtInt(r.row)}</td>
              <td class="strong">${esc(r.reason)}</td>
              <td class="id-cell">${esc((r.values || []).slice(0, 5).join(" · "))}</td>
            </tr>`).join("")}</tbody>
          </table>
        </div>
        <div class="card-foot"><span>DOWNLOAD THE FULL ISSUES CSV TO FIX THE SOURCE</span><span class="right"><button class="text-btn" data-action="import-issues">DOWNLOAD ISSUES CSV</button></span></div>
      </article>` : ""}
    </div>
  </section>`;

  renderSilhouette(document.getElementById("silhouetteChart"));
  bindTips(view());
  attachCardGlow(view());
}

function formatValidationDelta(v) {
  const delta = Math.abs(Number(v.sql) - Number(v.pandas));
  if (v.format === "int") return fmtInt(delta);
  if (v.format === "num") return fmtNum(delta, 3);
  if (v.format === "pct") return fmtPct(delta);
  return `₹${fmtDecimals(delta, 2)}`;
}

function importPipelineHTML(imp) {
  const steps = [
    { icon: "i-upload", title: "Read file", text: `${fmtInt(imp.rowsRead || 0)} rows · ${fmtInt(imp.sourceColumns || 0)} columns · ${esc(imp.delimiter || "CSV")} separated.` },
    { icon: "i-layers", title: "Map columns", text: `${(imp.mapping || []).filter(m => m.header).length} fields matched by exact name or alias.` },
    { icon: "i-check", title: "Validate", text: `${(imp.blocking || []).length} blocking issues · ${fmtInt(imp.rejectedCount || 0)} rejected rows.` },
    { icon: "i-refresh", title: "Auto-clean", text: `${(imp.fixes || []).length} fix groups · dates, money, duplicates, missing fields.` },
    { icon: "i-cpu", title: "RFM + K-Means", text: `${fmtInt(RFM.length)} delivered customers · k = 4 · seeded K-Means.` },
    { icon: "i-target", title: "Rebuild", text: "All six pages, filters, charts and exports use the cleaned file." }
  ];
  return steps.map((s, i) => `<div class="pipe-step">
    <div class="pipe-num">0${i + 1}</div>
    <svg class="icon"><use href="#${s.icon}"/></svg>
    <b>${s.title}</b><small>${s.text}</small>
  </div>`).join("");
}

function formatValidationValue(v) {
  if (v.format === "int" || v.key === "total_orders" || v.key === "delivered_orders") return fmtInt(v.sql);
  if (v.format === "num" || v.key === "avg_rating") return fmtNum(v.sql, 3);
  if (v.format === "pct") return fmtPct(v.sql);
  return `₹${fmtDecimals(v.sql, 2)}`;
}
function formatValidationPandas(v) {
  if (v.format === "int" || v.key === "total_orders" || v.key === "delivered_orders") return fmtInt(v.pandas);
  if (v.format === "num" || v.key === "avg_rating") return fmtNum(v.pandas, 3);
  if (v.format === "pct") return fmtPct(v.pandas);
  return `₹${fmtDecimals(v.pandas, 2)}`;
}

function pipelineHTML() {
  const steps = [
    { icon: "i-database", title: "Excel profile", text: "5,000 × 23 loaded; duplicate, missing, range and arithmetic checks." },
    { icon: "i-layers", title: "Pandas prep", text: "Typed dates, margin checks, Zone engineered from State, clean export." },
    { icon: "i-packages", title: "SQLite build", text: "orders, products and states tables; primary keys and indexes." },
    { icon: "i-check", title: "Cross-validation", text: "Six headline metrics recomputed in SQL and Pandas, delta < 0.0005." },
    { icon: "i-cpu", title: "RFM + K-Means", text: "log1p + StandardScaler, silhouette k=2–6, k=4 selected." },
    { icon: "i-target", title: "Decision layer", text: "Power BI report and this offline command center." }
  ];
  return steps.map((s, i) => `<div class="pipe-step">
    <div class="pipe-num">0${i + 1}</div>
    <svg class="icon"><use href="#${s.icon === "i-packages" ? "i-package" : s.icon}"/></svg>
    <b>${s.title}</b><small>${s.text}</small>
  </div>`).join("");
}

const SQL_QUERIES = [
  { label: "Total orders", sql: "SELECT COUNT(*) FROM orders;" },
  { label: "Delivered orders", sql: "SELECT COUNT(*) FROM orders\nWHERE Order_Status = 'Delivered';" },
  { label: "Delivered revenue", sql: "SELECT ROUND(SUM(Revenue), 2)\nFROM orders\nWHERE Order_Status = 'Delivered';" },
  { label: "Delivered profit", sql: "SELECT ROUND(SUM(Profit), 2)\nFROM orders\nWHERE Order_Status = 'Delivered';" },
  { label: "Average order value", sql: "SELECT ROUND(AVG(Revenue), 2)\nFROM orders\nWHERE Order_Status = 'Delivered';" },
  { label: "Average rating", sql: "SELECT ROUND(AVG(Rating), 3)\nFROM orders\nWHERE Order_Status = 'Delivered';" }
];

const DATA_DICTIONARY = [
  ["Order_ID", "text", "Unique order key"],
  ["Order_Date", "date", "Transaction date"],
  ["Month", "text", "Month name"],
  ["Quarter", "text", "Quarter label"],
  ["Year", "int", "Calendar year"],
  ["Customer_ID", "text", "Customer key · reused warning"],
  ["Customer_Name", "text", "Excluded from analysis"],
  ["State", "text", "Delivery state"],
  ["City_Tier", "text", "Tier-1/2/3"],
  ["Category", "text", "Six product groups"],
  ["Product_Name", "text", "57 products"],
  ["MRP", "real", "List price"],
  ["Discount_Pct", "int", "2–50%"],
  ["Sale_Price", "real", "Price after discount"],
  ["Quantity", "int", "Units per order"],
  ["Revenue", "real", "Sale price × qty"],
  ["COGS", "real", "Cost of goods"],
  ["Profit", "real", "Revenue − COGS"],
  ["Profit_Margin", "real", "Profit / revenue"],
  ["Payment_Mode", "text", "Six modes"],
  ["Order_Status", "text", "Delivered/Returned/Cancelled"],
  ["Channel", "text", "Mobile App / Website"],
  ["Rating", "real", "2.5–5.0"],
  ["Zone", "text", "Engineered from State"]
];

const CAVEATS = [
  "<b>Simulated data.</b> The dataset is described by its author as simulated. Findings characterise this file, not Amazon India's real business.",
  "<b>Small, short window.</b> 5,000 orders over 27 months; 2024 has only Q1, so complete-period comparisons end in 2023.",
  "<b>Customer IDs are reused.</b> 259 identifiers occur with different names. Repeat rate and RFM segments are directional, not definitive.",
  "<b>Ratings on failed orders.</b> Ratings exist for returned and cancelled orders; delivery-only views exclude them.",
  "<b>No funnel or reason data.</b> There is no traffic, delivery-time, cost-to-serve or return-reason field, so conversion and root causes cannot be measured.",
  "<b>Correlation is not causation.</b> Discount, quantity, return and rating relationships are observational; controlled tests are required.",
  "<b>No real-time or shared workspace.</b> The Power BI report is desktop-only and this dashboard reads a static generated data file."
];
