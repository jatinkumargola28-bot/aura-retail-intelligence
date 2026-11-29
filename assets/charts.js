/* ============================================================
   AURA · hand-built SVG chart library (no external dependencies)
   ============================================================ */

function chartWidth(el, fallback = 640) {
  return Math.max(260, Math.floor(el.clientWidth || fallback));
}
function niceMax(v) {
  if (!v || v <= 0) return 1;
  const pow = Math.pow(10, Math.floor(Math.log10(v)));
  const n = v / pow;
  const mult = n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10;
  return mult * pow;
}
function smoothPath(points, tension = 0.2) {
  if (points.length < 2) return points.length ? `M${points[0][0]},${points[0][1]}` : "";
  let d = `M${points[0][0].toFixed(2)},${points[0][1].toFixed(2)}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i - 1] || points[i];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[i + 2] || p2;
    const c1x = p1[0] + (p2[0] - p0[0]) * tension;
    const c1y = p1[1] + (p2[1] - p0[1]) * tension;
    const c2x = p2[0] - (p3[0] - p1[0]) * tension;
    const c2y = p2[1] - (p3[1] - p1[1]) * tension;
    d += ` C${c1x.toFixed(2)},${c1y.toFixed(2)} ${c2x.toFixed(2)},${c2y.toFixed(2)} ${p2[0].toFixed(2)},${p2[1].toFixed(2)}`;
  }
  return d;
}
const chartAxisMoney = v => {
  const p = moneyParts(v);
  return p.value + (p.unit ? " " + p.unit : "");
};

/* ---------------- revenue / profit trajectory ---------------- */
function renderTrajectory(container, m) {
  const source = state.chartGrain === "quarter" ? m.quarterly : m.monthly;
  if (!source.length) { container.innerHTML = emptyChart("No orders in this scope."); return; }
  const metric = state.chartMetric; // revenue | profit
  const w = chartWidth(container, 720);
  const h = 252;
  const pad = { l: 48, r: 38, t: 16, b: 27 };
  const plotW = w - pad.l - pad.r;
  const plotH = h - pad.t - pad.b;
  const values = source.map(d => d[metric]);
  const maxV = niceMax(Math.max(...values) * 1.12);
  const orders = source.map(d => d.orders);
  const maxO = niceMax(Math.max(...orders) * 1.25);
  const baseY = pad.t + plotH;
  const step = plotW / Math.max(1, source.length - 1);
  const xAt = i => pad.l + (source.length === 1 ? plotW / 2 : i * step);
  const yAt = v => pad.t + plotH - (v / maxV) * plotH;
  const yOrders = v => pad.t + plotH - (v / maxO) * plotH;
  const color = metric === "revenue" ? "#A8DC00" : "#6D5AE6";
  const color2 = metric === "revenue" ? "#6D5AE6" : "#A8DC00";
  const points = source.map((d, i) => [xAt(i), yAt(d[metric])]);
  const line = smoothPath(points);
  const area = `${line} L${points[points.length - 1][0].toFixed(2)},${baseY} L${points[0][0].toFixed(2)},${baseY} Z`;
  const gid = "traj" + (++chartSeq);
  const barW = Math.max(3, Math.min(14, plotW / source.length * 0.42));

  let svg = `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="${metric} trajectory chart">`;
  svg += `<defs>
    <linearGradient id="${gid}" x1="0" x2="0" y1="0" y2="1">
      <stop offset="0" stop-color="${color}" stop-opacity=".3"/>
      <stop offset="1" stop-color="${color}" stop-opacity="0"/>
    </linearGradient>
  </defs>`;

  // Q4 season shading
  if (state.chartGrain === "month") {
    const runs = [];
    source.forEach((d, i) => {
      const mo = Number(d.key.slice(5, 7));
      if (mo >= 10) {
        if (!runs.length || runs[runs.length - 1].end !== i - 1) runs.push({ start: i, end: i });
        else runs[runs.length - 1].end = i;
      }
    });
    for (const r of runs) {
      const x1 = xAt(r.start) - step / 2;
      const x2 = xAt(r.end) + step / 2;
      svg += `<rect x="${x1.toFixed(1)}" y="${pad.t}" width="${Math.max(4, x2 - x1).toFixed(1)}" height="${plotH}" fill="rgba(156,140,255,.045)"/>`;
    }
  }

  // grid + y labels
  const ticks = 4;
  for (let i = 0; i <= ticks; i++) {
    const y = pad.t + (plotH / ticks) * i;
    const val = maxV * (1 - i / ticks);
    svg += `<line class="grid-line" x1="${pad.l}" y1="${y}" x2="${w - pad.r}" y2="${y}"/>`;
    svg += `<text x="${pad.l - 8}" y="${y + 3}" text-anchor="end">${i === ticks ? "0" : chartAxisMoney(val)}</text>`;
  }
  svg += `<text class="axis-title" x="${pad.l - 8}" y="${pad.t - 5}" text-anchor="end">${metric === "revenue" ? "REVENUE" : "PROFIT"}</text>`;
  svg += `<text class="axis-title" x="${w - pad.r + 6}" y="${pad.t - 5}">ORDERS</text>`;

  // order bars (back layer)
  source.forEach((d, i) => {
    const bh = (d.orders / maxO) * plotH;
    svg += `<rect class="bar" x="${(xAt(i) - barW / 2).toFixed(1)}" y="${(baseY - bh).toFixed(1)}" width="${barW.toFixed(1)}" height="${Math.max(0, bh).toFixed(1)}" rx="2" fill="rgba(18,24,38,.09)"/>`;
  });

  svg += `<path d="${area}" fill="url(#${gid})"/>`;
  svg += `<path d="${line}" fill="none" stroke="${color}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" pathLength="1" stroke-dasharray="1" stroke-dashoffset="1" style="animation:draw 1.2s var(--ease) forwards"/>`;

  // point markers every nth
  const mod = Math.max(1, Math.ceil(source.length / 12));
  source.forEach((d, i) => {
    if (i % mod === 0 || i === source.length - 1) {
      svg += `<circle cx="${xAt(i).toFixed(1)}" cy="${yAt(d[metric]).toFixed(1)}" r="2" fill="${color}" opacity=".7"/>`;
    }
  });

  // x labels
  const labelStep = Math.ceil(source.length / 8);
  source.forEach((d, i) => {
    if (i % labelStep === 0 || i === source.length - 1) {
      svg += `<text x="${xAt(i).toFixed(1)}" y="${h - 7}" text-anchor="middle">${d.label}</text>`;
    }
  });

  // peak annotation
  if (source.length > 4 && state.chartGrain === "month") {
    const peakIdx = values.indexOf(Math.max(...values));
    const px = xAt(peakIdx);
    const py = yAt(values[peakIdx]);
    svg += `<line class="marker-line" x1="${px}" y1="${py}" x2="${px}" y2="${pad.t + 2}"/>`;
    svg += `<circle cx="${px}" cy="${py}" r="3.4" fill="${color}" stroke="#ffffff" stroke-width="2"/>`;
    const labelX = clamp(px, pad.l + 48, w - pad.r - 48);
    svg += `<text class="marker-label" x="${labelX}" y="${pad.t + 10}" text-anchor="middle">PEAK ${shortMoney(values[peakIdx])} · ${dLabel(source[peakIdx].label)}</text>`;
  }

  svg += `<g id="trajHover"></g>`;
  svg += `<rect x="${pad.l}" y="${pad.t}" width="${plotW}" height="${plotH}" fill="transparent" style="cursor:crosshair" id="trajHit"/>`;
  svg += `</svg>`;
  container.innerHTML = svg;

  const svgEl = container.querySelector("svg");
  const hit = container.querySelector("#trajHit");
  const hover = container.querySelector("#trajHover");
  const onMove = ev => {
    const r = svgEl.getBoundingClientRect();
    const x = (ev.clientX - r.left) * (w / r.width);
    let idx = Math.round((x - pad.l) / (step || 1));
    idx = clamp(idx, 0, source.length - 1);
    const d = source[idx];
    const px = xAt(idx), py = yAt(d[metric]);
    hover.innerHTML = `<line class="hover-line" x1="${px}" y1="${pad.t}" x2="${px}" y2="${baseY}"/>
      <circle class="crosshair-dot" cx="${px}" cy="${py}" r="4"/>`;
    showTip(tipRows(d.long || d.label, [
      ["Delivered revenue", inrCompact(d.revenue)],
      ["Profit", inrCompact(d.profit)],
      ["Delivered orders", fmtInt(d.orders)],
      ["Avg order value", fmtMoney(d.aov)]
    ]), ev.clientX, ev.clientY);
  };
  hit.addEventListener("mousemove", onMove);
  hit.addEventListener("mouseleave", () => { hideTip(); hover.innerHTML = ""; });
}
function dLabel(label) { return String(label).toUpperCase(); }

/* ---------------- donut ---------------- */
function renderDonut(container, items, centerTop, centerBottom) {
  const total = sum(items, i => i.value);
  if (!total) { container.innerHTML = emptyChart("No order value in this scope."); return; }
  const w = 180, h = 184, cx = 90, cy = 92, r = 60;
  const C = 2 * Math.PI * r;
  let offset = 0;
  let svg = `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="Outcome split">`;
  svg += `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="rgba(18,24,38,.08)" stroke-width="16"/>`;
  items.forEach((item, i) => {
    const len = (item.value / total) * C;
    const gap = 3.5;
    svg += `<circle class="arc" data-idx="${i}" cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${item.color}" stroke-width="16" stroke-dasharray="${Math.max(0.5, len - gap).toFixed(2)} ${(C - Math.max(0.5, len - gap)).toFixed(2)}" stroke-dashoffset="${(-offset).toFixed(2)}" stroke-linecap="round" transform="rotate(-90 ${cx} ${cy})" style="transition:stroke-width .18s;cursor:pointer">`;
    svg += `<title>${esc(item.label)}</title></circle>`;
    offset += len;
  });
  svg += `<text x="${cx}" y="${cy - 4}" text-anchor="middle" style="font-family:var(--display);font-size:17px;font-weight:600;fill:var(--text);letter-spacing:-.03em">${centerTop}</text>`;
  svg += `<text x="${cx}" y="${cy + 11}" text-anchor="middle" style="font-family:var(--mono);font-size:7px;fill:var(--dim);letter-spacing:.1em;text-transform:uppercase">${centerBottom}</text>`;
  svg += `</svg>`;

  const legend = items.map(i => `
    <div class="donut-row" data-donut="${i.key}">
      <span class="legend-dot" style="background:${i.color}"></span>
      <span class="donut-name">${i.label}</span>
      <span class="donut-value">${inrCompact(i.value)}</span>
      <span class="donut-share">${fmtPct(pctOf(i.value, total), 1)}</span>
    </div>`).join("");
  container.innerHTML = `<div class="donut-flex"><div class="donut-svg">${svg}</div><div class="donut-legend">${legend}</div></div>`;

  container.querySelectorAll(".arc").forEach(arc => {
    arc.addEventListener("mousemove", ev => {
      const item = items[Number(arc.dataset.idx)];
      arc.setAttribute("stroke-width", "19");
      showTip(`<div class="tt-title">${esc(item.label)}</div><div class="tt-row"><span>Order value</span><b>${fmtMoney(item.value)}</b></div><div class="tt-row"><span>Share</span><b>${fmtPct(pctOf(item.value, total), 2)}</b></div><div class="tt-row"><span>Orders</span><b>${fmtInt(item.orders)}</b></div>`, ev.clientX, ev.clientY);
    });
    arc.addEventListener("mouseleave", () => { arc.setAttribute("stroke-width", "16"); hideTip(); });
  });
}

