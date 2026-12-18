import json, re, bcrypt, pandas as pd
from datetime import date, timedelta, datetime
from functools import wraps
from collections import Counter
from flask import Blueprint, request, jsonify, current_app
from flask_jwt_extended import create_access_token, jwt_required, get_jwt, get_jwt_identity
from sqlalchemy import func, extract
from models import *
import ml
from ai import llm

api = Blueprint("api", __name__, url_prefix="/api")
ok = lambda data=None, msg="", code=200: (jsonify(success=True, data=data, message=msg), code)
err = lambda msg, code=400: (jsonify(success=False, data=None, message=msg), code)
inr = lambda v: f"₹{float(v or 0):,.0f}"
ym_col = lambda col: func.strftime("%Y-%m", col) if db.engine.dialect.name == "sqlite" else func.date_format(col, "%Y-%m")

def admin_only(f):
    @wraps(f)
    @jwt_required()
    def w(*a, **k):
        return f(*a, **k) if get_jwt().get("role") == "admin" else err("Admin only", 403)
    return w

# ---------------- AUTH ----------------
@api.post("/auth/login")
def login():
    d = request.json or {}; u = User.query.filter_by(email=d.get("email")).first()
    if not u or not bcrypt.checkpw(d.get("password", "").encode(), u.password_hash.encode()):
        return err("Invalid email or password", 401)
    t = create_access_token(identity=str(u.id), additional_claims={"role": u.role, "name": u.name})
    return ok({"token": t, "user": u.to_dict()})

@api.post("/auth/register")
@admin_only
def register():
    d = request.json or {}
    if not d.get("email") or not d.get("password"): return err("Email and password required")
    if User.query.filter_by(email=d["email"]).first(): return err("Email exists")
    u = User(name=d.get("name"), email=d["email"], role=d.get("role", "staff"),
             password_hash=bcrypt.hashpw(d["password"].encode(), bcrypt.gensalt()).decode())
    db.session.add(u); db.session.commit(); return ok(u.to_dict(), "User created", 201)

@api.get("/users")
@admin_only
def users(): return ok([u.to_dict() for u in User.query.all()])

@api.put("/auth/password")
@jwt_required()
def change_pw():
    u = db.session.get(User, int(get_jwt_identity())); d = request.json or {}
    if not u or not bcrypt.checkpw(d.get("old", "").encode(), u.password_hash.encode()): return err("Wrong password")
    if not d.get("new"): return err("New password is required")
    u.password_hash = bcrypt.hashpw(d["new"].encode(), bcrypt.gensalt()).decode(); db.session.commit()
    return ok(msg="Password changed")

@api.get("/auth/me")
@jwt_required()
def auth_me():
    u = db.session.get(User, int(get_jwt_identity()))
    return ok(u.to_dict()) if u else err("User not found", 404)

# ------------- MODULE 1: CUSTOMERS -------------
FIELDS = ["name", "email", "phone", "company", "city", "address", "status"]
def validate(d):
    if not d.get("name"): return "Name is required"
    if d.get("email") and not re.match(r"[^@]+@[^@]+\.\w+", d["email"]): return "Invalid email"
    if d.get("phone") and not re.match(r"^\+?\d{10,13}$", d["phone"]): return "Invalid phone"

@api.get("/customers")
@jwt_required()
def list_customers():
    q = Customer.query; a = request.args
    if a.get("search"):
        s = f"%{a['search']}%"; q = q.filter(Customer.name.like(s) | Customer.email.like(s) | Customer.phone.like(s))
    for f in ("segment", "status", "city"):
        if a.get(f): q = q.filter(getattr(Customer, f) == a[f])
    if a.get("risk") == "high": q = q.filter(Customer.churn_risk >= 0.6)
    page = max(1, int(a.get("page", 1) or 1))
    per_page = min(1000, max(1, int(a.get("per_page", 10) or 10)))
    p = q.order_by(Customer.id.desc()).paginate(page=page, per_page=per_page, error_out=False)
    return ok({"items": [c.to_dict() for c in p.items], "total": p.total, "pages": p.pages})

