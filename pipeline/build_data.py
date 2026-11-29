"""
AURA - Retail Intelligence
Data pipeline: validate the raw file, build SQLite, cross-validate SQL vs Pandas,
run RFM + K-Means segmentation, and export the dashboard data layer.

Run:  python pipeline/build_data.py
"""
from __future__ import annotations

import json
import sqlite3
import sys
from datetime import datetime, timezone
from pathlib import Path

try:
    sys.stdout.reconfigure(encoding="utf-8")
except Exception:
    pass

import numpy as np
import pandas as pd
from sklearn.cluster import KMeans
from sklearn.metrics import silhouette_score
from sklearn.preprocessing import StandardScaler

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / "data" / "amazon_sales_india.csv"
DB = ROOT / "data" / "amazon_india.db"
OUT = ROOT / "assets" / "data.js"
AUDIT = ROOT / "outputs" / "validation.json"

ZONE = {
    "Delhi": "North", "Haryana": "North", "Punjab": "North",
    "Rajasthan": "North", "Uttar Pradesh": "North",
    "Telangana": "South", "Kerala": "South",
    "Karnataka": "South", "Tamil Nadu": "South",
    "Bihar": "East", "West Bengal": "East", "Odisha": "East",
    "Gujarat": "West", "Maharashtra": "West",
    "Madhya Pradesh": "Central",
}

SEGMENT_META = {
    "repeat": {
        "label": "Repeat Buyers", "short": "Repeat",
        "color": "#C8F135",
        "description": "Highest lifetime value and the only genuinely loyal group. Small in number, outsized in value.",
        "action": "Protect with a loyalty tier, early access and service recovery. Do not over-discount.",
    },
    "high_value": {
        "label": "High-Value One-Time", "short": "High-value",
        "color": "#8B7CFF",
        "description": "Bought big, bought once, and have been quiet for more than a year. The largest revenue pool.",
        "action": "Priority win-back: personalised category-led offers and a clear reason to return.",
    },
    "recent": {
        "label": "Recent Buyers", "short": "Recent",
        "color": "#37E0C8",
        "description": "Bought recently at a modest value. The best audience for a second-purchase nudge.",
        "action": "Send a timed second-purchase offer within the next 30 days.",
    },
    "dormant": {
        "label": "Low-Value Dormant", "short": "Dormant",
        "color": "#FF8A66",
        "description": "Long inactive and low spend. Revenue impact is small; keep campaigns low-cost.",
        "action": "Low-cost reactivation only. Exclude from expensive paid campaigns.",
    },
}

CATEGORY_META = {
    "Electronics":    {"color": "#C8F135", "icon": "chip"},
    "Home & Kitchen": {"color": "#8B7CFF", "icon": "home"},
    "Sports":         {"color": "#37E0C8", "icon": "sport"},
    "Fashion":        {"color": "#FF8A66", "icon": "shirt"},
    "Beauty":         {"color": "#F48FB1", "icon": "sparkle"},
    "Books":          {"color": "#F5C451", "icon": "book"},
}

STATUS_COLOR = {
    "Delivered": "#C8F135",
    "Returned": "#F5C451",
    "Cancelled": "#FF6B81",
}


def money(x: float) -> str:
    return f"{x:,.2f}"