/* ---------------- seasonality heatmap ---------------- */
function renderHeatmap(container, m) {
  const metric = state.heatMetric;
  const map = new Map(m.monthly.map(x => [x.key, x]));
  const years = ["2022", "2023", "2024"];
  const vals = m.monthly.map(x => x[metric]);
  const max = Math.max(1, ...vals);
  let html = `<div class="heat">`;
  html += `<div></div>` + MONTH_SHORT.map(mo => `<div class="heat-month">${mo}</div>`).join("");
  for (const y of years) {
    html += `<div class="heat-year">${y}</div>`;
    for (let mo = 1; mo <= 12; mo++) {
      const key = `${y}-${String(mo).padStart(2, "0")}`;
      const d = map.get(key);
      if (!d) { html += `<div class="heat-cell" style="background:rgba(18,24,38,.035);border-style:dashed;opacity:.5"></div>`; continue; }
      const v = d[metric];
      const t = v / max;
      html += `<div class="heat-cell" style="background:${heatColor(t)}" data-month="${key}" data-tip-title="${d.long}" data-tip="${metric === "revenue" ? "Delivered revenue: " + fmtMoney(d.revenue) : "Delivered orders: " + fmtInt(d.orders)}<br>Profit: ${fmtMoney(d.profit)}<br>AOV: ${fmtMoney(d.aov)}"></div>`;
    }
  }
  html += `</div>`;
  html += `<div class="heat-scale"><span>Low</span>${[0.1, 0.25, 0.45, 0.65, 0.85].map(t => `<i style="background:${heatColor(t)}"></i>`).join("")}<span>High</span><span style="margin-left:auto">${metric === "revenue" ? "delivered revenue" : "delivered orders"}</span></div>`;
  container.innerHTML = html;
  bindTips(container);
}