@api.post("/customers")
@jwt_required()
def add_customer():
    d = request.json or {}; e = validate(d)
    if e: return err(e)
    c = Customer(**{k: d.get(k) for k in FIELDS if d.get(k)}); db.session.add(c); db.session.commit()
    return ok(c.to_dict(), "Customer added", 201)

@api.put("/customers/<int:cid>")
@jwt_required()
def edit_customer(cid):
    c = db.get_or_404(Customer, cid); d = request.json or {}; e = validate({**c.to_dict(), **d})
    if e: return err(e)
    for k in FIELDS:
        if k in d: setattr(c, k, d[k])
    db.session.commit(); return ok(c.to_dict(), "Customer updated")

@api.delete("/customers/<int:cid>")
@admin_only
def delete_customer(cid):
    db.session.delete(db.get_or_404(Customer, cid)); db.session.commit(); return ok(msg="Customer deleted")

@api.get("/customers/<int:cid>")
@jwt_required()
def customer_profile(cid):
    c = db.get_or_404(Customer, cid)
    sales = db.session.query(Sale, Product.name).join(Product).filter(Sale.customer_id == cid).order_by(Sale.sale_date.desc()).all()
    return ok({"customer": c.to_dict(),
               "total_spent": sum(float(s.amount) for s, _ in sales),
               "last_purchase": sales[0][0].sale_date.isoformat() if sales else None,
               "purchases": [{**s.to_dict(), "product": n} for s, n in sales],
               "interactions": [i.to_dict() for i in Interaction.query.filter_by(customer_id=cid).order_by(Interaction.interaction_date.desc())],
               "feedback": [f.to_dict() for f in Feedback.query.filter_by(customer_id=cid).order_by(Feedback.created_at.desc())]})

@api.post("/customers/<int:cid>/interactions")
@jwt_required()
def add_interaction(cid):
    db.get_or_404(Customer, cid)
    d = request.json or {}
    if not (d.get("notes") or "").strip(): return err("Notes are required")
    i = Interaction(customer_id=cid, type=d.get("type", "call"), notes=d.get("notes").strip())
    db.session.add(i); db.session.commit(); return ok(i.to_dict(), "Interaction added", 201)

# ------------- MODULE 2: REVENUE -------------
@api.get("/products")
@jwt_required()
def products():
    from inventory import serialize_product
    return ok([serialize_product(p) for p in Product.query.filter(Product.is_active == True).order_by(Product.name)])