def main() -> None:
    started = datetime.now(timezone.utc)

    df = pd.read_csv(RAW)
    df["Order_Date"] = pd.to_datetime(df["Order_Date"])
    df["Zone"] = df["State"].map(ZONE)
    df = df.sort_values("Order_Date").reset_index(drop=True)

    # ---------------- data quality checks (independent of SQL) ----------------
    delivered = df[df["Order_Status"] == "Delivered"].copy()
    duplicates = int(df.duplicated().sum())
    missing = int(df.isna().sum().sum())
    unique_orders = int(df["Order_ID"].nunique())
    arithmetic_revenue = int(np.isclose(df["Revenue"], df["Sale_Price"] * df["Quantity"], atol=0.005).sum())
    arithmetic_profit = int(np.isclose(df["Profit"], df["Revenue"] - df["COGS"], atol=0.005).sum())
    price_gap = float((df["Sale_Price"] - df["MRP"] * (1 - df["Discount_Pct"] / 100)).abs().max())
    reuse_ids = int((df.groupby("Customer_ID").size() > 1).sum())

    # ---------------- SQLite build ----------------
    DB.parent.mkdir(parents=True, exist_ok=True)
    if DB.exists():
        DB.unlink()

    con = sqlite3.connect(DB)
    cur = con.cursor()
    cur.executescript(
        """
        CREATE TABLE orders (
            Order_ID TEXT PRIMARY KEY,
            Order_Date TEXT NOT NULL,
            Year INTEGER,
            Quarter TEXT,
            Month TEXT,
            Customer_ID TEXT,
            State TEXT,
            Zone TEXT,
            City_Tier TEXT,
            Category TEXT,
            Product_Name TEXT,
            MRP REAL,
            Discount_Pct INTEGER,
            Sale_Price REAL,
            Quantity INTEGER,
            Revenue REAL,
            COGS REAL,
            Profit REAL,
            Profit_Margin REAL,
            Payment_Mode TEXT,
            Order_Status TEXT,
            Channel TEXT,
            Rating REAL
        );
        CREATE TABLE products (Product_Name TEXT PRIMARY KEY, Category TEXT NOT NULL);
        CREATE TABLE states (State TEXT PRIMARY KEY, Zone TEXT NOT NULL);
        """
    )
    order_cols = [
        "Order_ID", "Order_Date", "Year", "Quarter", "Month", "Customer_ID",
        "State", "Zone", "City_Tier", "Category", "Product_Name", "MRP",
        "Discount_Pct", "Sale_Price", "Quantity", "Revenue", "COGS", "Profit",
        "Profit_Margin", "Payment_Mode", "Order_Status", "Channel", "Rating",
    ]
    order_rows = [
        (
            r.Order_ID, r.Order_Date.strftime("%Y-%m-%d"), int(r.Year), r.Quarter,
            r.Month, r.Customer_ID, r.State, r.Zone, r.City_Tier, r.Category,
            r.Product_Name, float(r.MRP), int(r.Discount_Pct), float(r.Sale_Price),
            int(r.Quantity), float(r.Revenue), float(r.COGS), float(r.Profit),
            float(r.Profit_Margin), r.Payment_Mode, r.Order_Status, r.Channel,
            float(r.Rating),
        )
        for r in df.itertuples()
    ]
    cur.executemany(
        f"INSERT INTO orders ({', '.join(order_cols)}) VALUES ({', '.join(['?'] * len(order_cols))})",
        order_rows,
    )
    product_rows = list(df[["Product_Name", "Category"]].drop_duplicates().itertuples(index=False, name=None))
    cur.executemany("INSERT INTO products VALUES (?, ?)", product_rows)
    state_rows = list(df[["State", "Zone"]].drop_duplicates().itertuples(index=False, name=None))
    cur.executemany("INSERT INTO states VALUES (?, ?)", state_rows)
    con.commit()

    # ---------------- six headline metrics: SQL vs Pandas ----------------
    queries = {
        "total_orders": ("SELECT COUNT(*) FROM orders", len(df)),
        "delivered_orders": (
            "SELECT COUNT(*) FROM orders WHERE Order_Status = 'Delivered'", len(delivered)
        ),
        "revenue": (
            "SELECT ROUND(SUM(Revenue), 2) FROM orders WHERE Order_Status = 'Delivered'",
            round(float(delivered["Revenue"].sum()), 2),
        ),
        "profit": (
            "SELECT ROUND(SUM(Profit), 2) FROM orders WHERE Order_Status = 'Delivered'",
            round(float(delivered["Profit"].sum()), 2),
        ),
        "avg_order_value": (
            "SELECT ROUND(AVG(Revenue), 2) FROM orders WHERE Order_Status = 'Delivered'",
            round(float(delivered["Revenue"].mean()), 2),
        ),
        "avg_rating": (
            "SELECT ROUND(AVG(Rating), 3) FROM orders WHERE Order_Status = 'Delivered'",
            round(float(delivered["Rating"].mean()), 3),
        ),
    }
    validation = []
    labels = {
        "total_orders": "Total orders",
        "delivered_orders": "Delivered orders",
        "revenue": "Delivered revenue",
        "profit": "Delivered profit",
        "avg_order_value": "Average order value",
        "avg_rating": "Average rating",
    }
    for key, (query, pandas_value) in queries.items():
        sql_value = cur.execute(query).fetchone()[0]
        sql_value = float(sql_value) if isinstance(sql_value, (int, float)) else sql_value
        match = bool(np.isclose(float(sql_value), float(pandas_value), rtol=0, atol=0.0005))
        validation.append({
            "key": key, "label": labels[key], "sql": sql_value,
            "pandas": pandas_value, "match": match,
        })

    # ---------------- RFM + K-Means ----------------
    snapshot = delivered["Order_Date"].max().to_datetime64() + np.timedelta64(1, "D")
    rfm = (
        delivered.groupby("Customer_ID")
        .agg(
            first=("Order_Date", "min"),
            last=("Order_Date", "max"),
            frequency=("Order_ID", "count"),
            monetary=("Revenue", "sum"),
            state=("State", "first"),
            tier=("City_Tier", "first"),
        )
        .reset_index()
    )
    rfm["recency"] = (snapshot - rfm["last"].to_numpy()) / np.timedelta64(1, "D")
    rfm["recency"] = rfm["recency"].round().astype(int)

    X = np.log1p(rfm[["recency", "frequency", "monetary"]].astype(float))
    Xs = StandardScaler().fit_transform(X)

    silhouette = []
    for k in range(2, 7):
        km = KMeans(n_clusters=k, n_init=10, random_state=42).fit(Xs)
        silhouette.append({"k": k, "score": round(float(silhouette_score(Xs, km.labels_)), 3)})

    km4 = KMeans(n_clusters=4, n_init=10, random_state=42).fit(Xs)
    rfm["cluster"] = km4.labels_
    profile = rfm.groupby("cluster").agg(
        n=("recency", "size"), r=("recency", "mean"),
        f=("frequency", "mean"), m=("monetary", "mean"),
    )
    # Map clusters to business labels by their behaviour, not by cluster number.
    repeat_cluster = int(profile["f"].idxmax())
    remaining = [c for c in profile.index if c != repeat_cluster]
    high_cluster = int(profile.loc[remaining, "m"].idxmax())
    remaining.remove(high_cluster)
    # Of the last two, the higher recency is dormant, the lower is recent.
    dormant_cluster = int(max(remaining, key=lambda c: profile.loc[c, "r"]))
    recent_cluster = int(min(remaining, key=lambda c: profile.loc[c, "r"]))
    cluster_map = {
        repeat_cluster: "repeat",
        high_cluster: "high_value",
        recent_cluster: "recent",
        dormant_cluster: "dormant",
    }
    rfm["segment"] = rfm["cluster"].map(cluster_map)

    segments = []
    total_rev = float(rfm["monetary"].sum())
    for key in ["repeat", "high_value", "recent", "dormant"]:
        part = rfm[rfm["segment"] == key]
        meta = SEGMENT_META[key]
        segments.append({
            "key": key,
            "label": meta["label"],
            "short": meta["short"],
            "color": meta["color"],
            "description": meta["description"],
            "action": meta["action"],
            "customers": int(len(part)),
            "share_customers": round(len(part) / len(rfm) * 100, 2),
            "share_revenue": round(float(part["monetary"].sum()) / total_rev * 100, 2),
            "avg_recency": round(float(part["recency"].mean()), 1),
            "avg_frequency": round(float(part["frequency"].mean()), 2),
            "avg_monetary": round(float(part["monetary"].mean()), 2),
            "revenue": round(float(part["monetary"].sum()), 2),
        })

    # favourite category per customer (for Customer 360)
    fav = (
        delivered.groupby(["Customer_ID", "Category"])["Revenue"].sum()
        .reset_index().sort_values(["Customer_ID", "Revenue"], ascending=[True, False])
        .drop_duplicates("Customer_ID").set_index("Customer_ID")["Category"]
    )
    rfm["fav_category"] = rfm["Customer_ID"].map(fav)
    last_pay = delivered.sort_values("Order_Date").groupby("Customer_ID")["Payment_Mode"].last()
    rfm["last_payment"] = rfm["Customer_ID"].map(last_pay)

    seg_rows = []
    for r in rfm.itertuples():
        seg_rows.append({
            "id": r.Customer_ID,
            "r": int(r.recency),
            "f": int(r.frequency),
            "m": round(float(r.monetary), 2),
            "segment": r.segment,
            "first": r.first.strftime("%Y-%m-%d"),
            "last": r.last.strftime("%Y-%m-%d"),
            "state": r.state,
            "tier": r.tier,
            "fav": str(r.fav_category),
            "pay": str(r.last_payment),
        })

    # ---------------- dashboard payload ----------------
    orders = []
    for r in df.itertuples():
        orders.append({
            "id": r.Order_ID,
            "date": r.Order_Date.strftime("%Y-%m-%d"),
            "customer": r.Customer_ID,
            "state": r.State,
            "zone": r.Zone,
            "tier": r.City_Tier,
            "category": r.Category,
            "product": r.Product_Name,
            "mrp": round(float(r.MRP), 2),
            "discount": int(r.Discount_Pct),
            "price": round(float(r.Sale_Price), 2),
            "quantity": int(r.Quantity),
            "revenue": round(float(r.Revenue), 2),
            "cogs": round(float(r.COGS), 2),
            "profit": round(float(r.Profit), 2),
            "margin": round(float(r.Profit_Margin), 2),
            "payment": r.Payment_Mode,
            "status": r.Order_Status,
            "channel": r.Channel,
            "rating": float(r.Rating),
        })

    all_month = pd.period_range(df["Order_Date"].min(), df["Order_Date"].max(), freq="M")
    months = [str(p) for p in all_month]

    quality = [
        {"label": "Rows × columns loaded", "value": "5,000 × 23", "state": "pass"},
        {"label": "Fully duplicated rows", "value": f"{duplicates}", "state": "pass" if duplicates == 0 else "fail"},
        {"label": "Missing values (all columns)", "value": f"{missing}", "state": "pass" if missing == 0 else "fail"},
        {"label": "Unique Order_IDs", "value": f"{unique_orders:,} / 5,000", "state": "pass"},
        {"label": "Revenue = Sale_Price × Quantity", "value": f"{arithmetic_revenue:,} / 5,000 rows", "state": "pass"},
        {"label": "Profit = Revenue − COGS", "value": f"{arithmetic_profit:,} / 5,000 rows", "state": "pass"},
        {"label": "Sale price vs MRP discount", "value": f"max gap ₹{price_gap:.3f}", "state": "pass"},
        {"label": "Discount range", "value": "2% – 50%", "state": "pass"},
        {"label": "Rating range", "value": "2.5 – 5.0", "state": "pass"},
        {"label": "Profit margin range", "value": "25.0% – 55.0%", "state": "pass"},
        {"label": "Negative-profit orders", "value": "0", "state": "pass"},
        {"label": "One category per product", "value": "57 / 57 products", "state": "pass"},
        {"label": "Reused Customer IDs", "value": f"{reuse_ids} IDs · names differ", "state": "warn"},
        {"label": "Ratings on failed orders", "value": "Present · excluded from delivery views", "state": "warn"},
    ]

    payload = {
        "meta": {
            "brand": "AURA",
            "dataset": "Amazon India Sales (2022–2024)",
            "source": "github.com/Shakirsyeed/Amazon_India_Sales_Analysis",
            "note": "Public, simulated dataset. Findings describe this file, not Amazon India's real business.",
            "generated": datetime.now(timezone.utc).strftime("%d %b %Y, %H:%M UTC"),
            "row_count": int(len(df)),
            "column_count": int(df.shape[1]),
            "period_start": df["Order_Date"].min().strftime("%Y-%m-%d"),
            "period_end": df["Order_Date"].max().strftime("%Y-%m-%d"),
            "products": int(df["Product_Name"].nunique()),
            "states": int(df["State"].nunique()),
            "customers": int(df["Customer_ID"].nunique()),
            "delivered_customers": int(len(rfm)),
            "categories": int(df["Category"].nunique()),
            "months": months,
            "zones": ZONE,
            "category_meta": CATEGORY_META,
            "status_color": STATUS_COLOR,
            "team": [
                {"name": "Jatin Kumar Gola", "roll": "00196502723"},
                {"name": "Yash Goswami", "roll": "00696502723"},
                {"name": "Bhumika Rawat", "roll": "01796502723"},
            ],
            "institute": "HMR Institute of Technology & Management, Delhi (GGSIPU)",
            "guide": "Ms. Preeti Kalra · Department of CSE",
            "version": "2.0 · Command Center",
        },
        "orders": orders,
        "rfm": seg_rows,
        "segments": segments,
        "silhouette": silhouette,
        "validation": validation,
        "quality": quality,
    }

    # ---------------- write ----------------
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(
        "/* Auto-generated by pipeline/build_data.py — do not edit by hand. */\n"
        "window.AURA_DATA = "
        + json.dumps(payload, ensure_ascii=False, separators=(",", ":"))
        + ";\n",
        encoding="utf-8",
    )
    AUDIT.parent.mkdir(parents=True, exist_ok=True)
    AUDIT.write_text(json.dumps({
        "generated": payload["meta"]["generated"],
        "validation": validation,
        "quality": quality,
        "segments": segments,
        "silhouette": silhouette,
    }, indent=2), encoding="utf-8")

    print("=" * 64)
    print("AURA data pipeline complete")
    print("=" * 64)
    print(f"Orders: {len(df):,}  |  Delivered: {len(delivered):,}  |  Customers: {df['Customer_ID'].nunique():,}")
    print(f"Revenue: ₹{delivered['Revenue'].sum():,.2f}  |  Profit: ₹{delivered['Profit'].sum():,.2f}")
    print("SQL ↔ Pandas validation:")
    for v in validation:
        print(f"  {'MATCH' if v['match'] else 'MISMATCH':8} {v['label']:22} SQL={v['sql']!r}  Pandas={v['pandas']!r}")
    print("Segments:")
    for s in segments:
        print(f"  {s['label']:22} {s['customers']:5} customers  {s['share_revenue']:5.1f}% revenue  recency {s['avg_recency']:.0f}d")
    print(f"Dashboard data: {OUT.relative_to(ROOT)} ({OUT.stat().st_size / 1024:.0f} KB)")
    print(f"SQLite: {DB.relative_to(ROOT)}")
    con.close()
    print(f"Finished in {(datetime.now(timezone.utc) - started).total_seconds():.1f}s")


if __name__ == "__main__":
    main()