/* ---------------- quarter bars ---------------- */
function renderQuarterBars(container, m) {
  if (!m.quarterly.length) { container.innerHTML = emptyChart("No quarterly data."); return; }
  const w = chartWidth(container, 420), h = 200;
  const pad = { l: 42, r: 12, t: 18, b: 30 };
  const plotW = w - pad.l - pad.r, plotH = h - pad.t - pad.b;
  const max = niceMax(Math.max(...m.quarterly.map(q => q.revenue)) * 1.12);
  const gap = plotW / m.quarterly.length;
  const barW = Math.min(28, gap * 0.52);
  let svg = `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="Quarterly revenue">`;
  for (let i = 0; i <= 4; i++) {
    const y = pad.t + plotH / 4 * i;
    svg += `<line class="grid-line" x1="${pad.l}" y1="${y}" x2="${w - pad.r}" y2="${y}"/>`;
    svg += `<text x="${pad.l - 7}" y="${y + 3}" text-anchor="end">${chartAxisMoney(max * (1 - i / 4))}</text>`;
  }
  m.quarterly.forEach((q, i) => {
    const bh = (q.revenue / max) * plotH;
    const x = pad.l + gap * i + gap / 2 - barW / 2;
    const isQ4 = q.key.endsWith("Q4");
    svg += `<rect class="qbar" data-i="${i}" x="${x.toFixed(1)}" y="${(pad.t + plotH - bh).toFixed(1)}" width="${barW.toFixed(1)}" height="${Math.max(0, bh).toFixed(1)}" rx="3" fill="${isQ4 ? "#A8DC00" : "rgba(255,255,255,.1)"}" style="cursor:pointer"/>`;
    svg += `<text x="${pad.l + gap * i + gap / 2}" y="${h - 9}" text-anchor="middle" style="${isQ4 ? "fill:#5f8f00" : ""}">${q.label}</text>`;
  });
  svg += `</svg>`;
  container.innerHTML = svg;
  container.querySelectorAll(".qbar").forEach(bar => {
    bar.addEventListener("mousemove", ev => {
      const q = m.quarterly[Number(bar.dataset.i)];
      bar.setAttribute("opacity", ".75");
      showTip(`<div class="tt-title">${q.key.replace("-", " · ")}</div><div class="tt-row"><span>Delivered revenue</span><b>${fmtMoney(q.revenue)}</b></div><div class="tt-row"><span>Profit</span><b>${fmtMoney(q.profit)}</b></div><div class="tt-row"><span>Orders</span><b>${fmtInt(q.orders)}</b></div>`, ev.clientX, ev.clientY);
    });
    bar.addEventListener("mouseleave", () => { bar.removeAttribute("opacity"); hideTip(); });
  });
}