@api.post("/sales")
@jwt_required()
def record_sale():
    from gst import calculate_gst_values, infer_state_and_supply, next_invoice_number
    from inventory import apply_stock_movement
    d = request.json or {}
    c = db.get_or_404(Customer, d.get("customer_id"))
    p = db.get_or_404(Product, d.get("product_id"))
    qty = int(d.get("quantity", 1) or 1)
    if qty < 1: return err("Quantity must be at least 1")
    sale_status = d.get("status") if d.get("status") in ("active", "cancelled") else "active"
    base_amt = round(float(p.price) * qty, 2)
    gst_rate = float(d.get("gst_rate", 18) if d.get("gst_rate") not in (None, "") else 18)
    tax_mode = d.get("tax_mode") if d.get("tax_mode") in ("exclusive", "inclusive") else "exclusive"
    state, supply = infer_state_and_supply(c.city, d.get("supply_type"), d.get("customer_state"))
    try:
        calc = calculate_gst_values(base_amt, gst_rate, supply, tax_mode)
    except ValueError as e:
        return err(str(e))
    amt = calc["total_amount"]
    raw_paid = d.get("amount_paid")
    paid = amt if raw_paid in (None, "") else float(raw_paid)
    if paid < 0 or paid > amt: return err("Paid amount must be between 0 and total")
    inv_no = (d.get("invoice_number") or "").strip() or next_invoice_number(date.today())
    if Sale.query.filter_by(invoice_number=inv_no).first():
        return err("Invoice number already exists")
    try:
        s = Sale(
            customer_id=c.id, product_id=p.id, quantity=qty, amount=amt, sale_date=date.today(),
            invoice_number=inv_no, taxable_amount=calc["taxable_amount"], gst_rate=calc["gst_rate"],
            supply_type=supply, customer_state=state, tax_mode=tax_mode,
            cgst_amount=calc["cgst_amount"], sgst_amount=calc["sgst_amount"],
            igst_amount=calc["igst_amount"], total_gst=calc["total_gst"], status=sale_status,
        )
        db.session.add(s); db.session.flush()
        if sale_status == "active":
            apply_stock_movement(
                p, -qty, "sale_deduction",
                f"Sale invoice {inv_no} ({c.company or c.name})",
                reference_type="sale", reference_id=s.id, reference_key=f"sale:{s.id}:deduct",
            )
        st = "paid" if (sale_status == "cancelled" or paid >= amt) else "partial" if paid > 0 else "pending"
        db.session.add(Payment(sale_id=s.id, customer_id=s.customer_id, amount_paid=0 if sale_status == "cancelled" else paid,
                               due_amount=0 if sale_status == "cancelled" else round(amt - paid, 2),
                               payment_date=date.today() if (paid and sale_status == "active") else None,
                               due_date=date.today() + timedelta(days=15),
                               method=d.get("method", "UPI"), status=st))
        if sale_status == "active" and st != "paid":
            db.session.add(Followup(customer_id=s.customer_id, reason=f"Collect {inr(amt-paid)}", due_date=date.today() + timedelta(days=15)))
        db.session.commit()
    except ValueError as e:
        db.session.rollback()
        return err(str(e), 400)
    except Exception:
        db.session.rollback()
        return err("Failed to record sale", 500)
    return ok(s.to_dict(), "Sale recorded", 201)

@api.get("/revenue/summary")
@jwt_required()
def revenue_summary():
    a = request.args
    filters = []
    if a.get("from"): filters.append(Sale.sale_date >= a["from"])
    if a.get("to"): filters.append(Sale.sale_date <= a["to"])
    total = db.session.query(func.sum(Sale.amount)).filter(*filters).scalar()
    ym = ym_col(Sale.sale_date)
    monthly = db.session.query(ym, func.sum(Sale.amount)).filter(*filters).group_by(ym).order_by(ym).all()
    m = [{"month": k, "revenue": float(v)} for k, v in monthly]
    for i in range(1, len(m)): m[i]["change"] = round((m[i]["revenue"] - m[i-1]["revenue"]) / max(m[i-1]["revenue"], 1) * 100, 1)
    by_prod = db.session.query(Product.name, func.sum(Sale.amount)).join(Sale).filter(*filters).group_by(Product.name).order_by(func.sum(Sale.amount).desc()).limit(10).all()
    top_c = db.session.query(Customer.id, Customer.name, func.sum(Sale.amount)).join(Sale).filter(*filters).group_by(Customer.id).order_by(func.sum(Sale.amount).desc()).limit(10).all()
    return ok({"total": float(total or 0), "monthly": m,
               "by_product": [{"name": n, "revenue": float(v)} for n, v in by_prod],
               "top_customers": [{"id": i, "name": n, "revenue": float(v)} for i, n, v in top_c]})

@api.get("/payments/pending")
@jwt_required()
def pending():
    rows = db.session.query(Payment, Customer.name).join(Customer).filter(Payment.status != "paid").order_by(Payment.due_date).all()
    for p, _ in rows:
        if p.due_date and p.due_date < date.today() and p.status == "pending": p.status = "overdue"
    db.session.commit()
    return ok([{**p.to_dict(), "customer": n, "days_overdue": max(0, (date.today() - p.due_date).days) if p.due_date else 0} for p, n in rows])

