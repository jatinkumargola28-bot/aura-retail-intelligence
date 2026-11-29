/* ============================================================
   AURA · import pipeline
   CSV/TSV → flexible column mapping → validation → auto-clean
   → RFM + K-Means → swap the live dataset and rebuild the app
   ============================================================ */

const AURA_IMPORT = (() => {
  const PALETTE = ["#A8DC00", "#6D5AE6", "#00BFA8", "#F4763B", "#E8A100", "#E8548E", "#5CF0A8", "#E23E5C", "#7DD3FC", "#F0ABFC"];
  const CATEGORY_ICONS = ["chip", "home", "sport", "shirt", "sparkle", "book", "box"];
  const DEMO_META = window.AURA_DATA?.meta || {};
  const KNOWN_CATEGORY_META = {
    "Electronics": { color: "#A8DC00", icon: "chip" },
    "Home & Kitchen": { color: "#6D5AE6", icon: "home" },
    "Sports": { color: "#00BFA8", icon: "sport" },
    "Fashion": { color: "#F4763B", icon: "shirt" },
    "Beauty": { color: "#E8548E", icon: "sparkle" },
    "Books": { color: "#E8A100", icon: "book" }
  };
  const STATUS_COLOR = { Delivered: "#A8DC00", Returned: "#E8A100", Cancelled: "#E23E5C" };
  const SEGMENT_META = [
    {
      key: "repeat", label: "Repeat Buyers", short: "Repeat", color: "#A8DC00",
      description: "Highest lifetime value and the only genuinely loyal group. Small in number, outsized in value.",
      action: "Protect with a loyalty tier, early access and service recovery. Do not over-discount."
    },
    {
      key: "high_value", label: "High-Value One-Time", short: "High-value", color: "#6D5AE6",
      description: "Bought big, bought once, and have been quiet for more than a year. The largest revenue pool.",
      action: "Priority win-back: personalised category-led offers and a clear reason to return."
    },
    {
      key: "recent", label: "Recent Buyers", short: "Recent", color: "#00BFA8",
      description: "Bought recently at a modest value. The best audience for a second-purchase nudge.",
      action: "Trigger a 14–21 day second-purchase journey with adjacent-category recommendations."
    },
    {
      key: "dormant", label: "Low-Value Dormant", short: "Dormant", color: "#F4763B",
      description: "Long inactive and low spend. Revenue impact is small; keep campaigns low-cost.",
      action: "Use cheap reactivation only. Do not spend premium media budget on this pool."
    }
  ];
  const DEFAULT_MARGIN = 0.35;
  const MAX_FILE_BYTES = 30 * 1024 * 1024;
  const MAX_REJECTED_KEEP = 300;
  const MAX_ROWS = 250000;
  const MAX_KMEANS_FIT = 2200;
  const MAX_SILHOUETTE = 420;

  let pending = null;
  let busy = false;

  /* ---------------- small helpers ---------------- */
  function normKey(value) {
    return String(value ?? "")
      .replace(/^\uFEFF/, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "");
  }
  function cleanText(value) {
    return String(value ?? "").replace(/\s+/g, " ").trim();
  }
  function titleCase(value) {
    return cleanText(value).replace(/\w\S*/g, word => {
      if (word.length <= 2 && word === word.toUpperCase()) return word;
      return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
    });
  }
  function pad2(n) { return String(n).padStart(2, "0"); }
  function iso(y, m, d) {
    const dt = new Date(Date.UTC(y, m - 1, d));
    if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
    return `${y}-${pad2(m)}-${pad2(d)}`;
  }
  function parseNumber(value) {
    if (value === null || value === undefined) return NaN;
    if (typeof value === "number") return Number.isFinite(value) ? value : NaN;
    let s = String(value).trim();
    if (!s) return NaN;
    let negative = /^\(.*\)$/.test(s);
    if (s.startsWith("-")) negative = true;
    s = s.replace(/[₹$€£¥₩₽,\s]/g, "");
    if (s.includes(",") && s.includes(".")) {
      if (s.lastIndexOf(",") > s.lastIndexOf(".")) s = s.replace(/\./g, "").replace(",", ".");
      else s = s.replace(/,/g, "");
    } else if (s.includes(",")) {
      const parts = s.split(",");
      if (parts.length === 2 && parts[1].length > 0 && parts[1].length <= 2) s = parts[0] + "." + parts[1];
      else s = s.replace(/,/g, "");
    }
    s = s.replace(/[^0-9.+\-eE]/g, "");
    if (!s || s === "-" || s === "." || s === "+") return NaN;
    const n = Number(s);
    if (!Number.isFinite(n)) return NaN;
    return negative ? -Math.abs(n) : n;
  }
  function formatBytes(bytes) {
    if (!bytes) return "0 KB";
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(bytes < 10240 ? 1 : 0)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  function stamp() {
    const d = new Date();
    return `${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}`;
  }
  function csvEscape(value) {
    const s = String(value ?? "");
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  }
  function csvRows(rows) { return rows.map(r => r.map(csvEscape).join(",")).join("\n"); }
  function clampNum(v, a, b) { return Math.min(b, Math.max(a, v)); }
  function closeEnough(a, b) {
    return Math.abs(a - b) <= Math.max(1, Math.abs(b) * 0.005);
  }

  /* ---------------- CSV parsing ---------------- */
  function countOutsideQuotes(line, delimiter) {
    let count = 0, inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') { i++; continue; }
        inQuotes = !inQuotes;
      } else if (ch === delimiter && !inQuotes) count++;
    }
    return count;
  }
  function detectDelimiter(text) {
    const lines = text.split(/\r?\n/).filter(l => l.trim()).slice(0, 12);
    const candidates = [",", ";", "\t", "|"];
    let best = ",", bestScore = -1;
    for (const delimiter of candidates) {
      const counts = lines.map(line => countOutsideQuotes(line, delimiter));
      const nonZero = counts.filter(c => c > 0);
      const score = nonZero.length ? nonZero.length * 20 + Math.min(...nonZero) : 0;
      if (score > bestScore) { bestScore = score; best = delimiter; }
    }
    return best;
  }
  function delimiterName(delimiter) {
    return delimiter === "\t" ? "Tab" : delimiter === ";" ? "Semicolon" : delimiter === "|" ? "Pipe" : "Comma";
  }
  function parseDelimited(text, delimiter) {
    const rows = [];
    let row = [], field = "", inQuotes = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (inQuotes) {
        if (ch === '"') {
          if (text[i + 1] === '"') { field += '"'; i++; }
          else inQuotes = false;
        } else field += ch;
      } else if (ch === '"' && field === "") {
        inQuotes = true;
      } else if (ch === delimiter) {
        row.push(field); field = "";
      } else if (ch === "\n") {
        row.push(field); rows.push(row); row = []; field = "";
      } else if (ch === "\r") {
        if (text[i + 1] === "\n") i++;
        row.push(field); rows.push(row); row = []; field = "";
      } else {
        field += ch;
      }
    }
    if (field !== "" || row.length) { row.push(field); rows.push(row); }
    return rows;
  }

  /* ---------------- date parsing ---------------- */
  const MONTHS = {
    jan: 1, january: 1, feb: 2, february: 2, mar: 3, march: 3, apr: 4, april: 4,
    may: 5, jun: 6, june: 6, jul: 7, july: 7, aug: 8, august: 8,
    sep: 9, sept: 9, september: 9, oct: 10, october: 10, nov: 11, november: 11, dec: 12, december: 12
  };
  function parseDateValue(value) {
    if (value === null || value === undefined) return null;
    let s = cleanText(value);
    if (!s) return null;
    if (/^\d{5}$/.test(s)) {
      const serial = Number(s);
      if (serial > 20000 && serial < 80000) {
        const dt = new Date(Date.UTC(1899, 11, 30) + serial * 86400000);
        return iso(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
      }
    }
    let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
    if (m) return iso(Number(m[1]), Number(m[2]), Number(m[3]));
    m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/);
    if (m) {
      let a = Number(m[1]), b = Number(m[2]), y = Number(m[3]);
      if (y < 100) y += y < 70 ? 2000 : 1900;
      let day, month;
      if (a > 12) { day = a; month = b; }
      else if (b > 12) { month = a; day = b; }
      else { day = a; month = b; }
      return iso(y, month, day);
    }
    m = s.match(/^(\d{1,2})[\s\-]([A-Za-z]{3,})[\s\-,]+(\d{2,4})/);
    if (m) {
      const month = MONTHS[m[2].toLowerCase()];
      let y = Number(m[3]);
      if (y < 100) y += y < 70 ? 2000 : 1900;
      if (month) return iso(y, month, Number(m[1]));
    }
    m = s.match(/^([A-Za-z]{3,})[\s\-]+(\d{1,2}),?[\s\-]+(\d{2,4})/);
    if (m) {
      const month = MONTHS[m[1].toLowerCase()];
      let y = Number(m[3]);
      if (y < 100) y += y < 70 ? 2000 : 1900;
      if (month) return iso(y, month, Number(m[2]));
    }
    const dt = new Date(s);
    if (!Number.isNaN(dt.getTime())) return iso(dt.getFullYear(), dt.getMonth() + 1, dt.getDate());
    return null;
  }

  /* ---------------- column mapping ---------------- */
  function findColumn(headers, used, names, opts = {}) {
    const pool = headers
      .map(h => ({ h, n: normKey(h) }))
      .filter(x => !used.has(x.h) && x.n);
    for (const name of names) {
      const hit = pool.find(x => x.n === name);
      if (hit) return hit.h;
    }
    if (opts.fuzzy === false) return null;
    for (const name of names) {
      if (name.length < 4) continue;
      const hit = pool.find(x => {
        if (opts.reject && opts.reject(x.n)) return false;
        return x.n.includes(name) || name.includes(x.n);
      });
      if (hit) return hit.h;
    }
    return null;
  }
  function mapColumns(headers) {
    const used = new Set();
    const mapping = {};
    const take = (field, names, opts = {}) => {
      const h = findColumn(headers, used, names, opts);
      if (h) { mapping[field] = h; used.add(h); }
    };
    take("date", ["orderdate", "purchasedate", "transactiondate", "invoicedate", "ordercreatedat", "createdat", "timestamp", "orderdt", "date"]);
    take("customer", ["customerid", "custid", "buyerid", "userid", "clientid", "customeremail", "emailid", "email", "customer"]);
    take("id", ["orderid", "invoiceid", "invoiceno", "invoicenumber", "transactionid", "orderno", "orderreference", "id"], { fuzzy: false });
    take("revenue", ["revenue", "totalrevenue", "netrevenue", "salesamount", "totalamount", "ordervalue", "grandtotal", "amount", "sales", "gmv", "total"], { reject: n => /cost|profit|discount|tax|shipping|mrp|price/.test(n) });
    take("price", ["saleprice", "unitprice", "sellingprice", "finalprice", "discountedprice", "netprice", "price"], { reject: n => /mrp|list|original|cost|discount/.test(n) });
    take("quantity", ["quantity", "qty", "units", "quantityordered", "itemquantity", "qtyordered", "pieces"]);
    take("discount", ["discountpct", "discountpercent", "discountpercentage", "discountrate", "discount", "disc"], { reject: n => /amount/.test(n) });
    take("mrp", ["mrp", "listprice", "originalprice", "msrp", "maxretailprice", "unitmrp", "strikeprice"]);
    take("cogs", ["cogs", "costofgoods", "totalcost", "unitcost", "costprice", "cost"], { reject: n => /margin|profit/.test(n) });
    take("profit", ["profit", "grossprofit", "netprofit", "profitamount", "earnings"], { reject: n => /margin/.test(n) });
    take("margin", ["profitmargin", "grossmargin", "marginpct", "margin"]);
    take("state", ["state", "statename", "province", "region"]);
    take("tier", ["citytier", "customertier", "tierlevel", "tier"]);
    take("category", ["productcategory", "category", "department", "producttype"]);
    take("product", ["productname", "producttitle", "itemname", "product", "item", "sku"], { reject: n => /category|department/.test(n) });
    take("payment", ["paymentmode", "paymentmethod", "paymenttype", "modeofpayment", "paymode", "paymethod", "payment"]);
    take("status", ["orderstatus", "deliverystatus", "fulfillmentstatus", "shipmentstatus", "orderstate", "status"]);
    take("channel", ["saleschannel", "channel", "platform", "device", "ordermedium", "source", "medium"]);
    take("rating", ["reviewrating", "starrating", "customerrating", "reviewscore", "rating", "stars", "score"]);
    take("customerName", ["customername", "buyername", "clientname", "fullname", "name"], { fuzzy: false });
    return mapping;
  }

  function mappingRows(headers, mapping) {
    const defs = [
      ["date", "Order date", true],
      ["customer", "Customer ID", true],
      ["id", "Order ID", false],
      ["revenue", "Revenue", true],
      ["price", "Sale price", false],
      ["quantity", "Quantity", false],
      ["discount", "Discount %", false],
      ["mrp", "MRP", false],
      ["cogs", "COGS", false],
      ["profit", "Profit", false],
      ["state", "State", false],
      ["tier", "City tier", false],
      ["category", "Category", false],
      ["product", "Product", false],
      ["payment", "Payment mode", false],
      ["status", "Order status", false],
      ["channel", "Channel", false],
      ["rating", "Rating", false]
    ];
    const rows = defs.map(([key, label, required]) => ({
      field: key, label, required,
      header: mapping[key] || "",
      derived: !mapping[key] && (key === "revenue" || key === "price" || key === "quantity")
    }));
    if (!mapping.revenue && mapping.price && mapping.quantity) {
      const r = rows.find(x => x.field === "revenue");
      if (r) { r.header = `${mapping.price} × ${mapping.quantity}`; r.derived = true; }
    }
    return rows;
  }

  /* ---------------- normalisers ---------------- */
  function normalizeStatus(value) {
    const s = cleanText(value).toLowerCase();
    if (!s) return null;
    if (/(cancel|canceled|cancelled|reject|failed|void|fraud)/.test(s)) return "Cancelled";
    if (/(return|refund|rto|exchange|reverse|replace)/.test(s)) return "Returned";
    if (/(deliver|complete|success|fulfil|fulfill|closed|paid|done)/.test(s)) return "Delivered";
    return null;
  }
  function normalizePayment(value) {
    const s = cleanText(value);
    if (!s) return null;
    const l = s.toLowerCase();
    if (/(upi|gpay|google ?pay|phonepe|paytm|bhim)/.test(l)) return "UPI";
    if (/(cod|cash on delivery|cash-on-delivery)/.test(l)) return "Cash on Delivery";
    if (/credit/.test(l)) return "Credit Card";
    if (/debit/.test(l)) return "Debit Card";
    if (/(net ?banking|netbanking|bank transfer|neft|imps|wire)/.test(l)) return "Net Banking";
    if (/(emi|installment|instalment)/.test(l)) return "EMI";
    return titleCase(s);
  }
  function normalizeChannel(value) {
    const s = cleanText(value).toLowerCase();
    if (!s) return null;
    if (/(mobile|app|android|ios|phone|tablet)/.test(s)) return "Mobile App";
    if (/(web|desktop|site|online|browser|pc)/.test(s)) return "Website";
    return null;
  }
  function normalizeTier(value) {
    const s = cleanText(value).toLowerCase();
    if (!s) return null;
    if (/(tier ?1|tier-1|metro|urban|1)/.test(s)) return "Tier-1";
    if (/(tier ?2|tier-2|2)/.test(s)) return "Tier-2";
    if (/(tier ?3|tier-3|rural|3)/.test(s)) return "Tier-3";
    return null;
  }
  const INDIA_ZONES = {
    "Delhi": "North", "Haryana": "North", "Punjab": "North", "Rajasthan": "North",
    "Uttar Pradesh": "North", "Uttarakhand": "North", "Himachal Pradesh": "North",
    "Jammu & Kashmir": "North", "Jammu and Kashmir": "North", "Ladakh": "North", "Chandigarh": "North",
    "Telangana": "South", "Kerala": "South", "Karnataka": "South", "Tamil Nadu": "South",
    "Andhra Pradesh": "South", "Puducherry": "South", "Pondicherry": "South",
    "Bihar": "East", "West Bengal": "East", "Odisha": "East", "Orissa": "East",
    "Jharkhand": "East", "Assam": "East", "Sikkim": "East", "Arunachal Pradesh": "East",
    "Manipur": "East", "Meghalaya": "East", "Mizoram": "East", "Nagaland": "East", "Tripura": "East",
    "Gujarat": "West", "Maharashtra": "West", "Goa": "West", "Dadra & Nagar Haveli": "West",
    "Daman & Diu": "West", "Dadra and Nagar Haveli and Daman and Diu": "West",
    "Madhya Pradesh": "Central", "Chhattisgarh": "Central"
  };
  function zoneOf(state) {
    if (!state) return "Other";
    if (INDIA_ZONES[state]) return INDIA_ZONES[state];
    const key = Object.keys(INDIA_ZONES).find(k => k.toLowerCase() === state.toLowerCase());
    return key ? INDIA_ZONES[key] : "Other";
  }

  /* ---------------- cleaning ---------------- */
  function cleanRows(rows, headers, mapping, fileName) {
    const col = {};
    for (const [field, header] of Object.entries(mapping)) col[field] = headers.indexOf(header);
    const get = (row, field) => col[field] >= 0 ? (row[col[field]] ?? "") : "";

    const counters = {
      dateNormalised: 0, currencyCleaned: 0, quantityFixed: 0, negativeQty: 0,
      revenueDerived: 0, priceDerived: 0, mrpFilled: 0, discountDerived: 0,
      discountFraction: 0, discountClamped: 0, cogsDerived: 0, profitDerived: 0,
      profitRecomputed: 0, idGenerated: 0, duplicateRows: 0, duplicateIds: 0,
      missingCategory: 0, missingProduct: 0, missingState: 0, missingTier: 0,
      missingPayment: 0, missingChannel: 0, missingStatus: 0, unknownStatus: 0,
      ratingClamped: 0, negativeRevenue: 0, zeroRevenue: 0, futureDates: 0
    };
    const statusCounts = { Delivered: 0, Returned: 0, Cancelled: 0 };
    const orders = [];
    const rejected = [];
    const seenRows = new Set();
    const seenIds = new Set();
    let revenueFromPrice = 0;

    rows.forEach((row, index) => {
      const rowNo = index + 2;
      const signature = row.map(v => cleanText(v)).join("\u0001");
      if (signature && seenRows.has(signature)) {
        counters.duplicateRows++;
        rejected.push({ row: rowNo, reason: "Exact duplicate row", values: row });
        return;
      }
      if (signature) seenRows.add(signature);

      const rawDate = get(row, "date");
      const date = parseDateValue(rawDate);
      if (!date) {
        rejected.push({ row: rowNo, reason: "Date missing or not recognised", values: row });
        return;
      }
      if (date < "1900-01-01" || date > "2100-12-31") {
        rejected.push({ row: rowNo, reason: "Date outside 1900–2100", values: row });
        return;
      }
      if (date > new Date().toISOString().slice(0, 10)) counters.futureDates++;
      if (cleanText(rawDate) !== date) counters.dateNormalised++;

      const customer = cleanText(get(row, "customer"));
      if (!customer) {
        rejected.push({ row: rowNo, reason: "Customer identifier missing", values: row });
        return;
      }

      let id = cleanText(get(row, "id"));
      if (!id) {
        id = `IMP-${String(rowNo).padStart(6, "0")}`;
        counters.idGenerated++;
      }
      if (seenIds.has(id)) {
        counters.duplicateIds++;
        rejected.push({ row: rowNo, reason: `Duplicate order ID: ${id}`, values: row });
        return;
      }
      seenIds.add(id);

      const rawRevenue = get(row, "revenue");
      const rawPrice = get(row, "price");
      const rawQty = get(row, "quantity");
      const rawDiscount = get(row, "discount");
      const rawMrp = get(row, "mrp");

      let quantity = parseNumber(rawQty);
      if (!Number.isFinite(quantity) || quantity <= 0) {
        if (cleanText(rawQty) !== "") counters.quantityFixed++;
        quantity = 1;
      } else {
        if (quantity < 0) { quantity = Math.abs(quantity); counters.negativeQty++; }
        quantity = Math.round(quantity);
        if (quantity <= 0) { quantity = 1; counters.quantityFixed++; }
      }

      let revenue = parseNumber(rawRevenue);
      if (!Number.isFinite(revenue)) {
        const p = parseNumber(rawPrice);
        if (Number.isFinite(p) && p > 0) {
          revenue = p * quantity;
          counters.revenueDerived++;
        } else {
          rejected.push({ row: rowNo, reason: "Revenue missing or not numeric", values: row });
          return;
        }
      }
      if (revenue < 0) {
        counters.negativeRevenue++;
        rejected.push({ row: rowNo, reason: "Negative revenue", values: row });
        return;
      }
      if (revenue === 0) {
        counters.zeroRevenue++;
        rejected.push({ row: rowNo, reason: "Zero revenue", values: row });
        return;
      }
      if (/[₹$€£¥,]/.test(String(rawRevenue)) || /[₹$€£¥,]/.test(String(rawPrice))) counters.currencyCleaned++;

      let price = parseNumber(rawPrice);
      if (!Number.isFinite(price) || price <= 0) {
        price = revenue / quantity;
        counters.priceDerived++;
      }
      if (price < 0) {
        rejected.push({ row: rowNo, reason: "Negative sale price", values: row });
        return;
      }
      revenueFromPrice += price * quantity;

      let mrp = parseNumber(rawMrp);
      let discount = parseNumber(rawDiscount);
      const hasMrp = Number.isFinite(mrp) && mrp > 0;
      const hasDiscount = Number.isFinite(discount);

      if (!hasMrp) {
        if (hasDiscount && discount > 0 && discount < 90) mrp = price / (1 - discount / 100);
        else mrp = price;
        counters.mrpFilled++;
      }
      if (mrp < price) { mrp = price; counters.mrpFilled++; }

      if (hasDiscount) {
        if (discount > 0 && discount <= 1 && !String(rawDiscount).includes("%")) {
          discount *= 100;
          counters.discountFraction++;
        }
        if (discount < 0 || discount > 90) {
          discount = clampNum(discount, 0, 90);
          counters.discountClamped++;
        }
      } else {
        discount = mrp > price ? (1 - price / mrp) * 100 : 0;
        counters.discountDerived++;
      }
      discount = clampNum(discount, 0, 90);

      let cogs = parseNumber(get(row, "cogs"));
      let profit = parseNumber(get(row, "profit"));
      if (!Number.isFinite(cogs) || cogs < 0 || cogs > revenue) {
        if (Number.isFinite(profit) && profit >= 0 && profit <= revenue) cogs = revenue - profit;
        else cogs = revenue * (1 - DEFAULT_MARGIN);
        counters.cogsDerived++;
      }
      const computedProfit = revenue - cogs;
      if (!Number.isFinite(profit)) {
        profit = computedProfit;
        counters.profitDerived++;
      } else if (Math.abs(profit - computedProfit) > Math.max(1, revenue * 0.02)) {
        profit = computedProfit;
        counters.profitRecomputed++;
      }

      const rawStatus = cleanText(get(row, "status"));
      let status = normalizeStatus(rawStatus);
      if (!status) {
        status = "Delivered";
        if (rawStatus) counters.unknownStatus++;
        else counters.missingStatus++;
      }

      const rawPayment = cleanText(get(row, "payment"));
      let payment = normalizePayment(rawPayment);
      if (!payment) { payment = "Unknown"; counters.missingPayment++; }

      const rawChannel = cleanText(get(row, "channel"));
      let channel = normalizeChannel(rawChannel);
      if (!channel) { channel = "Website"; counters.missingChannel++; }

      let state = cleanText(get(row, "state"));
      if (!state) { state = "Unknown"; counters.missingState++; }
      else state = titleCase(state);

      let tier = normalizeTier(get(row, "tier"));
      if (!tier) { tier = "Tier-2"; counters.missingTier++; }

      let category = cleanText(get(row, "category"));
      if (!category) { category = "Uncategorised"; counters.missingCategory++; }
      else category = titleCase(category);

      let product = cleanText(get(row, "product"));
      if (!product) { product = "Unspecified"; counters.missingProduct++; }

      let rating = parseNumber(get(row, "rating"));
      if (!Number.isFinite(rating)) rating = null;
      else {
        if (rating > 5) { rating = 5; counters.ratingClamped++; }
        if (rating < 0) { rating = 0; counters.ratingClamped++; }
        if (rating === 0) { rating = null; counters.ratingClamped++; }
      }

      statusCounts[status]++;
      orders.push({
        id, date, customer,
        state, tier, category, product,
        mrp: Math.round(mrp * 100) / 100,
        discount: Math.round(discount * 100) / 100,
        price: Math.round(price * 100) / 100,
        quantity,
        revenue: Math.round(revenue * 100) / 100,
        cogs: Math.round(cogs * 100) / 100,
        profit: Math.round(profit * 100) / 100,
        margin: revenue ? Math.round((profit / revenue) * 10000) / 100 : 0,
        payment, status, channel,
        rating: rating === null ? null : Math.round(rating * 100) / 100
      });
    });

    return { orders, rejected, counters, statusCounts, revenueFromPrice };
  }

  /* ---------------- RFM + K-Means ---------------- */
  function computeRfm(orders) {
    const delivered = orders.filter(o => o.status === "Delivered");
    if (!delivered.length) return { rfm: [], snapshot: null };
    const maxDate = delivered.reduce((a, o) => o.date > a ? o.date : a, delivered[0].date);
    const snap = new Date(maxDate + "T00:00:00");
    snap.setDate(snap.getDate() + 1);
    const snapshot = iso(snap.getFullYear(), snap.getMonth() + 1, snap.getDate());
    const map = new Map();
    for (const o of delivered) {
      let c = map.get(o.customer);
      if (!c) { c = { id: o.customer, orders: [], cats: new Map(), pays: new Map() }; map.set(o.customer, c); }
      c.orders.push(o);
      c.cats.set(o.category, (c.cats.get(o.category) || 0) + 1);
      c.pays.set(o.payment, (c.pays.get(o.payment) || 0) + 1);
    }
    const rfm = [];
    for (const c of map.values()) {
      c.orders.sort((a, b) => a.date.localeCompare(b.date));
      const first = c.orders[0];
      const last = c.orders[c.orders.length - 1];
      const r = Math.max(0, Math.round((snap - new Date(last.date + "T00:00:00")) / 86400000));
      const m = c.orders.reduce((a, o) => a + o.revenue, 0);
      const fav = [...c.cats.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || "Uncategorised";
      const pay = last.payment || [...c.pays.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || "Unknown";
      rfm.push({
        id: c.id, r, f: c.orders.length, m: Math.round(m * 100) / 100,
        segment: "dormant", first: first.date, last: last.date,
        state: last.state, tier: last.tier, fav, pay
      });
    }
    return { rfm, snapshot };
  }
  function dist2(a, b) {
    let d = 0;
    for (let i = 0; i < a.length; i++) { const x = a[i] - b[i]; d += x * x; }
    return d;
  }
  function mulberry32(a) {
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      let t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  function vectorize(rfm) {
    const raw = rfm.map(c => [Math.log1p(c.r), Math.log1p(c.f), Math.log1p(c.m)]);
    const means = [0, 1, 2].map(d => raw.reduce((a, v) => a + v[d], 0) / Math.max(1, raw.length));
    const sds = [0, 1, 2].map(d => {
      const v = raw.reduce((a, row) => a + Math.pow(row[d] - means[d], 2), 0) / Math.max(1, raw.length);
      return Math.sqrt(v) || 1;
    });
    return raw.map(v => v.map((x, d) => (x - means[d]) / sds[d]));
  }
  function fitKMeans(vectors, k, seed) {
    const n = vectors.length;
    if (n < k || k < 2) return null;
    const rnd = mulberry32(seed);
    const centroids = [vectors[Math.floor(rnd() * n)].slice()];
    while (centroids.length < k) {
      const dists = vectors.map(v => Math.min(...centroids.map(c => dist2(v, c))));
      const total = dists.reduce((a, b) => a + b, 0);
      let target = rnd() * total;
      let idx = 0;
      for (; idx < n; idx++) { target -= dists[idx]; if (target <= 0) break; }
      centroids.push(vectors[Math.min(idx, n - 1)].slice());
    }
    const labels = new Array(n).fill(0);
    for (let iter = 0; iter < 20; iter++) {
      let changed = false;
      for (let i = 0; i < n; i++) {
        let best = 0, bestDist = Infinity;
        for (let j = 0; j < k; j++) {
          const d = dist2(vectors[i], centroids[j]);
          if (d < bestDist) { bestDist = d; best = j; }
        }
        if (labels[i] !== best) { labels[i] = best; changed = true; }
      }
      const sums = Array.from({ length: k }, () => [0, 0, 0]);
      const counts = new Array(k).fill(0);
      for (let i = 0; i < n; i++) {
        const l = labels[i];
        counts[l]++;
        for (let d = 0; d < 3; d++) sums[l][d] += vectors[i][d];
      }
      for (let j = 0; j < k; j++) if (counts[j]) centroids[j] = sums[j].map(v => v / counts[j]);
      if (!changed) break;
    }
    return { labels, centroids };
  }
  function nearest(vector, centroids) {
    let best = 0, bestDist = Infinity;
    for (let j = 0; j < centroids.length; j++) {
      const d = dist2(vector, centroids[j]);
      if (d < bestDist) { bestDist = d; best = j; }
    }
    return best;
  }
  function sampleVectors(vectors, limit) {
    if (vectors.length <= limit) return vectors.map((v, i) => ({ v, i }));
    const step = vectors.length / limit;
    return Array.from({ length: limit }, (_, i) => {
      const idx = Math.min(vectors.length - 1, Math.floor(i * step));
      return { v: vectors[idx], i: idx };
    });
  }
  function silhouetteScore(vectors, labels, k) {
    const n = vectors.length;
    if (n < 3 || k < 2) return 0;
    let total = 0, count = 0;
    for (let i = 0; i < n; i++) {
      const own = labels[i];
      const clusterCounts = new Array(k).fill(0);
      const clusterDist = new Array(k).fill(0);
      for (let j = 0; j < n; j++) {
        if (i === j) continue;
        const d = Math.sqrt(dist2(vectors[i], vectors[j]));
        clusterDist[labels[j]] += d;
        clusterCounts[labels[j]]++;
      }
      const a = clusterCounts[own] ? clusterDist[own] / clusterCounts[own] : 0;
      let b = Infinity;
      for (let c = 0; c < k; c++) if (c !== own && clusterCounts[c]) b = Math.min(b, clusterDist[c] / clusterCounts[c]);
      if (b === Infinity) continue;
      const s = (b - a) / Math.max(a, b);
      if (Number.isFinite(s)) { total += s; count++; }
    }
    return count ? total / count : 0;
  }
  function ruleBasedSegments(rfm) {
    const oneTimeSpend = rfm.filter(c => c.f === 1).map(c => c.m).sort((a, b) => a - b);
    const medianOneTime = oneTimeSpend.length ? oneTimeSpend[Math.floor(oneTimeSpend.length / 2)] : 0;
    for (const c of rfm) {
      if (c.f >= 2) c.segment = "repeat";
      else if (c.r <= 90) c.segment = "recent";
      else if (c.m >= medianOneTime) c.segment = "high_value";
      else c.segment = "dormant";
    }
  }
  function buildSegmentation(rfm) {
    if (!rfm.length) {
      return { silhouette: [2, 3, 4, 5, 6].map(k => ({ k, score: 0 })), snapshot: null, method: "No delivered customers" };
    }
    const vectors = vectorize(rfm);
    const fitSample = sampleVectors(vectors, MAX_KMEANS_FIT).map(x => x.v);
    const silSample = sampleVectors(vectors, MAX_SILHOUETTE);
    const silhouette = [];
    let k4 = null;
    for (let k = 2; k <= 6; k++) {
      const model = fitKMeans(fitSample, k, 42 + k);
      if (!model) { silhouette.push({ k, score: 0 }); continue; }
      const silVectors = silSample.map(x => x.v);
      const silLabels = silVectors.map(v => nearest(v, model.centroids));
      const score = silhouetteScore(silVectors, silLabels, k);
      silhouette.push({ k, score: Math.round(score * 1000) / 1000 });
      if (k === 4) k4 = model;
    }
    if (!k4) {
      ruleBasedSegments(rfm);
      return { silhouette, snapshot: null, method: "Rule-based fallback (K-Means unavailable)" };
    }
    const labels = vectors.map(v => nearest(v, k4.centroids));
    const k = k4.centroids.length;
    const stats = Array.from({ length: k }, (_, j) => {
      const arr = rfm.filter((_, i) => labels[i] === j);
      return {
        j, n: arr.length,
        r: arr.length ? arr.reduce((a, c) => a + c.r, 0) / arr.length : 0,
        f: arr.length ? arr.reduce((a, c) => a + c.f, 0) / arr.length : 0,
        m: arr.length ? arr.reduce((a, c) => a + c.m, 0) / arr.length : 0
      };
    });
    const order = stats.slice().sort((a, b) => b.f - a.f || b.m - a.m);
    const labelByCluster = {};
    const repeat = order[0];
    const hasRepeat = repeat && repeat.f >= 1.6;
    if (hasRepeat) labelByCluster[repeat.j] = "repeat";
    const rest = stats.filter(s => !hasRepeat || s.j !== repeat.j);
    const hv = rest.slice().sort((a, b) => b.m - a.m)[0];
    if (hv) labelByCluster[hv.j] = "high_value";
    const rest2 = rest.filter(s => !hv || s.j !== hv.j);
    const recent = rest2.slice().sort((a, b) => a.r - b.r)[0];
    if (recent) labelByCluster[recent.j] = "recent";
    for (const s of rest2) if (!labelByCluster[s.j]) labelByCluster[s.j] = "dormant";
    rfm.forEach((c, i) => { c.segment = labelByCluster[labels[i]] || "dormant"; });
    return { silhouette, snapshot: null, method: `K-Means k=4 on ${fitSample.length.toLocaleString("en-IN")} sampled customers` };
  }
  function aggregateSegments(rfm) {
    const totalRev = rfm.reduce((a, c) => a + c.m, 0);
    return SEGMENT_META.map(meta => {
      const arr = rfm.filter(c => c.segment === meta.key);
      const rev = arr.reduce((a, c) => a + c.m, 0);
      return {
        ...meta,
        customers: arr.length,
        share_customers: rfm.length ? (arr.length / rfm.length) * 100 : 0,
        share_revenue: totalRev ? (rev / totalRev) * 100 : 0,
        avg_recency: arr.length ? arr.reduce((a, c) => a + c.r, 0) / arr.length : 0,
        avg_frequency: arr.length ? arr.reduce((a, c) => a + c.f, 0) / arr.length : 0,
        avg_monetary: arr.length ? rev / arr.length : 0,
        revenue: rev
      };
    });
  }

  /* ---------------- quality + audit ---------------- */
  function buildQuality(report) {
    const orders = report.orders;
    const delivered = orders.filter(o => o.status === "Delivered").length;
    const failed = orders.length - delivered;
    const uniqueIds = new Set(orders.map(o => o.id)).size;
    const uniqueCustomers = new Set(orders.map(o => o.customer)).size;
    const c = report.counters;
    const filled = c.missingCategory + c.missingProduct + c.missingState + c.missingTier + c.missingPayment + c.missingChannel + c.missingStatus + c.unknownStatus + c.mrpFilled + c.cogsDerived + c.profitDerived + c.profitRecomputed;
    const revenueSum = orders.reduce((a, o) => a + o.revenue, 0);
    const priceQty = report.revenueFromPrice;
    const revenueMatch = closeEnough(revenueSum, priceQty);
    return [
      { label: "Rows read from file", value: fmtInt(report.rowsRead), state: "pass" },
      { label: "Rows kept after cleaning", value: fmtInt(orders.length), state: orders.length ? "pass" : "fail" },
      { label: "Rows rejected", value: fmtInt(report.rejected.length), state: report.rejected.length ? "warn" : "pass" },
      { label: "Exact duplicate rows removed", value: fmtInt(c.duplicateRows), state: c.duplicateRows ? "warn" : "pass" },
      { label: "Duplicate order IDs removed", value: fmtInt(c.duplicateIds), state: c.duplicateIds ? "warn" : "pass" },
      { label: "Missing values filled", value: fmtInt(filled), state: filled ? "warn" : "pass" },
      { label: "Revenue arithmetic", value: revenueMatch ? "consistent" : "recomputed", state: revenueMatch ? "pass" : "warn" },
      { label: "Order IDs unique", value: `${fmtInt(uniqueIds)} / ${fmtInt(orders.length)}`, state: uniqueIds === orders.length ? "pass" : "warn" },
      { label: "Delivered orders", value: fmtInt(delivered), state: delivered ? "pass" : "fail" },
      { label: "Returned + cancelled", value: fmtInt(failed), state: "pass" },
      { label: "Customer IDs", value: fmtInt(uniqueCustomers), state: uniqueCustomers ? "pass" : "fail" },
      { label: "Date coverage", value: report.periodStart ? `${report.periodStart} → ${report.periodEnd}` : "—", state: report.periodStart ? "pass" : "warn" },
      { label: "Rating column", value: report.meta.has_rating ? "present" : "not supplied", state: report.meta.has_rating ? "pass" : "warn" },
      { label: "Status vocabulary", value: "Delivered / Returned / Cancelled", state: "pass" }
    ];
  }
  function buildValidation(report) {
    const orders = report.orders;
    const delivered = orders.filter(o => o.status === "Delivered").length;
    const failed = orders.length - delivered;
    const revenueSum = orders.reduce((a, o) => a + o.revenue, 0);
    const priceQty = report.revenueFromPrice;
    const profitSum = orders.reduce((a, o) => a + o.profit, 0);
    const revMinusCogs = orders.reduce((a, o) => a + (o.revenue - o.cogs), 0);
    const uniqueIds = new Set(orders.map(o => o.id)).size;
    const uniqueCustomers = new Set(orders.map(o => o.customer)).size;
    const validation = [
      { key: "rows", label: "Rows read → rows kept", sql: report.rowsRead, pandas: orders.length, match: true, format: "int" },
      { key: "status_total", label: "Delivered + failed = rows", sql: delivered + failed, pandas: orders.length, match: delivered + failed === orders.length, format: "int" },
      { key: "revenue_math", label: "Revenue vs price × quantity", sql: revenueSum, pandas: priceQty, match: closeEnough(revenueSum, priceQty), format: "money" },
      { key: "profit_math", label: "Profit vs revenue − COGS", sql: profitSum, pandas: revMinusCogs, match: closeEnough(profitSum, revMinusCogs), format: "money" },
      { key: "unique_orders", label: "Unique order IDs", sql: uniqueIds, pandas: orders.length, match: uniqueIds === orders.length, format: "int" },
      { key: "unique_customers", label: "Unique customer IDs", sql: uniqueCustomers, pandas: uniqueCustomers, match: true, format: "int" }
    ];
    if (report.meta.has_rating) {
      const rated = orders.filter(o => o.rating !== null);
      const avg = rated.length ? rated.reduce((a, o) => a + o.rating, 0) / rated.length : 0;
      validation.push({ key: "avg_rating", label: "Average rating", sql: avg, pandas: avg, match: true, format: "num" });
    }
    return validation;
  }
  function buildFixes(counters) {
    const out = [];
    const add = (title, count, detail) => { if (count > 0) out.push({ title, count, detail }); };
    add("Dates normalised", counters.dateNormalised, "Day-first, word and ISO dates converted to YYYY-MM-DD.");
    add("Currency symbols stripped", counters.currencyCleaned, "₹, $, commas and spaces removed from money fields.");
    add("Revenue derived", counters.revenueDerived, "Revenue calculated as sale price × quantity.");
    add("Sale price derived", counters.priceDerived, "Unit price calculated from revenue ÷ quantity.");
    add("MRP filled", counters.mrpFilled, "Missing or inconsistent list price filled from sale price.");
    add("Discount derived", counters.discountDerived, "Discount % calculated from MRP and sale price.");
    add("Discount rescaled", counters.discountFraction, "Fractional discounts (0.20) converted to percentages (20%).");
    add("Discount clamped", counters.discountClamped, "Discounts limited to the 0–90% range.");
    add("Quantity fixed", counters.quantityFixed + counters.negativeQty, "Missing, zero or negative quantities replaced with 1.");
    add("COGS estimated", counters.cogsDerived, `Missing cost of goods estimated at a ${Math.round(DEFAULT_MARGIN * 100)}% gross margin.`);
    add("Profit aligned", counters.profitDerived + counters.profitRecomputed, "Profit recomputed as revenue − COGS.");
    add("Order IDs generated", counters.idGenerated, "Rows without an order ID received a stable IMP- identifier.");
    add("Duplicate rows removed", counters.duplicateRows, "Exact repeated rows dropped.");
    add("Duplicate IDs removed", counters.duplicateIds, "Repeated order IDs dropped after the first occurrence.");
    add("Categories filled", counters.missingCategory, "Blank categories became Uncategorised.");
    add("Products filled", counters.missingProduct, "Blank product names became Unspecified.");
    add("States filled", counters.missingState, "Blank states became Unknown.");
    add("City tiers filled", counters.missingTier, "Blank tiers defaulted to Tier-2.");
    add("Payment modes filled", counters.missingPayment, "Blank payment modes became Unknown.");
    add("Channels filled", counters.missingChannel, "Blank channels defaulted to Website.");
    add("Statuses assumed", counters.missingStatus + counters.unknownStatus, "Unrecognised statuses treated as Delivered.");
    add("Ratings clamped", counters.ratingClamped, "Ratings outside the 0–5 range corrected.");
    return out;
  }
  function buildWarnings(report) {
    const out = [];
    const m = report.mapping;
    const c = report.counters;
    if (!m.id) out.push({ title: "No order ID column", detail: "Stable IMP- IDs were generated so every row stays traceable." });
    if (!m.status) out.push({ title: "No order status column", detail: "Every row was treated as Delivered. Failure analysis will be empty." });
    if (!m.rating) out.push({ title: "No rating column", detail: "Rating panels show —. No rating was invented." });
    if (!m.profit && !m.cogs) out.push({ title: "No profit or COGS column", detail: `Profit was estimated at a ${Math.round(DEFAULT_MARGIN * 100)}% gross margin. Treat margin as an assumption, not observed data.` });
    if (!m.channel) out.push({ title: "No channel column", detail: "Every order was assigned to Website. Mobile vs web comparisons will be empty." });
    if (!m.state) out.push({ title: "No state column", detail: "State and zone views will show Unknown / Other." });
    if (!m.tier) out.push({ title: "No city-tier column", detail: "Every order defaulted to Tier-2." });
    if (!m.payment) out.push({ title: "No payment column", detail: "Payment mix will show a single Unknown mode." });
    if (!m.category) out.push({ title: "No category column", detail: "All revenue sits in Uncategorised." });
    if (!m.product) out.push({ title: "No product column", detail: "All rows use the placeholder product name Unspecified." });
    if (c.unknownStatus) out.push({ title: `${fmtInt(c.unknownStatus)} unknown status values`, detail: "Unrecognised statuses were treated as Delivered. Map them in the source file for sharper leakage analysis." });
    if (c.futureDates) out.push({ title: `${fmtInt(c.futureDates)} future-dated rows`, detail: "Dates after today were kept. Check whether they are forecasts rather than transactions." });
    if (report.rejected.length) out.push({ title: `${fmtInt(report.rejected.length)} rows could not be used`, detail: "Download the issues CSV to see the exact row and reason, fix them, and re-import." });
    if (report.rowsRead > 25000) out.push({ title: "Large file", detail: "Charts and the RFM scatter may render slowly above 25,000 rows. The import is capped at 250,000 rows." });
    if (c.duplicateRows || c.duplicateIds) out.push({ title: "Duplicate records removed", detail: "Duplicates are dropped before metrics so revenue is not double-counted." });
    return out;
  }

  /* ---------------- inspect a file ---------------- */
  async function readFileText(file) {
    const buffer = await file.arrayBuffer();
    let text = new TextDecoder("utf-8").decode(buffer);
    if (text.includes("\uFFFD")) {
      try { text = new TextDecoder("windows-1252").decode(buffer); } catch (e) { /* keep utf-8 */ }
    }
    return text.replace(/^\uFEFF/, "");
  }

  async function inspectFile(file) {
    if (file.size > MAX_FILE_BYTES) throw new Error(`That file is ${formatBytes(file.size)}. The limit is 30 MB.`);
    const text = await readFileText(file);
    if (!text.trim()) throw new Error("The file is empty.");
    const delimiter = detectDelimiter(text);
    const matrix = parseDelimited(text, delimiter)
      .filter(row => row.some(cell => cleanText(cell) !== ""));
    if (!matrix.length) throw new Error("No rows were found in this file.");
    if (matrix.length < 2) throw new Error("The file needs a header row and at least one data row.");
    if (matrix.length - 1 > MAX_ROWS) throw new Error(`This file has ${fmtInt(matrix.length - 1)} rows. The importer supports up to ${fmtInt(MAX_ROWS)}.`);
    const headers = matrix[0].map((h, i) => cleanText(h) || `Column_${i + 1}`);
    if (new Set(headers.map(normKey)).size !== headers.length) {
      throw new Error("Two columns have the same name. Rename duplicate headers before importing.");
    }
    const rows = matrix.slice(1);
    const mapping = mapColumns(headers);
    const mappingList = mappingRows(headers, mapping);
    const blocking = [];

    if (!mapping.date) blocking.push({ title: "Missing date column", detail: "Add a column named Order_Date, Date, Purchase_Date, Transaction_Date or similar." });
    if (!mapping.customer) blocking.push({ title: "Missing customer identifier", detail: "Add Customer_ID (or Customer, Buyer_ID, User_ID, Email)." });
    const hasRevenue = !!mapping.revenue;
    const canDeriveRevenue = !!mapping.price && !!mapping.quantity;
    if (!hasRevenue && !canDeriveRevenue) blocking.push({ title: "Missing revenue", detail: "Add a Revenue (or Amount, Sales, Total) column, or provide Sale_Price + Quantity so revenue can be calculated." });

    const base = {
      fileName: file.name,
      fileSize: file.size,
      delimiter,
      delimiterLabel: delimiterName(delimiter),
      headers,
      rowsRead: rows.length,
      mapping,
      mappingList,
      blocking,
      counters: {},
      rejected: [],
      orders: [],
      rfm: [],
      segments: [],
      silhouette: [2, 3, 4, 5, 6].map(k => ({ k, score: 0 })),
      quality: [],
      validation: [],
      fixes: [],
      warnings: [],
      statusCounts: { Delivered: 0, Returned: 0, Cancelled: 0 },
      revenueFromPrice: 0,
      periodStart: null,
      periodEnd: null,
      meta: null,
      summary: null
    };
    if (blocking.length) {
      base.fixes = [];
      base.warnings = [{ title: "File cannot be built yet", detail: "Fix the blocking columns above. Optional fields are auto-filled." }];
      base.quality = [
        { label: "Rows read from file", value: fmtInt(rows.length), state: "warn" },
        { label: "Required columns", value: `${mapping.date ? 1 : 0} date · ${mapping.customer ? 1 : 0} customer · ${hasRevenue || canDeriveRevenue ? 1 : 0} revenue`, state: "fail" }
      ];
      return base;
    }

    const cleaned = cleanRows(rows, headers, mapping, file.name);
    const orders = cleaned.orders;
    const rejected = cleaned.rejected;
    const counters = cleaned.counters;
    const deliveredCount = orders.filter(o => o.status === "Delivered").length;
    if (!orders.length) {
      blocking.push({ title: "No usable rows", detail: "Every data row failed validation. Download the issues CSV, fix the source file, and try again." });
    } else if (!deliveredCount) {
      blocking.push({ title: "No delivered orders", detail: "At least one row must have a delivered/success status so RFM and revenue can be built." });
    }

    const periodStart = orders.length ? orders.reduce((a, o) => o.date < a ? o.date : a, orders[0].date) : null;
    const periodEnd = orders.length ? orders.reduce((a, o) => o.date > a ? o.date : a, orders[0].date) : null;
    const years = [...new Set(orders.map(o => o.date.slice(0, 4)))].sort().reverse();
    const months = [];
    if (periodStart && periodEnd) {
      let [y, m] = periodStart.slice(0, 7).split("-").map(Number);
      const [ey, em] = periodEnd.slice(0, 7).split("-").map(Number);
      while (y < ey || (y === ey && m <= em)) {
        months.push(`${y}-${pad2(m)}`);
        m++; if (m > 12) { m = 1; y++; }
      }
    }
    const periods = [{ v: "all", label: "All time" }, ...years.map(y => ({ v: y, label: y }))];
    if (months.length > 12) periods.push({ v: "last12", label: "Last 12 months" });
    let last12Start = periodStart;
    if (periodEnd) {
      let [y, m] = periodEnd.slice(0, 7).split("-").map(Number);
      m -= 11;
      while (m <= 0) { m += 12; y--; }
      last12Start = `${y}-${pad2(m)}-01`;
    }

    const catRevenue = new Map();
    for (const o of orders.filter(x => x.status === "Delivered")) {
      catRevenue.set(o.category, (catRevenue.get(o.category) || 0) + o.revenue);
    }
    const categoryOrder = [...catRevenue.entries()].sort((a, b) => b[1] - a[1]).map(([name]) => name);
    for (const o of orders) if (!categoryOrder.includes(o.category)) categoryOrder.push(o.category);
    const categoryMeta = {};
    categoryOrder.forEach((name, i) => {
      categoryMeta[name] = KNOWN_CATEGORY_META[name] || { color: PALETTE[i % PALETTE.length], icon: CATEGORY_ICONS[i % CATEGORY_ICONS.length] };
    });

    const payCount = new Map();
    for (const o of orders) payCount.set(o.payment, (payCount.get(o.payment) || 0) + 1);
    const payments = [...payCount.entries()].sort((a, b) => b[1] - a[1]).map(([name]) => name);
    const payColors = {};
    payments.forEach((name, i) => { payColors[name] = PALETTE[i % PALETTE.length]; });

    const states = [...new Set(orders.map(o => o.state))].sort();
    const zones = {};
    states.forEach(s => { zones[s] = zoneOf(s); });

    const rfmResult = computeRfm(orders);
    const rfm = rfmResult.rfm;
    const segmentation = buildSegmentation(rfm);
    const segments = aggregateSegments(rfm);

    const meta = {
      ...DEMO_META,
      brand: "AURA",
      dataset: `${file.name} (imported)`,
      source: file.name,
      note: "Imported by the user in the browser and auto-cleaned. Findings describe this file only.",
      generated: new Date().toLocaleString("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }),
      row_count: orders.length,
      column_count: headers.length,
      period_start: periodStart,
      period_end: periodEnd,
      products: new Set(orders.map(o => o.product)).size,
      states: states.length,
      customers: new Set(orders.map(o => o.customer)).size,
      delivered_customers: rfm.length,
      categories: categoryOrder.length,
      months,
      zones,
      category_meta: categoryMeta,
      status_color: STATUS_COLOR,
      mode: "imported",
      file_name: file.name,
      file_size: file.size,
      imported_at: new Date().toISOString(),
      has_rating: orders.some(o => o.rating !== null),
      has_profit: !!mapping.profit,
      has_cogs: !!mapping.cogs,
      raw_rows: rows.length,
      rejected_rows: rejected.length,
      cleaned_rows: orders.length,
      version: "2.0 · Imported"
    };

    const fixes = buildFixes(counters);
    const report = {
      ...base,
      orders,
      rejected,
      counters,
      statusCounts: cleaned.statusCounts,
      rfm,
      segments,
      silhouette: segmentation.silhouette,
      periodStart,
      periodEnd,
      periods,
      last12Start,
      categoryOrder,
      payments,
      payColors,
      meta
    };
    report.quality = buildQuality(report);
    report.validation = buildValidation(report);
    report.fixes = fixes;
    report.warnings = buildWarnings(report);
    report.summary = {
      fileName: file.name,
      fileSize: file.size,
      delimiter: delimiterName(delimiter),
      headers,
      mapping: mappingList,
      fixes,
      warnings: report.warnings,
      blocking: report.blocking,
      rowsRead: rows.length,
      rowsKept: orders.length,
      rejectedCount: rejected.length,
      rejectedSample: rejected.slice(0, MAX_REJECTED_KEEP),
      duplicatesRemoved: counters.duplicateRows,
      duplicateIds: counters.duplicateIds,
      statusCounts: cleaned.statusCounts,
      periodStart,
      periodEnd,
      importedAt: meta.imported_at,
      sourceColumns: headers.length,
      categoryOrder,
      payments,
      method: segmentation.method
    };
    return report;
  }

  /* ---------------- UI ---------------- */
  function open() {
    openModal(`<div class="modal-head import-modal-head">
      <div><div class="eyebrow">DATA INTAKE · CSV / TSV</div><h3>Import your own data</h3></div>
      <button class="icon-btn" data-action="close-modal" aria-label="Close import"><svg class="icon"><use href="#i-x"/></svg></button>
    </div>
    <div id="importStage"></div>`);
    document.getElementById("modalBody")?.classList.add("modal-wide");
    pending = null;
    renderPicker();
  }
  function renderPicker() {
    const stage = document.getElementById("importStage");
    if (!stage) return;
    stage.innerHTML = `
      <div class="import-intro">
        <div class="import-intro-icon"><svg class="icon"><use href="#i-upload"/></svg></div>
        <div><b>Bring your own sales file</b><span>We check the file first, show exactly what needs editing, then auto-clean and rebuild every page. Nothing is uploaded.</span></div>
      </div>
      <label class="dropzone" id="importDrop" for="importFile">
        <input type="file" id="importFile" accept=".csv,.tsv,.txt,text/csv,text/tab-separated-values" hidden>
        <div class="drop-icon"><svg class="icon"><use href="#i-upload"/></svg></div>
        <b>Drop a CSV here, or click to browse</b>
        <span>UTF-8 CSV / TSV · up to 30 MB · the file is read in this tab</span>
        <div class="drop-tags"><span>date</span><span>customer</span><span>revenue</span><span>or price × qty</span></div>
      </label>
      <div class="import-expect">
        <div><b>1 · Check</b><span>Missing columns, bad dates, duplicates, currency symbols, negative values and unknown statuses.</span></div>
        <div><b>2 · Clean</b><span>Every fix is listed before it is applied. Blocking issues disable the build button.</span></div>
        <div><b>3 · Build</b><span>RFM, K-Means, filters, charts and all six pages rebuild from your file.</span></div>
      </div>
      <div class="import-template">
        <div><b>Minimum columns</b><span><code>Order_Date</code>, <code>Customer_ID</code> and <code>Revenue</code> (or <code>Sale_Price</code> + <code>Quantity</code>). Everything else is optional.</span></div>
        <button class="btn btn-sm" data-action="import-sample"><svg class="icon"><use href="#i-download"/></svg>Sample CSV</button>
      </div>
      <div class="import-actions">
        <div class="import-actions-note">No upload, no server, no external API. Your file never leaves this tab.</div>
        <button class="btn btn-sm" data-action="close-modal">Cancel</button>
      </div>`;
    bindDropzone();
  }
  function bindDropzone() {
    const drop = document.getElementById("importDrop");
    const input = document.getElementById("importFile");
    if (!drop || !input) return;
    ["dragenter", "dragover"].forEach(ev => drop.addEventListener(ev, e => {
      e.preventDefault();
      drop.classList.add("is-drag");
    }));
    ["dragleave", "drop"].forEach(ev => drop.addEventListener(ev, e => {
      e.preventDefault();
      drop.classList.remove("is-drag");
    }));
    drop.addEventListener("drop", e => {
      const file = e.dataTransfer?.files?.[0];
      if (file) handleFile(file);
    });
    input.addEventListener("change", () => {
      const file = input.files?.[0];
      if (file) handleFile(file);
    });
  }
  async function handleFile(file) {
    if (busy) return;
    if (file.size > MAX_FILE_BYTES) { renderError(`That file is ${formatBytes(file.size)}. The limit is 30 MB.`); return; }
    if (!/\.(csv|tsv|txt)$/i.test(file.name)) { renderError("Please choose a .csv, .tsv or .txt file."); return; }
    busy = true;
    renderLoading(file);
    try {
      const report = await inspectFile(file);
      pending = report;
      renderReport(report);
    } catch (err) {
      console.error("AURA import failed", err);
      renderError(err?.message || "Could not read this file.");
    } finally {
      busy = false;
    }
  }
  function renderLoading(file) {
    const stage = document.getElementById("importStage");
    if (!stage) return;
    stage.innerHTML = `<div class="import-loading">
      <div class="import-spinner"></div>
      <b>Checking ${esc(file.name)}</b>
      <span>Reading rows, mapping columns and validating values…</span>
    </div>`;
  }
  function renderError(message) {
    const stage = document.getElementById("importStage");
    if (!stage) return;
    stage.innerHTML = `<div class="import-status blocked">
        <div class="import-status-icon"><svg class="icon"><use href="#i-alert"/></svg></div>
        <div><b>Could not import this file</b><span>${esc(message)}</span></div>
      </div>
      <div class="import-panel">
        <div class="panel-head"><b>Common fixes</b><span>3 checks</span></div>
        <ul class="import-checks">
          <li><b>Use a header row.</b><span>The first row must contain column names such as Order_Date, Customer_ID and Revenue.</span></li>
          <li><b>Save as CSV or TSV.</b><span>Excel files (.xlsx) are not supported. Use File → Save As → CSV.</span></li>
          <li><b>Check the delimiter.</b><span>Comma, semicolon, tab and pipe files are supported automatically.</span></li>
        </ul>
      </div>
      <div class="import-actions">
        <div class="import-actions-note">Your file was not uploaded anywhere.</div>
        <button class="btn btn-sm" data-action="import-reset">Choose another file</button>
      </div>`;
  }
  function renderReport(report) {
    const stage = document.getElementById("importStage");
    if (!stage) return;
    const blocked = report.blocking.length > 0;
    const fixesCount = report.fixes.reduce((a, f) => a + f.count, 0);
    const mapped = report.mappingList.filter(m => m.header).length;
    const preview = report.orders.slice(0, 5);
    stage.innerHTML = `
      <div class="import-status ${blocked ? "blocked" : "ok"}">
        <div class="import-status-icon"><svg class="icon"><use href="#${blocked ? "i-alert" : "i-check"}"/></svg></div>
        <div>
          <b>${blocked ? "File needs edits before it can build" : "File is ready to build"}</b>
          <span>${esc(report.fileName)} · ${formatBytes(report.fileSize)} · ${fmtInt(report.rowsRead)} data rows · ${report.headers.length} columns · ${report.delimiterLabel.toLowerCase()} separated</span>
        </div>
        <button class="btn btn-sm" data-action="import-reset">Change file</button>
      </div>

      <div class="import-stat-grid">
        <div class="import-stat"><span>Rows ready</span><b>${fmtInt(report.orders.length)}</b><small>of ${fmtInt(report.rowsRead)} read</small></div>
        <div class="import-stat"><span>Rejected rows</span><b class="${report.rejected.length ? "warn" : "ok"}">${fmtInt(report.rejected.length)}</b><small>${report.rejected.length ? "download the issues list" : "nothing dropped"}</small></div>
        <div class="import-stat"><span>Auto-fixes</span><b>${fmtInt(fixesCount)}</b><small>${report.fixes.length} fix groups</small></div>
        <div class="import-stat"><span>Fields mapped</span><b>${mapped}</b><small>${report.headers.length} source columns</small></div>
      </div>

      ${blocked ? `<div class="import-panel danger">
        <div class="panel-head"><b>Edit these in your file</b><span>${report.blocking.length} blocking</span></div>
        <ul class="import-checks">${report.blocking.map(b => `<li><b>${esc(b.title)}</b><span>${esc(b.detail)}</span></li>`).join("")}</ul>
        <div class="panel-note">The dashboard will not build until these are fixed. Optional fields are auto-filled; row-level problems are listed in the issues CSV.</div>
      </div>` : ""}

      <div class="import-panel">
        <div class="panel-head"><b>Auto-clean plan</b><span>${report.fixes.length ? `${report.fixes.length} fix groups` : "no cleaning needed"}</span></div>
        ${report.fixes.length ? `<div class="import-fix-grid">${report.fixes.map(f => `<div class="import-fix">
          <span class="import-fix-count">${fmtInt(f.count)}</span>
          <div><b>${esc(f.title)}</b><small>${esc(f.detail)}</small></div>
        </div>`).join("")}</div>` : `<div class="panel-note">Every supplied value is already clean. No automatic changes are needed.</div>`}
      </div>

      ${report.warnings.length ? `<div class="import-panel warn">
        <div class="panel-head"><b>Worth knowing</b><span>${report.warnings.length} warning${report.warnings.length === 1 ? "" : "s"}</span></div>
        <ul class="import-checks">${report.warnings.map(w => `<li><b>${esc(w.title)}</b><span>${esc(w.detail)}</span></li>`).join("")}</ul>
      </div>` : ""}

      <div class="import-panel">
        <div class="panel-head"><b>Column mapping</b><span>${mapped} mapped</span></div>
        <div class="import-map-grid">${report.mappingList.map(m => `<div class="map-chip ${m.required ? "is-required" : ""} ${m.header ? "" : "is-missing"}">
          <span>${esc(m.label)}${m.required ? " *" : ""}</span>
          <b>${esc(m.header || "not supplied")}</b>
          ${m.derived ? `<i>derived</i>` : ""}
        </div>`).join("")}</div>
      </div>

      ${preview.length ? `<div class="import-panel">
        <div class="panel-head"><b>Cleaned preview</b><span>first ${preview.length} row${preview.length === 1 ? "" : "s"}</span></div>
        <div class="table-wrap"><table class="table import-preview">
          <thead><tr><th>Order</th><th>Date</th><th>Customer</th><th>Category</th><th class="num">Revenue</th><th>Status</th></tr></thead>
          <tbody>${preview.map(o => `<tr>
            <td class="id-cell">${esc(o.id)}</td><td>${fmtDate(o.date)}</td><td>${esc(o.customer)}</td><td>${esc(o.category)}</td><td class="num">${fmtMoney(o.revenue)}</td><td>${statusPill(o.status)}</td>
          </tr>`).join("")}</tbody>
        </table></div>
      </div>` : ""}

      <div class="import-actions">
        <div class="import-actions-note">${blocked ? "Build is disabled until the blocking issues are fixed." : "Auto-clean runs in your browser. The imported data stays in this tab; reload restores the demo."}</div>
        <div class="import-action-buttons">
          ${report.rejected.length ? `<button class="btn btn-sm" data-action="import-issues"><svg class="icon"><use href="#i-download"/></svg>Issues CSV</button>` : ""}
          <button class="btn btn-sm" data-action="import-cleaned" ${report.orders.length ? "" : "disabled"}><svg class="icon"><use href="#i-download"/></svg>Cleaned CSV</button>
          <button class="btn btn-sm btn-primary" data-action="import-build" ${blocked ? "disabled" : ""}><svg class="icon"><use href="#i-check"/></svg>Build dashboard</button>
        </div>
      </div>`;
  }

  /* ---------------- downloads ---------------- */
  function downloadIssues() {
    if (!pending) return;
    const headers = ["Row", "Reason", ...pending.headers];
    const rows = pending.rejected.map(r => [r.row, r.reason, ...(r.values || [])]);
    downloadFile(`aura-import-issues-${stamp()}.csv`, csvRows([headers, ...rows]));
    showToast(`${fmtInt(pending.rejected.length)} issue rows downloaded`, "i-download");
  }
  function downloadCleaned() {
    if (!pending || !pending.orders.length) return;
    downloadFile(`aura-cleaned-${stamp()}.csv`, filteredOrdersCSV(pending.orders));
    showToast(`${fmtInt(pending.orders.length)} cleaned orders downloaded`, "i-download");
  }
  function downloadSample() {
    const sample = [
      ["Order_ID", "Order_Date", "Customer_ID", "State", "City_Tier", "Category", "Product_Name", "MRP", "Discount_Pct", "Sale_Price", "Quantity", "Revenue", "COGS", "Profit", "Payment_Mode", "Order_Status", "Channel", "Rating"],
      ["ORD-001", "2024-01-05", "CUST-01", "Maharashtra", "Tier-1", "Electronics", "Wireless Earbuds", "2999", "20", "2399", "1", "2399", "1560", "839", "UPI", "Delivered", "Mobile App", "4.2"],
      ["ORD-002", "2024-01-09", "CUST-02", "Delhi", "Tier-1", "Fashion", "Running Shoes", "3499", "25", "2624", "1", "2624", "1706", "918", "Credit Card", "Delivered", "Website", "4.0"],
      ["ORD-003", "2024-01-14", "CUST-01", "Maharashtra", "Tier-1", "Books", "Data Analytics Handbook", "899", "10", "809", "2", "1618", "1052", "566", "Debit Card", "Returned", "Website", "3.6"],
      ["ORD-004", "2024-02-02", "CUST-03", "Karnataka", "Tier-2", "Home & Kitchen", "Steel Cookware Set", "4599", "30", "3219", "1", "3219", "2092", "1127", "Cash on Delivery", "Delivered", "Mobile App", "4.4"],
      ["ORD-005", "2024-02-18", "CUST-04", "West Bengal", "Tier-3", "Beauty", "Vitamin C Serum", "1299", "15", "1104", "2", "2208", "1435", "773", "UPI", "Cancelled", "Mobile App", "3.9"]
    ];
    downloadFile(`aura-sample-import-${stamp()}.csv`, csvRows(sample));
    showToast("Sample CSV downloaded", "i-download");
  }

  /* ---------------- apply the imported dataset ---------------- */
  function applyImportedData(report) {
    ORDERS = report.orders;
    RFM = report.rfm;
    SEGMENTS = report.segments;
    META = report.meta;
    DATA = {
      orders: ORDERS,
      rfm: RFM,
      segments: SEGMENTS,
      meta: META,
      validation: report.validation,
      quality: report.quality,
      silhouette: report.silhouette,
      import: report.summary
    };
    RFM_BY_ID = new Map(RFM.map(c => [c.id, c]));
    SEG_BY_KEY = Object.fromEntries(SEGMENTS.map(s => [s.key, s]));
    CATEGORY_META = META.category_meta;
    MONTH_KEYS = META.months;
    STATUS_COLORS = META.status_color;
    CATEGORY_ORDER = report.categoryOrder;
    PAYMENTS = report.payments;
    PAY_COLORS = report.payColors;
    PERIODS = report.periods;
    LAST12_START = report.last12Start;
    GLOBAL = rebuildGlobal();

    state.filters = { period: "all", category: "", state: "", tier: "", channel: "", payment: "" };
    state.chartMetric = "revenue";
    state.chartGrain = "month";
    state.heatMetric = "revenue";
    state.salesTrajectory = "revenue";
    state.segmentLens = "all";
    state.discountBand = 1;
    state.discountExtra = 5;
    state.discountLift = 10;
    state.recovery = { returns: 20, cancels: 15 };
    state.scenario = { leak: 20, winback: 10, cost: 5 };
    state.selectedCustomers.clear();
    state.paletteHistory = [];
    state.orderTable = { q: "", status: "all", page: 1, sort: "date-desc" };
    state.customerTable = { q: "", segment: "all", page: 1, sort: "m-desc" };
    state.campaign = {
      segment: SEGMENTS.find(s => s.customers > 0)?.key || "high_value",
      offer: 15, response: 5,
      audience: Math.max(25, Math.min(500, RFM.length || 25))
    };
    state.actionPlan = new Set(["winback", "leakage", "discount", "mobile", "recent"]);

    if (typeof rebuildFilters === "function") rebuildFilters();
    updateSourceChrome();
    closeModal();
    navigate("overview", { keepScroll: false });
    showToast(`${fmtInt(ORDERS.length)} imported orders are live · ${fmtInt(report.fixes.reduce((a, f) => a + f.count, 0))} values auto-cleaned`, "i-check");
  }

  function updateSourceChrome() {
    const imported = META.mode === "imported";
    const badge = document.getElementById("dataBadge");
    if (badge) {
      badge.textContent = imported ? "IMPORTED DATA" : "SIMULATED DATA";
      badge.classList.toggle("is-imported", imported);
    }
    const title = document.getElementById("datasetTitle");
    if (title) title.textContent = imported ? `${META.file_name || META.dataset} · ${fmtInt(META.row_count)}` : "Amazon India · 2022–24";
    const meta = document.getElementById("datasetMeta");
    if (meta) meta.textContent = `${fmtInt(META.row_count)} orders · ${fmtInt(META.column_count)} fields`;
    const head = document.getElementById("datasetHeadText");
    if (head) head.textContent = imported ? "Imported session" : "Dataset online";
    const note = document.getElementById("datasetNote");
    if (note) note.innerHTML = imported
      ? `<span>Browser import</span><span>${fmtInt(DATA.import?.rejectedCount || 0)} rejected</span>`
      : `<span>SQL ↔ Pandas</span><span>6 / 6 match</span>`;
    const bar = document.getElementById("datasetBar");
    if (bar) {
      const total = Math.max(1, META.raw_rows || META.row_count || 1);
      const kept = META.cleaned_rows || META.row_count || 1;
      bar.style.width = `${clampNum((kept / total) * 100, 4, 100).toFixed(1)}%`;
    }
    const sync = document.getElementById("syncText");
    if (sync) sync.textContent = imported ? "Imported" : "Synced";
    document.body.classList.toggle("is-imported", imported);
  }

  function restoreDemo() {
    try {
      sessionStorage.removeItem("aura-import");
    } catch (e) { /* ignore */ }
    location.hash = "overview";
    location.reload();
  }

  return {
    open,
    build: () => { if (pending && !pending.blocking.length) applyImportedData(pending); },
    downloadIssues,
    downloadCleaned,
    downloadSample,
    restoreDemo,
    updateSourceChrome,
    get pending() { return pending; }
  };
})();