/* ---------------- weekday bars ---------------- */
function renderWeekdays(container, m) {
  const max = Math.max(1, ...m.weekdays.map(d => d.orders));
  const best = m.weekdays.reduce((a, b) => b.orders > a.orders ? b : a, m.weekdays[0]);
  container.innerHTML = `<div class="weekday-list">${m.weekdays.map(d => `
    <div class="weekday-row" data-tip-title="${d.day}" data-tip="${fmtInt(d.orders)} delivered orders · ${fmtPct(d.share)} of volume<br>Revenue: ${fmtMoney(d.revenue)}">
      <span class="wd-name">${d.day}</span>
      <span class="wd-track"><i style="width:${(d.orders / max) * 100}%;background:${d === best ? "#A8DC00" : "rgba(18,24,38,.16)"}"></i></span>
      <span class="wd-val">${fmtInt(d.orders)}</span>
      <span class="wd-share">${fmtPct(d.share)}</span>
    </div>`).join("")}</div>`;
  bindTips(container);
}

/* ---------------- discount band chart ---------------- */
function renderBandChart(container, m) {
  if (!m.bands.length) { container.innerHTML = emptyChart("No discount data."); return; }
  const w = chartWidth(container, 340), h = 188;
  const pad = { l: 30, r: 32, t: 16, b: 27 };
  const plotW = w - pad.l - pad.r, plotH = h - pad.t - pad.b;
  const maxQty = 2.4, minMargin = 34, maxMargin = 42;
  const gap = plotW / m.bands.length;
  const barW = Math.min(24, gap * 0.44);
  const yQty = v => pad.t + plotH - (v / maxQty) * plotH;
  const yMargin = v => pad.t + plotH - ((clamp(v, minMargin, maxMargin) - minMargin) / (maxMargin - minMargin)) * plotH;
  let svg = `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="Discount band performance">`;
  for (let i = 0; i <= 3; i++) {
    const y = pad.t + plotH / 3 * i;
    svg += `<line class="grid-line" x1="${pad.l}" y1="${y}" x2="${w - pad.r}" y2="${y}"/>`;
    svg += `<text x="${pad.l - 5}" y="${y + 3}" text-anchor="end">${(maxQty * (1 - i / 3)).toFixed(1)}×</text>`;
    svg += `<text x="${w - pad.r + 5}" y="${y + 3}" text-anchor="start">${(maxMargin - (maxMargin - minMargin) / 3 * i).toFixed(0)}%</text>`;
  }
  const marginPts = [];
  m.bands.forEach((b, i) => {
    const bh = (b.qty / maxQty) * plotH;
    const x = pad.l + gap * i + gap / 2 - barW / 2;
    svg += `<rect class="band-bar" data-i="${i}" x="${x.toFixed(1)}" y="${(pad.t + plotH - bh).toFixed(1)}" width="${barW.toFixed(1)}" height="${Math.max(0, bh).toFixed(1)}" rx="3" fill="${i === state.discountBand ? "#A8DC00" : "rgba(168,220,0,.25)"}" style="cursor:pointer"/>`;
    svg += `<text x="${pad.l + gap * i + gap / 2}" y="${h - 8}" text-anchor="middle">${b.label}</text>`;
    marginPts.push([pad.l + gap * i + gap / 2, yMargin(b.margin)]);
  });
  svg += `<path d="${smoothPath(marginPts)}" fill="none" stroke="#6D5AE6" stroke-width="1.7" stroke-dasharray="3 3"/>`;
  marginPts.forEach(p => { svg += `<circle cx="${p[0]}" cy="${p[1]}" r="2.5" fill="#6D5AE6" stroke="#ffffff" stroke-width="1.5"/>`; });
  svg += `<text class="axis-title" x="${pad.l}" y="10">AVG QTY</text><text class="axis-title" x="${w - pad.r}" y="10" text-anchor="end">MARGIN</text>`;
  svg += `</svg>`;
  container.innerHTML = svg;
  container.querySelectorAll(".band-bar").forEach(bar => {
    bar.addEventListener("mousemove", ev => {
      const b = m.bands[Number(bar.dataset.i)];
      showTip(`<div class="tt-title">Discount ${b.label}</div><div class="tt-row"><span>Orders</span><b>${fmtInt(b.orders)}</b></div><div class="tt-row"><span>Avg quantity</span><b>${fmtNum(b.qty, 2)}</b></div><div class="tt-row"><span>Avg margin</span><b>${fmtPct(b.margin)}</b></div><div class="tt-row"><span>Return rate</span><b>${fmtPct(b.returnRate)}</b></div>`, ev.clientX, ev.clientY);
    });
    bar.addEventListener("mouseleave", hideTip);
    bar.addEventListener("click", () => { state.discountBand = Number(bar.dataset.i); renderDiscountLab(m); });
  });
}