@api.put("/payments/<int:pid>/paid")
@jwt_required()
def mark_paid(pid):
    p = db.get_or_404(Payment, pid); p.amount_paid = float(p.amount_paid) + float(p.due_amount)
    p.due_amount = 0; p.status = "paid"; p.payment_date = date.today(); db.session.commit()
    return ok(p.to_dict(), "Marked as paid")

@api.get("/transactions")
@jwt_required()
def transactions():
    rows = db.session.query(Sale, Customer.name, Payment.status).select_from(Sale) \
        .join(Customer, Customer.id == Sale.customer_id).outerjoin(Payment, Payment.sale_id == Sale.id) \
        .order_by(Sale.sale_date.desc(), Sale.id.desc()).limit(int(request.args.get("limit", 50))).all()
    return ok([{**s.to_dict(), "customer": n, "status": st} for s, n, st in rows])

# ------------- MODULE 3: AI CUSTOMER ANALYSIS -------------
@api.post("/ai-customers/retrain")
@admin_only
def retrain():
    c = ml.train_churn(current_app.config["CHURN_DAYS"]); seg = ml.segment(); v = ml.train_clv()
    return ok({"churn": c, "segments": seg, "clv": v}, "Models retrained")

@api.get("/ai-customers/churn")
@jwt_required()
def churn():
    top = Customer.query.order_by(Customer.churn_risk.desc()).limit(20)
    return ok({"metrics": ml.metrics("churn"), "at_risk": [c.to_dict() for c in top],
               "high_risk_count": Customer.query.filter(Customer.churn_risk >= 0.6).count()})

@api.get("/ai-customers/segments")
@jwt_required()
def segments():
    rows = db.session.query(Customer.segment, func.count(), func.avg(Customer.predicted_clv)).group_by(Customer.segment).all()
    return ok([{"segment": s, "count": n, "avg_clv": float(v or 0)} for s, n, v in rows])

@api.get("/ai-customers/behaviour")
@jwt_required()
def behaviour():
    s = ml.sales_df()
    if s.empty:
        return ok({"top_products": {}, "by_category": {}, "by_weekday": {}, "by_month": {},
                   "avg_basket": 0, "avg_purchases_per_customer": 0})
    s["sale_date"] = pd.to_datetime(s.sale_date); s["amount"] = s.amount.astype(float)
    p = pd.read_sql(db.select(Product.id, Product.name, Product.category), db.engine).set_index("id")
    s = s.join(p, on="product_id")
    return ok({"top_products": s.groupby("name").size().nlargest(8).to_dict(),
               "by_category": s.groupby("category").amount.sum().round(0).to_dict(),
               "by_weekday": s.groupby(s.sale_date.dt.day_name()).size().to_dict(),
               "by_month": s.groupby(s.sale_date.dt.month_name()).amount.sum().round(0).to_dict(),
               "avg_basket": round(float(s.amount.mean()), 2),
               "avg_purchases_per_customer": round(float(s.groupby("customer_id").size().mean()), 2)})

# ------------- MODULE 4: FEEDBACK -------------
THEMES = {"Late delivery": ["late", "delay", "delivery"], "Billing error": ["bill", "invoice", "charged", "payment"],
          "Poor support": ["support", "response", "rude", "call back"], "Product quality": ["quality", "damaged", "broken", "defect"],
          "Pricing": ["price", "expensive", "cost"]}
def theme(text):
    t = (text or "").lower()
    for k, words in THEMES.items():
        if any(w in t for w in words): return k
    return "Other"

@api.get("/feedback")
@jwt_required()
def list_feedback():
    q = db.session.query(Feedback, Customer.name).join(Customer)
    if request.args.get("sentiment"): q = q.filter(Feedback.sentiment == request.args["sentiment"])
    return ok([{**f.to_dict(), "customer": n, "theme": theme(f.message)} for f, n in q.order_by(Feedback.created_at.desc()).limit(200)])

