"""ML layer: RFM features, churn (RandomForest), segmentation (KMeans),
CLV (GradientBoosting), anomaly detection (IsolationForest), sentiment (VADER)."""
import os, joblib, numpy as np, pandas as pd
from datetime import date
from sklearn.ensemble import RandomForestClassifier, GradientBoostingRegressor, IsolationForest
from sklearn.cluster import KMeans
from sklearn.preprocessing import StandardScaler
from sklearn.model_selection import train_test_split
from sklearn.metrics import accuracy_score, precision_score, recall_score, f1_score, r2_score, mean_absolute_error
from models import db, Customer, Sale, Feedback

MODEL_DIR = os.path.join(os.path.dirname(__file__), "saved_models"); os.makedirs(MODEL_DIR, exist_ok=True)
FEATS = ["recency", "frequency", "monetary", "aov", "tenure", "complaints", "avg_sent"]

def _vader():
    import nltk
    try: nltk.data.find("sentiment/vader_lexicon.zip")
    except LookupError: nltk.download("vader_lexicon", quiet=True)
    from nltk.sentiment import SentimentIntensityAnalyzer
    return SentimentIntensityAnalyzer()
_sia = None
def sentiment(text):
    """VADER compound score: >=0.05 positive, <=-0.05 negative, else neutral."""
    global _sia
    _sia = _sia or _vader()
    s = _sia.polarity_scores(text or "")["compound"]
    return ("positive" if s >= 0.05 else "negative" if s <= -0.05 else "neutral"), s

def sales_df():
    return pd.read_sql(db.select(Sale.customer_id, Sale.amount, Sale.sale_date, Sale.product_id), db.engine)

def features(as_of=None):
    """Recency/Frequency/Monetary + tenure + complaint and sentiment features per customer."""
    as_of = pd.Timestamp(as_of or date.today())
    s = sales_df()
    ids = pd.read_sql(db.select(Customer.id), db.engine).set_index("id")
    if s.empty:
        g = pd.DataFrame(columns=["frequency", "monetary", "recency", "tenure", "aov"])
    else:
        s["sale_date"] = pd.to_datetime(s["sale_date"]); s["amount"] = s["amount"].astype(float)
        s = s[s.sale_date <= as_of]
        if s.empty:
            g = pd.DataFrame(columns=["frequency", "monetary", "recency", "tenure", "aov"])
        else:
            g = s.groupby("customer_id").agg(last=("sale_date", "max"), first=("sale_date", "min"),
                                              frequency=("amount", "size"), monetary=("amount", "sum"))
            g["recency"] = (as_of - g["last"]).dt.days; g["tenure"] = (as_of - g["first"]).dt.days
            g["aov"] = g.monetary / g.frequency
            g = g[["frequency", "monetary", "recency", "tenure", "aov"]]
    f = pd.read_sql(db.select(Feedback.customer_id, Feedback.is_complaint, Feedback.sentiment_score), db.engine)
    if f.empty:
        fb = pd.DataFrame(columns=["complaints", "avg_sent"])
    else:
        fb = f.groupby("customer_id").agg(complaints=("is_complaint", "sum"), avg_sent=("sentiment_score", "mean"))
    df = ids.join(g).join(fb)
    df["recency"] = df["recency"].fillna(999); df["tenure"] = df["tenure"].fillna(0)
    return df.fillna(0)

def train_churn(churn_days=90):
    """Label = no purchase in the last `churn_days`. Features are computed as of that cutoff
    so the model learns to predict future inactivity (no label leakage)."""
    cutoff = pd.Timestamp(date.today()) - pd.Timedelta(days=churn_days)
    X = features(cutoff); now = features()
    if len(X) < 4:
        return {"accuracy": 0.0, "precision": 0.0, "recall": 0.0, "f1": 0.0}
    y = (now["recency"] > churn_days).astype(int).loc[X.index]
    strat = y if y.nunique() > 1 and y.value_counts().min() >= 2 else None
    Xtr, Xte, ytr, yte = train_test_split(X[FEATS], y, test_size=0.25, random_state=42, stratify=strat)
    m = RandomForestClassifier(n_estimators=200, class_weight="balanced", random_state=42).fit(Xtr, ytr)
    p = m.predict(Xte)
    metrics = dict(accuracy=accuracy_score(yte, p), precision=precision_score(yte, p, zero_division=0),
                   recall=recall_score(yte, p, zero_division=0), f1=f1_score(yte, p, zero_division=0))
    joblib.dump(m, f"{MODEL_DIR}/churn.pkl"); joblib.dump(metrics, f"{MODEL_DIR}/churn_metrics.pkl")
    probs = m.predict_proba(now[FEATS])
    if probs.shape[1] == 1:
        risk = np.full(len(now), float(m.classes_[0]))
    else:
        pos_idx = list(m.classes_).index(1)
        risk = probs[:, pos_idx]
    for cid, r in zip(now.index, risk): db.session.get(Customer, int(cid)).churn_risk = round(float(r), 3)
    db.session.commit(); return metrics