/* ---------------- Pareto ---------------- */
function renderPareto(container, m) {
  const items = m.pareto.items;
  if (!items.length) { container.innerHTML = emptyChart("No product revenue."); return; }
  const w = chartWidth(container, 620), h = 250;
  const pad = { l: 42, r: 38, t: 18, b: 26 };
  const plotW = w - pad.l - pad.r, plotH = h - pad.t - pad.b;
  const max = niceMax(Math.max(...items.map(i => i.revenue)) * 1.08);
  const slot = plotW / items.length;
  const barW = Math.max(1.6, slot * 0.62);
  const yRev = v => pad.t + plotH - (v / max) * plotH;
  const yCum = v => pad.t + plotH - (v / 100) * plotH;
  let svg = `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="Product revenue concentration">`;
  for (let i = 0; i <= 4; i++) {
    const y = pad.t + plotH / 4 * i;
    svg += `<line class="grid-line" x1="${pad.l}" y1="${y}" x2="${w - pad.r}" y2="${y}"/>`;
    svg += `<text x="${pad.l - 6}" y="${y + 3}" text-anchor="end">${chartAxisMoney(max * (1 - i / 4))}</text>`;
    svg += `<text x="${w - pad.r + 6}" y="${y + 3}">${(100 - i * 25)}%</text>`;
  }
  items.forEach((p, i) => {
    const bh = (p.revenue / max) * plotH;
    const x = pad.l + slot * i + slot / 2 - barW / 2;
    const hot = p.rank <= m.pareto.eightyRank;
    svg += `<rect class="pareto-bar" data-i="${i}" x="${x.toFixed(1)}" y="${(pad.t + plotH - bh).toFixed(1)}" width="${barW.toFixed(1)}" height="${Math.max(0, bh).toFixed(1)}" rx="1.5" fill="${hot ? "#A8DC00" : "rgba(255,255,255,.1)"}" opacity="${hot ? .9 : .8}" style="cursor:pointer"/>`;
  });
  const cumPts = items.map((p, i) => [pad.l + slot * i + slot / 2, yCum(p.cumShare)]);
  svg += `<path d="${smoothPath(cumPts, 0.08)}" fill="none" stroke="#6D5AE6" stroke-width="1.6"/>`;
  svg += `<line x1="${pad.l}" y1="${yCum(80)}" x2="${w - pad.r}" y2="${yCum(80)}" stroke="rgba(156,140,255,.4)" stroke-dasharray="2 4"/>`;
  svg += `<text x="${w - pad.r - 2}" y="${yCum(80) - 4}" text-anchor="end" style="fill:#5540c9;font-size:7px">80% of revenue</text>`;
  const markX = pad.l + slot * (m.pareto.eightyRank - 1) + slot / 2;
  svg += `<line x1="${markX}" y1="${pad.t}" x2="${markX}" y2="${pad.t + plotH}" stroke="rgba(168,220,0,.35)" stroke-dasharray="2 4"/>`;
  svg += `<circle cx="${markX}" cy="${yCum(items[m.pareto.eightyRank - 1]?.cumShare || 80)}" r="3" fill="#A8DC00" stroke="#ffffff" stroke-width="1.5"/>`;
  svg += `<text class="marker-label" x="${markX - 6}" y="${pad.t + 11}" text-anchor="end">${m.pareto.eightyRank} PRODUCTS</text>`;
  [1, 10, 20, 30, 40, 50, items.length].filter(r => r <= items.length).forEach(r => {
    const i = r - 1;
    svg += `<text x="${pad.l + slot * i + slot / 2}" y="${h - 7}" text-anchor="middle">${r}</text>`;
  });
  svg += `<text class="axis-title" x="${pad.l}" y="${h - 1}">PRODUCT RANK</text>`;
  svg += `</svg>`;
  container.innerHTML = svg;
  container.querySelectorAll(".pareto-bar").forEach(bar => {
    bar.addEventListener("mousemove", ev => {
      const p = items[Number(bar.dataset.i)];
      bar.setAttribute("opacity", "1");
      showTip(`<div class="tt-title">#${p.rank} · ${esc(p.name)}</div><div class="tt-row"><span>Category</span><b>${p.category}</b></div><div class="tt-row"><span>Revenue</span><b>${fmtMoney(p.revenue)}</b></div><div class="tt-row"><span>Share</span><b>${fmtPct(p.share, 2)}</b></div><div class="tt-row"><span>Cumulative</span><b>${fmtPct(p.cumShare, 1)}</b></div>`, ev.clientX, ev.clientY);
    });
    bar.addEventListener("mouseleave", () => {
      const p = items[Number(bar.dataset.i)];
      bar.setAttribute("opacity", p.rank <= m.pareto.eightyRank ? ".9" : ".8");
      hideTip();
    });
  });
}