@api.post("/feedback")
@jwt_required()
def add_feedback():
    d = request.json or {}
    c = db.get_or_404(Customer, d.get("customer_id"))
    msg = (d.get("message") or "").strip()
    if not msg: return err("Message is required")
    lab, sc = ml.sentiment(msg)
    f = Feedback(customer_id=c.id, message=msg, rating=int(d.get("rating", 3)),
                 sentiment=lab, sentiment_score=sc, is_complaint=lab == "negative")
    db.session.add(f)
    week = Feedback.query.filter(Feedback.sentiment == "negative", Feedback.created_at >= datetime.utcnow() - timedelta(days=7)).count()
    if lab == "negative" and week >= 10:
        db.session.add(Alert(type="feedback", severity="high", message=f"{week} negative feedbacks this week"))
    db.session.commit(); return ok(f.to_dict(), f"Saved ({lab})", 201)

@api.put("/feedback/<int:fid>/resolve")
@jwt_required()
def resolve(fid):
    f = db.get_or_404(Feedback, fid); f.status = "resolved"; db.session.commit(); return ok(msg="Resolved")

@api.get("/feedback/insights")
@jwt_required()
def feedback_insights():
    fb = Feedback.query.all()
    comp = [f for f in fb if f.is_complaint]
    repeat = db.session.query(Customer.id, Customer.name, func.count()).join(Feedback) \
        .filter(Feedback.sentiment == "negative").group_by(Customer.id).having(func.count() >= 2).order_by(func.count().desc()).limit(15).all()
    ym = ym_col(Feedback.created_at)
    trend = db.session.query(ym, func.avg(Feedback.rating)).group_by(ym).order_by(ym).all()
    return ok({"sentiment": dict(Counter(f.sentiment for f in fb)),
               "themes": dict(Counter(theme(f.message) for f in comp).most_common()),
               "repeat_complainers": [{"id": i, "name": n, "count": c} for i, n, c in repeat],
               "rating_trend": [{"month": m, "rating": round(float(r), 2)} for m, r in trend],
               "open_complaints": sum(1 for f in comp if f.status == "open")})

# ------------- STATS (shared by BI, dashboard, ask) -------------
def stats():
    today = date.today(); m0 = today.replace(day=1); pm = (m0 - timedelta(days=1)).replace(day=1)
    rev = lambda a, b: float(db.session.query(func.sum(Sale.amount)).filter(Sale.sale_date >= a, Sale.sale_date < b).scalar() or 0)
    cur, prev = rev(m0, today + timedelta(days=1)), rev(pm, m0)
    total_c = Customer.query.count()
    active = db.session.query(func.count(func.distinct(Sale.customer_id))).filter(Sale.sale_date >= today - timedelta(days=90)).scalar()
    fb = dict(db.session.query(Feedback.sentiment, func.count()).group_by(Feedback.sentiment).all())
    n = sum(fb.values()) or 1
    return {"total_customers": total_c, "total_revenue": float(db.session.query(func.sum(Sale.amount)).scalar() or 0),
            "monthly_revenue": cur, "prev_month_revenue": prev, "revenue_growth": round((cur - prev) / max(prev, 1) * 100, 1),
            "retention_rate": round(active / max(total_c, 1) * 100, 1),
            "pending_payments": float(db.session.query(func.sum(Payment.due_amount)).filter(Payment.status != "paid").scalar() or 0),
            "pending_complaints": Feedback.query.filter_by(is_complaint=True, status="open").count(),
            "high_risk_customers": Customer.query.filter(Customer.churn_risk >= 0.6).count(),
            "sentiment_pct": {k: round(v / n * 100, 1) for k, v in fb.items()},
            "segments": dict(db.session.query(Customer.segment, func.count()).group_by(Customer.segment).all())}