def segment():
    """KMeans(k=4) on scaled RFM; clusters ranked by value -> High Value/Regular/New/At Risk."""
    df = features(); act = df[df.frequency > 0]
    if len(act) < 4:
        for cid in df.index:
            db.session.get(Customer, int(cid)).segment = "New"
        db.session.commit()
        return {"New": int(len(df))} if len(df) else {}
    X = StandardScaler().fit_transform(np.column_stack([act.recency, np.log1p(act.frequency), np.log1p(act.monetary)]))
    act = act.assign(c=KMeans(4, n_init=10, random_state=42).fit_predict(X))
    prof = act.groupby("c").agg(r=("recency", "mean"), m=("monetary", "mean"), t=("tenure", "mean"))
    names = {}
    at_risk = prof.r.idxmax(); names[at_risk] = "At Risk"; rest = prof.drop(at_risk)
    if not rest.empty:
        new_c = rest.t.idxmin(); names[new_c] = "New"; rest = rest.drop(new_c)
    if not rest.empty:
        sorted_m = rest.sort_values("m", ascending=False).index.tolist()
        names[sorted_m[0]] = "High Value"
        for c_id in sorted_m[1:]:
            names[c_id] = "Regular"
    for cid in df.index:
        db.session.get(Customer, int(cid)).segment = names.get(act.c[cid], "New") if cid in act.index else "New"
    db.session.commit()
    return pd.Series([names.get(c, "New") for c in act.c]).value_counts().to_dict()

def train_clv():
    """Predict next-12-month spend from features as of 12 months ago."""
    cut = pd.Timestamp(date.today()) - pd.Timedelta(days=365)
    X = features(cut); s = sales_df()
    if len(X) < 4 or s.empty:
        return {"r2": 0.0, "mae": 0.0}
    s["sale_date"] = pd.to_datetime(s.sale_date)
    y = s[s.sale_date > cut].groupby("customer_id")["amount"].sum().astype(float).reindex(X.index).fillna(0)
    Xtr, Xte, ytr, yte = train_test_split(X[FEATS], y, test_size=0.25, random_state=42)
    m = GradientBoostingRegressor(random_state=42).fit(Xtr, ytr); p = m.predict(Xte)
    metrics = dict(r2=r2_score(yte, p), mae=mean_absolute_error(yte, p))
    joblib.dump(m, f"{MODEL_DIR}/clv.pkl"); joblib.dump(metrics, f"{MODEL_DIR}/clv_metrics.pkl")
    now = features()
    for cid, v in zip(now.index, m.predict(now[FEATS])):
        db.session.get(Customer, int(cid)).predicted_clv = max(0, round(float(v), 2))
    db.session.commit(); return metrics

def daily_metrics():
    s = sales_df()
    if s.empty:
        return pd.DataFrame(columns=["revenue", "orders"])
    s["sale_date"] = pd.to_datetime(s.sale_date); s["amount"] = s.amount.astype(float)
    d = s.groupby("sale_date").agg(revenue=("amount", "sum"), orders=("amount", "size"))
    return d.asfreq("D", fill_value=0)

def anomalies(contamination=0.03):
    """IsolationForest on daily revenue/orders + z-score for explanation."""
    d = daily_metrics().tail(365)
    if d.empty:
        return {"series": [], "anomalies": []}
    iso = IsolationForest(contamination=contamination, random_state=42).fit(d[["revenue", "orders"]])
    d["flag"] = iso.predict(d[["revenue", "orders"]]) == -1
    mean = d.revenue.rolling(30, min_periods=7).mean(); d["expected"] = mean.fillna(d.revenue.mean())
    out = []
    for day, r in d[d.flag].iterrows():
        kind = "spike" if r.revenue > r.expected else "drop"
        out.append(dict(date=day.date().isoformat(), revenue=r.revenue, orders=int(r.orders),
                        expected=round(r.expected, 2), type=kind,
                        description=f"Revenue {kind}: ₹{r.revenue:,.0f} vs expected ₹{r.expected:,.0f}"))
    return {"series": [dict(date=i.date().isoformat(), revenue=v) for i, v in d.revenue.items()], "anomalies": out}

def forecast(months=3):
    """Linear trend on monthly revenue for the next `months`."""
    s = sales_df()
    if s.empty:
        return {"history": [], "forecast": [], "trend_per_month": 0.0}
    s["sale_date"] = pd.to_datetime(s.sale_date); s["amount"] = s.amount.astype(float)
    m = s.set_index("sale_date").amount.resample("MS").sum()
    if len(m) < 2:
        a, b = 0.0, float(m.iloc[0]) if len(m) else 0.0
    else:
        x = np.arange(len(m)); a, b = np.polyfit(x, m.values, 1)
    fut = pd.date_range(m.index[-1] + pd.offsets.MonthBegin(), periods=months, freq="MS")
    return {"history": [dict(month=i.strftime("%b %Y"), revenue=float(v)) for i, v in m.items()],
            "forecast": [dict(month=d.strftime("%b %Y"), revenue=max(0.0, float(a * (len(m) + k) + b))) for k, d in enumerate(fut)],
            "trend_per_month": float(a)}

def metrics(name):
    p = f"{MODEL_DIR}/{name}_metrics.pkl"; return joblib.load(p) if os.path.exists(p) else None