/* ---------------- RFM scatter ---------------- */
function renderScatter(container, rfmScope) {
  if (!rfmScope.length) { container.innerHTML = emptyChart("No delivered customers in this scope."); return; }
  const w = chartWidth(container, 640), h = 318;
  const pad = { l: 50, r: 18, t: 16, b: 37 };
  const plotW = w - pad.l - pad.r, plotH = h - pad.t - pad.b;
  const maxR = Math.max(30, Math.ceil(Math.max(...rfmScope.map(c => c.r)) / 50) * 50);
  const maxM = niceMax(Math.max(...rfmScope.map(c => c.m)) * 1.05);
  const yMax = Math.log10(maxM + 1);
  const x = r => pad.l + (r / maxR) * plotW;
  const y = v => pad.t + plotH - (Math.log10(Math.max(1, v) + 1) / yMax) * plotH;
  const lens = state.segmentLens;
  let svg = `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="RFM customer segments">`;
  const xticks = [0, Math.round(maxR / 4), Math.round(maxR / 2), Math.round(maxR * 0.75), maxR];
  xticks.forEach(t => {
    svg += `<line class="grid-line" x1="${x(t)}" y1="${pad.t}" x2="${x(t)}" y2="${pad.t + plotH}"/>`;
    svg += `<text x="${x(t)}" y="${h - 19}" text-anchor="middle">${fmtInt(t)}</text>`;
  });
  const yTicks = [1000, 5000, 25000, 100000].filter(v => v <= maxM);
  yTicks.push(maxM);
  [...new Set(yTicks)].forEach(t => {
    svg += `<line class="grid-line" x1="${pad.l}" y1="${y(t)}" x2="${w - pad.r}" y2="${y(t)}"/>`;
    svg += `<text x="${pad.l - 7}" y="${y(t) + 3}" text-anchor="end">${chartAxisMoney(t)}</text>`;
  });
  svg += `<text class="axis-title" x="${pad.l}" y="${h - 5}">RECENCY · DAYS SINCE LAST DELIVERED ORDER →</text>`;
  svg += `<text class="axis-title" x="${pad.l - 7}" y="${pad.t - 5}" text-anchor="end">LIFETIME SPEND · LOG</text>`;
  const sorted = rfmScope.slice().sort((a, b) => (lens === "all" ? a.m - b.m : (a.segment === lens ? 1 : 0) - (b.segment === lens ? 1 : 0)));
  for (const c of sorted) {
    const col = SEG_BY_KEY[c.segment]?.color || "#8B8FA0";
    const active = lens === "all" || c.segment === lens;
    const r = active ? (lens === "all" ? 3.1 : 3.5) : 2.1;
    const o = active ? (lens === "all" ? 0.62 : 0.85) : 0.1;
    svg += `<circle class="rfm-dot" data-cust="${c.id}" cx="${x(c.r).toFixed(1)}" cy="${y(c.m).toFixed(1)}" r="${r}" fill="${col}" fill-opacity="${o}" stroke="#ffffff" stroke-width=".7" style="cursor:pointer"/>`;
  }
  svg += `</svg>`;
  container.innerHTML = svg;
  const svgEl = container.querySelector("svg");
  svgEl.addEventListener("mouseover", ev => {
    const dot = ev.target.closest(".rfm-dot");
    if (!dot) return;
    const c = RFM_BY_ID.get(dot.dataset.cust);
    if (!c) return;
    dot.setAttribute("r", "5.5");
    dot.setAttribute("fill-opacity", "1");
    const s = SEG_BY_KEY[c.segment];
    showTip(`<div class="tt-title">${c.id}</div><div class="tt-row"><span>Segment</span><b style="color:${s.color}">${s.label}</b></div><div class="tt-row"><span>Recency</span><b>${fmtInt(c.r)} days</b></div><div class="tt-row"><span>Orders</span><b>${c.f}</b></div><div class="tt-row"><span>Lifetime spend</span><b>${fmtMoney(c.m)}</b></div><div style="margin-top:4px;color:var(--dim);font-size:8px">Click for Customer 360 →</div>`, ev.clientX, ev.clientY);
  });
  svgEl.addEventListener("mouseout", ev => {
    const dot = ev.target.closest(".rfm-dot");
    if (!dot) return;
    const c = RFM_BY_ID.get(dot.dataset.cust);
    const lens2 = state.segmentLens;
    const active = lens2 === "all" || c?.segment === lens2;
    dot.setAttribute("r", active ? (lens2 === "all" ? "3.1" : "3.5") : "2.1");
    dot.setAttribute("fill-opacity", active ? (lens2 === "all" ? "0.62" : "0.85") : "0.1");
    hideTip();
  });
  svgEl.addEventListener("click", ev => {
    const dot = ev.target.closest(".rfm-dot");
    if (dot) openCustomer(dot.dataset.cust);
  });
}