def recommendations(s):
    r = []
    if s["high_risk_customers"]: r.append(f"Follow up with {s['high_risk_customers']} customers at high churn risk")
    if s["pending_payments"]: r.append(f"Collect pending payments of {inr(s['pending_payments'])}")
    if s["sentiment_pct"].get("negative", 0) > 10: r.append("Investigate the rise in negative feedback")
    if s["revenue_growth"] < 0: r.append("Run a re-engagement offer — revenue fell this month")
    else: r.append("Focus on High Value customers to sustain growth")
    return r

# ------------- MODULE 5: AI BUSINESS INTELLIGENCE -------------
@api.get("/bi/report")
@jwt_required()
def bi_report():
    s = stats(); f = ml.forecast(); recs = recommendations(s)
    prompt = (f"Business statistics (JSON): {json.dumps(s)}\nForecast next 3 months: {json.dumps(f['forecast'])}\n"
              "Write: 1) Business performance summary (strengths, weaknesses, risks), 2) Revenue summary, "
              "3) Trend analysis, 4) Five actionable recommendations. Use short paragraphs and bullet points.")
    text = llm(prompt)
    source = "llm" if text else "rule-based"
    if not text:
        dirn = "grew" if s["revenue_growth"] >= 0 else "declined"
        text = (f"**Performance:** The business has {s['total_customers']} customers with a retention rate of {s['retention_rate']}%. "
                f"{s['sentiment_pct'].get('positive', 0)}% of feedback is positive.\n\n"
                f"**Revenue:** Total revenue is {inr(s['total_revenue'])}. This month's revenue {dirn} by {abs(s['revenue_growth'])}% "
                f"to {inr(s['monthly_revenue'])}. Pending payments: {inr(s['pending_payments'])}.\n\n"
                f"**Trend:** Revenue is changing by about {inr(f['trend_per_month'])} per month.\n\n**Recommendations:**\n" +
                "\n".join(f"- {x}" for x in recs))
    db.session.add(AIReport(report_type="bi", content=text)); db.session.commit()
    return ok({"report": text, "source": source, "stats": s, "trend": f, "recommendations": recs})

@api.get("/bi/history")
@jwt_required()
def bi_history(): return ok([r.to_dict() for r in AIReport.query.order_by(AIReport.id.desc()).limit(10)])

# ------------- NEW: ANOMALY, CLV, ASK -------------
@api.get("/anomalies")
@jwt_required()
def anomalies():
    r = ml.anomalies()
    for a in r["anomalies"][-3:]:
        if not Alert.query.filter_by(message=a["description"]).first():
            db.session.add(Alert(type="anomaly", severity="medium", message=a["description"]))
    db.session.commit(); return ok(r)

@api.get("/clv")
@jwt_required()
def clv():
    vals = [float(v or 0) for (v,) in db.session.query(Customer.predicted_clv)]
    dist = []
    if len(set(vals)) > 1:
        hist = pd.cut(pd.Series(vals), 8).value_counts().sort_index()
        dist = [{"range": f"₹{int(i.left):,}-₹{int(i.right):,}", "count": int(v)} for i, v in hist.items()]
    elif vals:
        dist = [{"range": f"₹{int(vals[0]):,}", "count": len(vals)}]
    return ok({"metrics": ml.metrics("clv"),
               "top": [c.to_dict() for c in Customer.query.order_by(Customer.predicted_clv.desc()).limit(10)],
               "distribution": dist,
               "average": round(sum(vals) / max(len(vals), 1), 2)})

# Ask Your Business Data: fixed, safe intents. The LLM only picks an intent; it never writes SQL.
def i_revenue(p):
    m = max(0, int(p.get("months_ago") or 0)); start = (date.today().replace(day=1) - pd.DateOffset(months=m)).date()
    end = (pd.Timestamp(start) + pd.DateOffset(months=1)).date()
    v = db.session.query(func.sum(Sale.amount)).filter(Sale.sale_date >= start, Sale.sale_date < end).scalar()
    return {"month": start.strftime("%B %Y"), "revenue": float(v or 0)}
def i_top(p):
    n = min(max(1, int(p.get("limit") or 5)), 20)
    r = db.session.query(Customer.name, func.sum(Sale.amount)).join(Sale).group_by(Customer.id).order_by(func.sum(Sale.amount).desc()).limit(n)
    return [{"name": a, "revenue": float(b)} for a, b in r]
def i_churn(p): return [{"name": c.name, "risk": c.churn_risk} for c in Customer.query.order_by(Customer.churn_risk.desc()).limit(10)]
def i_pending(p): return [{"customer": n, "due": float(x.due_amount)} for x, n in db.session.query(Payment, Customer.name).join(Customer).filter(Payment.status != "paid").limit(15)]
def i_products(p):
    r = db.session.query(Product.name, func.sum(Sale.amount)).join(Sale).group_by(Product.id).order_by(func.sum(Sale.amount).desc()).limit(5)
    return [{"product": a, "revenue": float(b)} for a, b in r]
def i_complaints(p): return feedback_insights()[0].json["data"]["themes"]
def i_overview(p): return stats()
INTENTS = {"revenue_month": i_revenue, "top_customers": i_top, "churn_risk": i_churn, "pending_payments": i_pending,
           "top_products": i_products, "complaints": i_complaints, "overview": i_overview}
KEYWORDS = [("churn", "churn_risk"), ("risk", "churn_risk"), ("pending", "pending_payments"), ("due", "pending_payments"),
            ("product", "top_products"), ("complain", "complaints"), ("top", "top_customers"), ("best", "top_customers"),
            ("revenue", "revenue_month"), ("sales", "revenue_month")]

@api.post("/ask")
@jwt_required()
def ask():
    q = (request.json or {}).get("question", "").strip()
    if not q: return err("Ask a question")
    raw = llm(f"Map this question to one intent from {list(INTENTS)}. Params: months_ago (int, 'last month'=1), limit (int). "
              f'Reply ONLY JSON like {{"intent":"...","params":{{}}}}.\nQuestion: {q}', system="You output JSON only.")
    intent, params = None, {}
    try:
        j = json.loads(re.sub(r"```json|```", "", raw or "").strip())
        intent = j.get("intent")
        params = j.get("params") if isinstance(j.get("params"), dict) else {}
    except Exception: pass
    if intent not in INTENTS:
        ql = q.lower(); intent = next((i for k, i in KEYWORDS if k in ql), "overview")
        params = {"months_ago": 1 if "last month" in ql else 0}
        n = re.search(r"\b(\d+)\b", ql)
        if n: params["limit"] = int(n.group(1))
    data = INTENTS[intent](params)
    ans = llm(f"Question: {q}\nData: {json.dumps(data, default=str)}\nAnswer in 2-4 sentences using ₹.")
    if not ans:
        if intent == "revenue_month": ans = f"Revenue for {data['month']} was {inr(data['revenue'])}."
        elif isinstance(data, list): ans = f"Here are the results for '{intent.replace('_', ' ')}' ({len(data)} rows)."
        else: ans = "Here is the summary of your business data."
    db.session.add(ChatHistory(user_id=int(get_jwt_identity()), question=q, answer=ans)); db.session.commit()
    return ok({"answer": ans, "intent": intent, "data": data})

@api.get("/ask/history")
@jwt_required()
def ask_history():
    return ok([c.to_dict() for c in ChatHistory.query.filter_by(user_id=int(get_jwt_identity())).order_by(ChatHistory.id.desc()).limit(30)])