/* ---------------- payment risk bubbles ---------------- */
function renderPaymentRisk(container, m) {
  const data = m.payments;
  if (!data.length) { container.innerHTML = emptyChart("No payment data."); return; }
  const w = chartWidth(container, 460), h = 250;
  const pad = { l: 36, r: 14, t: 16, b: 33 };
  const plotW = w - pad.l - pad.r, plotH = h - pad.t - pad.b;
  const xs = data.map(d => d.returnRate), ys = data.map(d => d.cancelRate);
  let xMin = Math.min(...xs) - 1.2, xMax = Math.max(...xs) + 1.2;
  let yMin = Math.min(...ys) - 1.2, yMax = Math.max(...ys) + 1.2;
  if (xMax - xMin < 0.5) { const cx = (xMin + xMax) / 2; xMin = cx - 2; xMax = cx + 2; }
  if (yMax - yMin < 0.5) { const cy = (yMin + yMax) / 2; yMin = cy - 2; yMax = cy + 2; }
  const x = v => pad.l + ((v - xMin) / (xMax - xMin)) * plotW;
  const y = v => pad.t + plotH - ((v - yMin) / (yMax - yMin)) * plotH;
  const meanX = mean(xs), meanY = mean(ys);
  const maxFail = Math.max(...data.map(d => d.failedValue)) || 1;
  let svg = `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="Payment risk map">`;
  svg += `<rect x="${pad.l}" y="${pad.t}" width="${plotW}" height="${plotH}" fill="rgba(18,24,38,.025)"/>`;
  svg += `<line x1="${x(meanX)}" y1="${pad.t}" x2="${x(meanX)}" y2="${pad.t + plotH}" stroke="rgba(168,220,0,.2)" stroke-dasharray="2 4"/>`;
  svg += `<line x1="${pad.l}" y1="${y(meanY)}" x2="${w - pad.r}" y2="${y(meanY)}" stroke="rgba(168,220,0,.2)" stroke-dasharray="2 4"/>`;
  svg += `<text x="${w - pad.r - 3}" y="${y(meanY) - 3}" text-anchor="end" style="fill:rgba(168,220,0,.55);font-size:6.5px">AVG CANCEL</text>`;
  svg += `<text x="${x(meanX) + 3}" y="${pad.t + 8}" style="fill:rgba(168,220,0,.55);font-size:6.5px">AVG RETURN</text>`;
  svg += `<text class="axis-title" x="${w - pad.r}" y="${h - 4}" text-anchor="end">RETURN RATE →</text>`;
  svg += `<text class="axis-title" x="${pad.l}" y="${pad.t - 4}">CANCEL RATE ↑</text>`;
  data.forEach(d => {
    const r = 8 + Math.sqrt(d.failedValue / maxFail) * 16;
    svg += `<circle class="pay-bubble" data-pay="${esc(d.name)}" cx="${x(d.returnRate).toFixed(1)}" cy="${y(d.cancelRate).toFixed(1)}" r="${r.toFixed(1)}" fill="${hexToRgba(d.color, .22)}" stroke="${d.color}" stroke-width="1.2" style="cursor:pointer"/>`;
    svg += `<text x="${x(d.returnRate).toFixed(1)}" y="${(y(d.cancelRate) + 3).toFixed(1)}" text-anchor="middle" style="font-family:var(--mono);font-size:7px;fill:${d.color};pointer-events:none">${d.name === "Cash on Delivery" ? "COD" : d.name === "Net Banking" ? "NB" : d.name === "Debit Card" ? "DEB" : d.name === "Credit Card" ? "CRD" : d.name === "UPI" ? "UPI" : "EMI"}</text>`;
  });
  svg += `</svg>`;
  container.innerHTML = svg;
  container.querySelectorAll(".pay-bubble").forEach(b => {
    b.addEventListener("mousemove", ev => {
      const d = data.find(x => x.name === b.dataset.pay);
      showTip(`<div class="tt-title">${esc(d.name)}</div><div class="tt-row"><span>Orders</span><b>${fmtInt(d.orders)}</b></div><div class="tt-row"><span>Return rate</span><b>${fmtPct(d.returnRate)}</b></div><div class="tt-row"><span>Cancel rate</span><b>${fmtPct(d.cancelRate)}</b></div><div class="tt-row"><span>Value at risk</span><b>${inrCompact(d.failedValue)}</b></div>`, ev.clientX, ev.clientY);
    });
    b.addEventListener("mouseleave", hideTip);
    b.addEventListener("click", () => { setFilter("payment", b.dataset.pay); showToast(`Filtered to ${b.dataset.pay}`, "i-filter"); });
  });
}

/* ---------------- value flow (sankey) ---------------- */
function renderSankey(container, m) {
  const total = m.gmv;
  if (!total) { container.innerHTML = emptyChart("No order value in this scope."); return; }
  const w = Math.max(560, chartWidth(container, 660)), h = 290;
  const top = 28, bottom = 252, srcH = bottom - top;
  const sx = 18, sw = 16;
  const nodeX = w - 142, nw = 13;
  const mine = m.failedValue;
  const outcomes = [
    { key: "delivered", label: "Delivered", value: m.revenue, orders: m.counts.delivered, color: STATUS_COLORS.Delivered },
    { key: "returned", label: "Returned", value: m.cancelledValue ?? sum(m.returned, o => o.revenue), orders: m.counts.returned, color: STATUS_COLORS.Returned },
    { key: "cancelled", label: "Cancelled", value: sum(m.cancelled, o => o.revenue), orders: m.counts.cancelled, color: STATUS_COLORS.Cancelled }
  ].filter(o => o.value > 0);
  const gap = 12;
  const availH = srcH - gap * (outcomes.length - 1);
  let cursor = top;
  const nodes = outcomes.map(o => {
    const nh = (o.value / total) * availH;
    const node = { ...o, y: cursor, h: Math.max(3, nh) };
    cursor += nh + gap;
    return node;
  });
  let svg = `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="Order value flow" style="min-width:560px">`;
  svg += `<text class="sankey-label" x="${sx}" y="${top - 10}">GROSS ORDER VALUE</text>`;
  svg += `<text class="sankey-value" x="${sx}" y="${top + 13}" style="font-size:16px">${inrCompact(total)}</text>`;
  svg += `<text class="sankey-share" x="${sx}" y="${top + 26}">${fmtInt(m.counts.all)} orders</text>`;
  svg += `<rect x="${sx}" y="${top + 34}" width="${sw}" height="${srcH - 34}" rx="4" fill="rgba(18,24,38,.07)"/>`;
  let srcCursor = top + 34;
  const srcSpan = srcH - 34;
  nodes.forEach((n, i) => {
    const share = n.value / total;
    const rh = share * srcSpan;
    const y1 = srcCursor, y2 = srcCursor + rh;
    srcCursor = y2;
    const tx = nodeX, ty1 = n.y, ty2 = n.y + n.h;
    const mid = (sx + sw + tx) / 2;
    svg += `<path class="sankey-ribbon" data-i="${i}" d="M${sx + sw},${y1.toFixed(1)} C${mid},${y1.toFixed(1)} ${mid},${ty1.toFixed(1)} ${tx},${ty1.toFixed(1)} L${tx},${ty2.toFixed(1)} C${mid},${ty2.toFixed(1)} ${mid},${y2.toFixed(1)} ${sx + sw},${y2.toFixed(1)} Z" fill="${hexToRgba(n.color, .14)}" stroke="${hexToRgba(n.color, .28)}" stroke-width=".8" style="cursor:pointer;transition:fill .2s"/>`;
    svg += `<rect x="${tx}" y="${ty1}" width="${nw}" height="${Math.max(3, n.h)}" rx="3" fill="${n.color}"/>`;
    svg += `<text x="${tx - 9}" y="${ty1 + 10}" text-anchor="end" style="font-family:var(--mono);font-size:8px;fill:${n.color};letter-spacing:.06em">${n.label.toUpperCase()}</text>`;
    svg += `<text x="${tx - 9}" y="${ty1 + 25}" text-anchor="end" style="font-family:var(--display);font-size:14px;font-weight:600;fill:var(--text)">${inrCompact(n.value)}</text>`;
    svg += `<text x="${tx - 9}" y="${ty1 + 37}" text-anchor="end" style="font-family:var(--mono);font-size:7.5px;fill:var(--dim)">${fmtPct(share * 100)} · ${fmtInt(n.orders)} orders</text>`;
  });
  svg += `<line x1="${sx + sw}" y1="${top + 34}" x2="${sx + sw}" y2="${bottom}" stroke="rgba(18,24,38,.1)"/>`;
  svg += `</svg>`;
  container.innerHTML = svg;
  container.querySelectorAll(".sankey-ribbon").forEach(rib => {
    rib.addEventListener("mousemove", ev => {
      const n = nodes[Number(rib.dataset.i)];
      rib.setAttribute("fill", hexToRgba(n.color, .3));
      showTip(`<div class="tt-title">${n.label}</div><div class="tt-row"><span>Order value</span><b>${fmtMoney(n.value)}</b></div><div class="tt-row"><span>Share of GMV</span><b>${fmtPct(pctOf(n.value, total), 2)}</b></div><div class="tt-row"><span>Orders</span><b>${fmtInt(n.orders)}</b></div>`, ev.clientX, ev.clientY);
    });
    rib.addEventListener("mouseleave", () => { rib.setAttribute("fill", hexToRgba(nodes[Number(rib.dataset.i)].color, .14)); hideTip(); });
    rib.addEventListener("click", () => navigate("leakage"));
  });
}

/* ---------------- customer concentration (deciles) ---------------- */
function renderDeciles(container, m) {
  const max = Math.max(...m.deciles.map(d => d.share), 1);
  container.innerHTML = `<div class="decile-chart">${m.deciles.map(d => `
    <div class="decile" data-tip-title="Decile ${d.decile}" data-tip="${fmtInt(d.customers)} customers<br>${inrCompact(d.revenue)} lifetime spend<br>${fmtPct(d.share)} of revenue">
      <div class="decile-bar"><i style="height:${(d.share / max) * 100}%;background:${d.decile === 1 ? "#A8DC00" : "rgba(18,24,38,.12)"}"></i></div>
      <span>D${d.decile}</span>
    </div>`).join("")}</div>
    <div class="decile-note"><b>${fmtPct(m.top10Share)}</b> of delivered revenue comes from the top 10% of customers.</div>`;
  bindTips(container);
}

/* ---------------- repeat purchase distribution ---------------- */
function renderRepeatDist(container, m) {
  const totalC = sum(m.repeatDistribution, d => d.customers) || 1;
  const max = Math.max(...m.repeatDistribution.map(d => d.customers), 1);
  container.innerHTML = `<div class="repeat-chart">${m.repeatDistribution.map(d => `
    <div class="repeat-row" data-tip-title="${d.n} delivered order${d.n > 1 ? "s" : ""}" data-tip="${fmtInt(d.customers)} customers · ${fmtPct(pctOf(d.customers, totalC))} of base">
      <span class="repeat-label">${d.n}×</span>
      <span class="repeat-track"><i style="width:${(d.customers / max) * 100}%;background:${d.n === 1 ? "rgba(18,24,38,.16)" : "#A8DC00"}"></i></span>
      <b>${fmtInt(d.customers)}</b>
    </div>`).join("")}</div>
    <div class="repeat-note"><span class="chip lime">${fmtPct(100 - m.repeatRate)}</span> buy once. The second purchase is the biggest untapped lever.</div>`;
  bindTips(container);
}

/* ---------------- silhouette ---------------- */
function renderSilhouette(container) {
  const scores = DATA.silhouette;
  const max = Math.max(...scores.map(s => s.score), .1);
  container.innerHTML = `<div class="silhouette">${scores.map(s => `
    <div class="sil-col ${s.k === 4 ? "on" : ""}" data-tip-title="k = ${s.k}" data-tip="Silhouette score ${s.score.toFixed(3)}<br>${s.k === 4 ? "Selected: most actionable solution above two clusters" : "Compared during model selection"}">
      <span class="sil-val">${s.score.toFixed(2)}</span>
      <span class="sil-bar"><i style="height:${(s.score / max) * 100}%"></i></span>
      <span class="sil-k">k=${s.k}</span>
    </div>`).join("")}</div>
    <div class="seg-note">k = 4 selected for actionability. Silhouette 0.426.</div>`;
  bindTips(container);
}

function emptyChart(msg) {
  return `<div class="empty"><svg class="icon"><use href="#i-chart"/></svg><div><b>No data</b><br>${msg}</div></div>`;
}

/* keep bar hover opacity intact */
document.addEventListener("mouseover", () => {}, { passive: true });