# ------------- MODULE 6: DASHBOARD, ALERTS, FOLLOW-UPS -------------
@api.get("/dashboard")
@jwt_required()
def dashboard():
    s = stats(); months = max(1, int(request.args.get("months", 6) or 6))
    ym = ym_col(Sale.sale_date)
    m = db.session.query(ym, func.sum(Sale.amount)).group_by(ym).order_by(ym).all()
    m = [{"month": k, "revenue": float(v)} for k, v in m]
    cur = m[-months:]
    prev_end = max(0, len(m) - months)
    prev_start = max(0, prev_end - months)
    prev = m[prev_start:prev_end]
    if len(prev) < len(cur):
        prev = [{"month": "", "revenue": None}] * (len(cur) - len(prev)) + prev
    return ok({"kpis": s, "revenue_chart": cur, "previous_period": prev,
               "recent_transactions": transactions()[0].json["data"][:5], "recommendations": recommendations(s)[:3],
               "followups": [{**f.to_dict(), "customer": n} for f, n in db.session.query(Followup, Customer.name).join(Customer)
                             .filter(Followup.status == "pending").order_by(Followup.due_date).limit(5)]})

@api.get("/alerts")
@jwt_required()
def alerts():
    a = Alert.query.order_by(Alert.id.desc()).limit(20).all()
    return ok({"items": [x.to_dict() for x in a], "unread": Alert.query.filter_by(is_read=False).count()})

@api.put("/alerts/read")
@jwt_required()
def read_alerts():
    Alert.query.update({Alert.is_read: True}); db.session.commit(); return ok()

@api.put("/followups/<int:fid>/done")
@jwt_required()
def followup_done(fid):
    f = db.get_or_404(Followup, fid); f.status = "done"; db.session.commit(); return ok()

@api.get("/search")
@jwt_required()
def search():
    s = f"%{request.args.get('q', '')}%"
    return ok({"customers": [c.to_dict() for c in Customer.query.filter(Customer.name.like(s) | Customer.phone.like(s)).limit(5)]})

@api.get("/settings/ai")
@jwt_required()
def ai_status():
    import os
    from config import reload_env
    from ai import _valid_key
    reload_env()
    p = os.getenv("LLM_PROVIDER", "none").lower()
    model = os.getenv(f"{p.upper()}_MODEL", "gemini-3.5-flash-lite" if p == "gemini" else "")
    return ok({"provider": p, "model": model, "configured": _valid_key(os.getenv(f"{p.upper()}_API_KEY"))})

@api.put("/settings/ai")
@admin_only
def save_ai_settings():
    import os
    from dotenv import set_key
    from config import _BACKEND_ENV, _ROOT_ENV, reload_env
    from ai import _valid_key
    d = request.json or {}
    provider = (d.get("provider") or os.getenv("LLM_PROVIDER", "gemini")).strip().lower()
    if provider not in ("gemini", "anthropic", "openai", "groq", "none"):
        return err("Unsupported LLM provider")
    model = (d.get("model") or "").strip()
    api_key = (d.get("api_key") or "").strip()

    for env_path in (_BACKEND_ENV, _ROOT_ENV):
        if os.path.exists(env_path) or env_path == _BACKEND_ENV:
            set_key(env_path, "LLM_PROVIDER", provider, quote_mode="never")
            if model and provider != "none":
                set_key(env_path, f"{provider.upper()}_MODEL", model, quote_mode="never")
            if api_key and provider != "none":
                set_key(env_path, f"{provider.upper()}_API_KEY", api_key, quote_mode="never")

    reload_env()
    cur_model = os.getenv(f"{provider.upper()}_MODEL", model)
    return ok({
        "provider": provider,
        "model": cur_model,
        "configured": _valid_key(os.getenv(f"{provider.upper()}_API_KEY")),
    }, "AI provider settings saved")

@api.post("/settings/ai/test")
@jwt_required()
def test_ai_settings():
    ans = llm("Reply in one short sentence confirming the AI assistant is connected for Customer Insight Hub.")
    if not ans:
        return err("Could not get a response from the configured LLM. Check your API key and model.", 400)
    return ok({"reply": ans.strip()}, "AI provider connected and verified")
