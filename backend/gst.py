"""GST calculation, schema migration, Sales GST, and Purchase GST / ITC endpoints."""
import re
from datetime import date, datetime
from decimal import Decimal, ROUND_HALF_UP
from flask import Blueprint, current_app, jsonify, request
from flask_jwt_extended import get_jwt, jwt_required
from functools import wraps
from sqlalchemy import func, inspect, text
from models import Customer, GSTRate, Product, PurchaseGST, Sale, db

api_gst = Blueprint("api_gst", __name__, url_prefix="/api/gst")

ok = lambda data=None, msg="", code=200: (jsonify(success=True, data=data, message=msg), code)
err = lambda msg, code=400: (jsonify(success=False, data=None, message=msg), code)

TN_CITIES = {"coimbatore", "chennai", "hosur", "madurai", "tiruppur", "salem", "trichy", "erode", "vellore"}
GSTIN_RE = re.compile(r"^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$")
DEFAULT_RATES = [0, 5, 12, 18, 28]
VALID_ITC_STATUSES = {"pending", "claimed", "ineligible", "reversed"}


def admin_only(f):
    @wraps(f)
    @jwt_required()
    def w(*a, **k):
        return f(*a, **k) if get_jwt().get("role") == "admin" else err("Admin only", 403)
    return w


def r2(val):
    return Decimal(str(val or 0)).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)


def period_col(col, fmt):
    if db.engine.dialect.name == "sqlite":
        s_fmt = "%Y-%m" if fmt == "month" else "%Y"
        return func.strftime(s_fmt, col)
    m_fmt = "%Y-%m" if fmt == "month" else "%Y"
    return func.date_format(col, m_fmt)


def infer_state_and_supply(city_or_state, explicit_supply=None, explicit_state=None):
    biz_state = (current_app.config.get("BUSINESS_STATE") or "Tamil Nadu").strip().lower()
    state = (explicit_state or "").strip()
    if not state:
        c = (city_or_state or "").strip().lower()
        if c in TN_CITIES or c == biz_state:
            state = "Tamil Nadu"
        elif c in ("bengaluru", "bangalore", "mysuru"):
            state = "Karnataka"
        elif c in ("pune", "mumbai", "nashik"):
            state = "Maharashtra"
        elif c in ("rajkot", "ahmedabad", "surat"):
            state = "Gujarat"
        elif c in ("hyderabad", "warangal"):
            state = "Telangana"
        elif c in ("kochi", "trivandrum"):
            state = "Kerala"
        else:
            state = city_or_state or "Other State"
    if explicit_supply in ("intra", "inter"):
        supply = explicit_supply
    else:
        supply = "intra" if state.strip().lower() == biz_state else "inter"
    return state, supply


def calculate_gst_values(amount, rate, supply_type="intra", tax_mode="exclusive"):
    """Exact Decimal GST calculation supporting intra/inter-state and exclusive/inclusive modes."""
    amt = r2(amount)
    gst_rate = r2(rate)
    if amt < 0:
        raise ValueError("Amount cannot be negative")
    if gst_rate < 0 or gst_rate > 100:
        raise ValueError("GST rate must be between 0% and 100%")
    if supply_type not in ("intra", "inter"):
        raise ValueError("Transaction type must be 'intra' or 'inter'")
    if tax_mode not in ("exclusive", "inclusive"):
        raise ValueError("Calculation mode must be 'exclusive' or 'inclusive'")

    if tax_mode == "inclusive":
        total = amt
        if gst_rate == 0:
            taxable = total
            total_gst = Decimal("0.00")
        else:
            taxable = (total * Decimal("100") / (Decimal("100") + gst_rate)).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
            total_gst = r2(total - taxable)
    else:
        taxable = amt
        total_gst = (taxable * gst_rate / Decimal("100")).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
        total = r2(taxable + total_gst)

    if supply_type == "intra":
        cgst = (total_gst / Decimal("2")).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
        sgst = r2(total_gst - cgst)
        igst = Decimal("0.00")
    else:
        cgst = Decimal("0.00")
        sgst = Decimal("0.00")
        igst = total_gst

    return {
        "taxable_amount": float(taxable),
        "gst_rate": float(gst_rate),
        "supply_type": supply_type,
        "tax_mode": tax_mode,
        "cgst_amount": float(cgst),
        "sgst_amount": float(sgst),
        "igst_amount": float(igst),
        "total_gst": float(total_gst),
        "total_amount": float(total),
    }


def resolve_itc(total_gst, itc_eligible, itc_verified, itc_status, itc_rule_note=""):
    """Enforce explicit GST ITC eligibility and verification rules."""
    gst_dec = r2(total_gst)
    eligible = bool(itc_eligible)
    verified = bool(itc_verified)
    status = (itc_status or ("pending" if eligible else "ineligible")).lower().strip()
    if status not in VALID_ITC_STATUSES:
        raise ValueError("Invalid ITC status")

    if not eligible or status == "ineligible":
        return {
            "itc_eligible": False,
            "itc_verified": verified,
            "itc_status": "ineligible",
            "eligible_itc_amount": 0.0,
            "claimed_itc_amount": 0.0,
            "reversed_itc_amount": 0.0,
            "itc_rule_note": (itc_rule_note or "").strip(),
        }

    if status == "claimed" and not verified:
        raise ValueError("ITC must be verified against GST rules before marking as Claimed")

    claimed = float(gst_dec) if status == "claimed" else 0.0
    reversed_amt = float(gst_dec) if status == "reversed" else 0.0
    return {
        "itc_eligible": True,
        "itc_verified": verified,
        "itc_status": status,
        "eligible_itc_amount": float(gst_dec),
        "claimed_itc_amount": claimed,
        "reversed_itc_amount": reversed_amt,
        "itc_rule_note": (itc_rule_note or "").strip(),
    }


def next_invoice_number(sale_date=None):
    yr = (sale_date or date.today()).year
    prefix = f"INV-{yr}-"
    last = Sale.query.filter(Sale.invoice_number.like(f"{prefix}%")).order_by(Sale.id.desc()).first()
    seq = 1
    if last and last.invoice_number:
        try:
            seq = int(last.invoice_number.split("-")[-1]) + 1
        except Exception:
            seq = (Sale.query.count() or 0) + 1
    while Sale.query.filter_by(invoice_number=f"{prefix}{seq:04d}").first():
        seq += 1
    return f"{prefix}{seq:04d}"


def ensure_default_rates():
    for r in DEFAULT_RATES:
        if not GSTRate.query.filter_by(rate=r).first():
            db.session.add(GSTRate(rate=r, label=f"{r}% GST", is_default=True, is_active=True))
    db.session.commit()


def migrate_gst_schema():
    """Safely add GST columns to `sale` on existing DBs and backfill rows missing GST metadata."""
    insp = inspect(db.engine)
    if "sale" in insp.get_table_names():
        existing = {c["name"] for c in insp.get_columns("sale")}
        alters = [
            ("invoice_number", "VARCHAR(40)"),
            ("taxable_amount", "NUMERIC(12,2) DEFAULT 0"),
            ("gst_rate", "NUMERIC(5,2) DEFAULT 18"),
            ("supply_type", "VARCHAR(15) DEFAULT 'intra'"),
            ("customer_state", "VARCHAR(60) DEFAULT 'Tamil Nadu'"),
            ("tax_mode", "VARCHAR(15) DEFAULT 'exclusive'"),
            ("cgst_amount", "NUMERIC(12,2) DEFAULT 0"),
            ("sgst_amount", "NUMERIC(12,2) DEFAULT 0"),
            ("igst_amount", "NUMERIC(12,2) DEFAULT 0"),
            ("total_gst", "NUMERIC(12,2) DEFAULT 0"),
            ("status", "VARCHAR(15) DEFAULT 'active'"),
        ]
        for col, ddl in alters:
            if col not in existing:
                db.session.execute(text(f"ALTER TABLE sale ADD COLUMN {col} {ddl}"))
        db.session.commit()

    ensure_default_rates()

    # Backfill only legacy sales rows where invoice_number is null (prevents duplicate calculation)
    legacy = Sale.query.filter(Sale.invoice_number.is_(None)).order_by(Sale.id).all()
    if legacy:
        cust_map = {c.id: c for c in Customer.query.all()}
        seq_by_yr = {}
        for s in legacy:
            yr = (s.sale_date or date.today()).year
            seq_by_yr[yr] = seq_by_yr.get(yr, 0) + 1
            c = cust_map.get(s.customer_id)
            state, supply = infer_state_and_supply(c.city if c else "Tamil Nadu")
            calc = calculate_gst_values(float(s.amount or 0), 18, supply, "inclusive")
            s.invoice_number = f"INV-{yr}-{seq_by_yr[yr]:04d}"
            s.taxable_amount = calc["taxable_amount"]
            s.gst_rate = calc["gst_rate"]
            s.supply_type = supply
            s.customer_state = state
            s.tax_mode = "inclusive"
            s.cgst_amount = calc["cgst_amount"]
            s.sgst_amount = calc["sgst_amount"]
            s.igst_amount = calc["igst_amount"]
            s.total_gst = calc["total_gst"]
            s.status = s.status or "active"
        db.session.commit()


# ---------------- MODULE 1: GST RATES & CALCULATOR ----------------
@api_gst.get("/rates")
@jwt_required()
def get_rates():
    ensure_default_rates()
    rates = GSTRate.query.filter_by(is_active=True).order_by(GSTRate.rate.asc()).all()
    return ok({
        "rates": [r.to_dict() for r in rates],
        "business_state": current_app.config.get("BUSINESS_STATE", "Tamil Nadu"),
    })


@api_gst.post("/rates")
@jwt_required()
def add_rate():
    d = request.json or {}
    try:
        val = float(d.get("rate"))
    except (TypeError, ValueError):
        return err("Enter a valid numeric GST rate")
    if val < 0 or val > 100:
        return err("GST rate must be between 0 and 100")
    existing = GSTRate.query.filter_by(rate=val).first()
    if existing:
        if not existing.is_active:
            existing.is_active = True
            existing.label = (d.get("label") or f"{val:g}% GST").strip()
            db.session.commit()
            return ok(existing.to_dict(), "Custom GST rate re-enabled")
        return err("This GST rate already exists")
    label = (d.get("label") or f"{val:g}% GST").strip()
    rate_obj = GSTRate(rate=val, label=label, is_default=False, is_active=True)
    db.session.add(rate_obj)
    db.session.commit()
    return ok(rate_obj.to_dict(), "Custom GST rate added", 201)


@api_gst.delete("/rates/<int:rid>")
@admin_only
def delete_rate(rid):
    r = db.get_or_404(GSTRate, rid)
    if r.is_default:
        return err("Default GST slab rates cannot be deleted")
    db.session.delete(r)
    db.session.commit()
    return ok(msg="Custom GST rate removed")


@api_gst.post("/calculate")
@jwt_required()
def calculate():
    d = request.json or {}
    try:
        res = calculate_gst_values(
            amount=d.get("amount", 0),
            rate=d.get("rate", 18),
            supply_type=d.get("supply_type", "intra"),
            tax_mode=d.get("tax_mode", "exclusive"),
        )
        res["business_state"] = current_app.config.get("BUSINESS_STATE", "Tamil Nadu")
        return ok(res)
    except ValueError as e:
        return err(str(e))


# ---------------- MODULE 2: SALES GST MANAGEMENT ----------------
def _sales_filters(a):
    filters = []
    if a.get("from"):
        filters.append(Sale.sale_date >= a["from"])
    if a.get("to"):
        filters.append(Sale.sale_date <= a["to"])
    if a.get("customer_id"):
        filters.append(Sale.customer_id == int(a["customer_id"]))
    if a.get("invoice_number"):
        filters.append(Sale.invoice_number.like(f"%{a['invoice_number'].strip()}%"))
    if a.get("gst_rate") not in (None, ""):
        filters.append(Sale.gst_rate == float(a["gst_rate"]))
    if a.get("supply_type"):
        filters.append(Sale.supply_type == a["supply_type"])
    return filters


@api_gst.get("/sales")
@jwt_required()
def sales_gst():
    a = request.args
    base_filters = _sales_filters(a)
    status_filter = (a.get("status") or "active").lower()

    list_filters = list(base_filters)
    if status_filter in ("active", "cancelled"):
        list_filters.append(Sale.status == status_filter)

    q = (
        db.session.query(Sale, Customer.name, Customer.company, Product.name)
        .select_from(Sale)
        .join(Customer, Customer.id == Sale.customer_id)
        .join(Product, Product.id == Sale.product_id)
        .filter(*list_filters)
    )
    if a.get("search"):
        s = f"%{a['search'].strip()}%"
        q = q.filter(Customer.name.like(s) | Customer.company.like(s) | Sale.invoice_number.like(s))

    limit = min(500, max(1, int(a.get("limit", 150) or 150)))
    rows = q.order_by(Sale.sale_date.desc(), Sale.id.desc()).limit(limit).all()

    # Summaries ALWAYS exclude cancelled invoices
    active_filters = list(base_filters) + [Sale.status != "cancelled"]
    if a.get("search"):
        s = f"%{a['search'].strip()}%"
        active_q = (
            db.session.query(
                func.coalesce(func.sum(Sale.taxable_amount), 0),
                func.coalesce(func.sum(Sale.cgst_amount), 0),
                func.coalesce(func.sum(Sale.sgst_amount), 0),
                func.coalesce(func.sum(Sale.igst_amount), 0),
                func.coalesce(func.sum(Sale.total_gst), 0),
                func.coalesce(func.sum(Sale.amount), 0),
                func.count(Sale.id),
            )
            .select_from(Sale)
            .join(Customer, Customer.id == Sale.customer_id)
            .filter(*active_filters)
            .filter(Customer.name.like(s) | Customer.company.like(s) | Sale.invoice_number.like(s))
        )
        cancelled_count = (
            db.session.query(func.count(Sale.id))
            .select_from(Sale)
            .join(Customer, Customer.id == Sale.customer_id)
            .filter(*base_filters, Sale.status == "cancelled")
            .filter(Customer.name.like(s) | Customer.company.like(s) | Sale.invoice_number.like(s))
            .scalar() or 0
        )
    else:
        active_q = db.session.query(
            func.coalesce(func.sum(Sale.taxable_amount), 0),
            func.coalesce(func.sum(Sale.cgst_amount), 0),
            func.coalesce(func.sum(Sale.sgst_amount), 0),
            func.coalesce(func.sum(Sale.igst_amount), 0),
            func.coalesce(func.sum(Sale.total_gst), 0),
            func.coalesce(func.sum(Sale.amount), 0),
            func.count(Sale.id),
        ).filter(*active_filters)
        cancelled_count = db.session.query(func.count(Sale.id)).filter(*base_filters, Sale.status == "cancelled").scalar() or 0

    t_taxable, t_cgst, t_sgst, t_igst, t_gst, t_total, active_count = active_q.one()

    ym = period_col(Sale.sale_date, "month")
    monthly_rows = (
        db.session.query(
            ym,
            func.coalesce(func.sum(Sale.taxable_amount), 0),
            func.coalesce(func.sum(Sale.cgst_amount), 0),
            func.coalesce(func.sum(Sale.sgst_amount), 0),
            func.coalesce(func.sum(Sale.igst_amount), 0),
            func.coalesce(func.sum(Sale.total_gst), 0),
            func.coalesce(func.sum(Sale.amount), 0),
            func.count(Sale.id),
        )
        .filter(*active_filters)
        .group_by(ym)
        .order_by(ym)
        .all()
    )

    yr = period_col(Sale.sale_date, "year")
    yearly_rows = (
        db.session.query(
            yr,
            func.coalesce(func.sum(Sale.taxable_amount), 0),
            func.coalesce(func.sum(Sale.cgst_amount), 0),
            func.coalesce(func.sum(Sale.sgst_amount), 0),
            func.coalesce(func.sum(Sale.igst_amount), 0),
            func.coalesce(func.sum(Sale.total_gst), 0),
            func.coalesce(func.sum(Sale.amount), 0),
            func.count(Sale.id),
        )
        .filter(*active_filters)
        .group_by(yr)
        .order_by(yr)
        .all()
    )

    by_rate_rows = (
        db.session.query(
            Sale.gst_rate,
            func.coalesce(func.sum(Sale.taxable_amount), 0),
            func.coalesce(func.sum(Sale.total_gst), 0),
            func.count(Sale.id),
        )
        .filter(*active_filters)
        .group_by(Sale.gst_rate)
        .order_by(Sale.gst_rate)
        .all()
    )

    def _agg(r_list):
        return [
            {
                "period": p,
                "taxable_amount": float(tx),
                "cgst_amount": float(cg),
                "sgst_amount": float(sg),
                "igst_amount": float(ig),
                "total_gst": float(tg),
                "total_amount": float(tot),
                "invoices": int(cnt),
            }
            for p, tx, cg, sg, ig, tg, tot, cnt in r_list
        ]

    return ok({
        "items": [
            {**s.to_dict(), "customer": cname, "company": comp, "product": pname}
            for s, cname, comp, pname in rows
        ],
        "summary": {
            "total_taxable": float(t_taxable or 0),
            "total_cgst": float(t_cgst or 0),
            "total_sgst": float(t_sgst or 0),
            "total_igst": float(t_igst or 0),
            "total_gst": float(t_gst or 0),
            "total_invoice": float(t_total or 0),
            "active_count": int(active_count or 0),
            "cancelled_count": int(cancelled_count or 0),
        },
        "monthly": _agg(monthly_rows),
        "yearly": _agg(yearly_rows),
        "by_rate": [
            {"gst_rate": float(r), "taxable_amount": float(tx), "total_gst": float(tg), "invoices": int(cnt)}
            for r, tx, tg, cnt in by_rate_rows
        ],
    })


@api_gst.put("/sales/<int:sid>/cancel")
@jwt_required()
def toggle_cancel_sale(sid):
    from inventory import apply_stock_movement
    from models import StockMovement
    s = db.get_or_404(Sale, sid)
    d = request.json or {}
    new_status = d.get("status")
    if new_status not in ("active", "cancelled", "returned"):
        new_status = "cancelled" if s.status == "active" else "active"

    prev_status = s.status or "active"
    if new_status != prev_status and s.product_id and int(s.quantity or 0) > 0:
        p = db.session.get(Product, s.product_id)
        if p:
            prior = (
                StockMovement.query.filter_by(reference_type="sale", reference_id=s.id)
                .order_by(StockMovement.id.asc())
                .all()
            )
            net_change = sum(int(m.quantity_change) for m in prior)
            try:
                if new_status in ("cancelled", "returned") and prev_status == "active":
                    # Restore only if a net sale deduction exists (or track return cycle without duplicate inflation)
                    if net_change < 0:
                        apply_stock_movement(
                            p, abs(net_change), "sale_return",
                            f"Stock restored — Invoice {s.invoice_number} {new_status}",
                            reference_type="sale", reference_id=s.id,
                            reference_key=f"sale:{s.id}:return:{len(prior) + 1}",
                        )
                elif new_status == "active" and prev_status in ("cancelled", "returned"):
                    apply_stock_movement(
                        p, -int(s.quantity), "sale_deduction",
                        f"Stock deducted — Invoice {s.invoice_number} restored",
                        reference_type="sale", reference_id=s.id,
                        reference_key=f"sale:{s.id}:deduct:{len(prior) + 1}",
                    )
            except ValueError as e:
                db.session.rollback()
                return err(str(e), 400)

    s.status = "cancelled" if new_status in ("cancelled", "returned") else "active"
    db.session.commit()
    return ok(s.to_dict(), f"Invoice {s.invoice_number} marked as {s.status}")


# ---------------- MODULE 3: PURCHASE GST & ITC ----------------
def _validate_purchase_payload(d, existing_id=None):
    supplier_name = (d.get("supplier_name") or "").strip()
    if not supplier_name:
        return "Supplier name is required"
    gstin = (d.get("supplier_gstin") or "").strip().upper()
    if not GSTIN_RE.match(gstin):
        return "Invalid 15-character supplier GSTIN (e.g. 33AABCU9603R1ZM)"
    inv_no = (d.get("invoice_number") or "").strip()
    if not inv_no:
        return "Purchase invoice number is required"
    dup = PurchaseGST.query.filter(
        PurchaseGST.supplier_gstin == gstin,
        PurchaseGST.invoice_number == inv_no,
    )
    if existing_id:
        dup = dup.filter(PurchaseGST.id != existing_id)
    if dup.first():
        return "A purchase record with this GSTIN and invoice number already exists"
    try:
        amt = float(d.get("amount", d.get("taxable_amount", 0)))
        if amt <= 0:
            return "Purchase amount must be greater than 0"
    except (TypeError, ValueError):
        return "Enter a valid purchase amount"
    try:
        rate = float(d.get("gst_rate", 18))
        if rate < 0 or rate > 100:
            return "GST rate must be between 0% and 100%"
    except (TypeError, ValueError):
        return "Enter a valid GST rate"
    if not d.get("invoice_date"):
        return "Invoice date is required"
    try:
        datetime.strptime(str(d["invoice_date"])[:10], "%Y-%m-%d")
    except ValueError:
        return "Invalid invoice date format (YYYY-MM-DD)"
    return None


@api_gst.get("/purchases")
@jwt_required()
def list_purchases():
    a = request.args
    filters = []
    if a.get("from"):
        filters.append(PurchaseGST.invoice_date >= a["from"])
    if a.get("to"):
        filters.append(PurchaseGST.invoice_date <= a["to"])
    if a.get("gst_rate") not in (None, ""):
        filters.append(PurchaseGST.gst_rate == float(a["gst_rate"]))
    if a.get("itc_status"):
        filters.append(PurchaseGST.itc_status == a["itc_status"].lower())
    if a.get("itc_eligible") in ("true", "false"):
        filters.append(PurchaseGST.itc_eligible == (a["itc_eligible"] == "true"))
    if a.get("search"):
        s = f"%{a['search'].strip()}%"
        filters.append(
            PurchaseGST.supplier_name.like(s)
            | PurchaseGST.supplier_gstin.like(s)
            | PurchaseGST.invoice_number.like(s)
        )

    rows = PurchaseGST.query.filter(*filters).order_by(PurchaseGST.invoice_date.desc(), PurchaseGST.id.desc()).all()

    tot = db.session.query(
        func.coalesce(func.sum(PurchaseGST.taxable_amount), 0),
        func.coalesce(func.sum(PurchaseGST.cgst_amount), 0),
        func.coalesce(func.sum(PurchaseGST.sgst_amount), 0),
        func.coalesce(func.sum(PurchaseGST.igst_amount), 0),
        func.coalesce(func.sum(PurchaseGST.total_gst), 0),
        func.coalesce(func.sum(PurchaseGST.total_amount), 0),
        func.coalesce(func.sum(PurchaseGST.eligible_itc_amount), 0),
        func.coalesce(func.sum(PurchaseGST.claimed_itc_amount), 0),
        func.coalesce(func.sum(PurchaseGST.reversed_itc_amount), 0),
        func.count(PurchaseGST.id),
    ).filter(*filters).one()

    t_taxable, t_cgst, t_sgst, t_igst, t_gst, t_total, t_elig, t_claimed, t_rev, cnt = tot
    inelig = max(0.0, float(t_gst or 0) - float(t_elig or 0))
    pending_itc = max(0.0, float(t_elig or 0) - float(t_claimed or 0) - float(t_rev or 0))

    def _agg_purchases(grp_col):
        res = (
            db.session.query(
                grp_col,
                func.coalesce(func.sum(PurchaseGST.taxable_amount), 0),
                func.coalesce(func.sum(PurchaseGST.total_gst), 0),
                func.coalesce(func.sum(PurchaseGST.eligible_itc_amount), 0),
                func.coalesce(func.sum(PurchaseGST.claimed_itc_amount), 0),
                func.coalesce(func.sum(PurchaseGST.reversed_itc_amount), 0),
                func.count(PurchaseGST.id),
            )
            .filter(*filters)
            .group_by(grp_col)
            .order_by(grp_col)
            .all()
        )
        return [
            {
                "period": p,
                "taxable_amount": float(tx),
                "total_gst": float(tg),
                "eligible_itc": float(el),
                "ineligible_gst": max(0.0, float(tg) - float(el)),
                "claimed_itc": float(cl),
                "reversed_itc": float(rv),
                "invoices": int(n),
            }
            for p, tx, tg, el, cl, rv, n in res
        ]

    return ok({
        "items": [p.to_dict() for p in rows],
        "summary": {
            "total_taxable": float(t_taxable or 0),
            "total_cgst": float(t_cgst or 0),
            "total_sgst": float(t_sgst or 0),
            "total_igst": float(t_igst or 0),
            "total_purchase_gst": float(t_gst or 0),
            "total_invoice": float(t_total or 0),
            "eligible_itc": float(t_elig or 0),
            "ineligible_gst": inelig,
            "claimed_itc": float(t_claimed or 0),
            "reversed_itc": float(t_rev or 0),
            "pending_itc": pending_itc,
            "count": int(cnt or 0),
        },
        "monthly": _agg_purchases(period_col(PurchaseGST.invoice_date, "month")),
        "yearly": _agg_purchases(period_col(PurchaseGST.invoice_date, "year")),
    })


def _save_purchase(record, d):
    gstin = d["supplier_gstin"].strip().upper()
    state_code = gstin[:2]
    inferred_supply = "intra" if state_code == "33" else "inter"
    supply_type = d.get("supply_type") if d.get("supply_type") in ("intra", "inter") else inferred_supply
    tax_mode = d.get("tax_mode") if d.get("tax_mode") in ("exclusive", "inclusive") else "exclusive"
    amt = d.get("amount", d.get("taxable_amount"))
    calc = calculate_gst_values(amt, d.get("gst_rate", 18), supply_type, tax_mode)
    itc = resolve_itc(
        calc["total_gst"],
        d.get("itc_eligible", False),
        d.get("itc_verified", False),
        d.get("itc_status", "pending" if d.get("itc_eligible") else "ineligible"),
        d.get("itc_rule_note", ""),
    )
    record.supplier_name = d["supplier_name"].strip()
    record.supplier_gstin = gstin
    record.invoice_number = d["invoice_number"].strip()
    record.invoice_date = datetime.strptime(str(d["invoice_date"])[:10], "%Y-%m-%d").date()
    record.supply_type = supply_type
    record.supplier_state = (d.get("supplier_state") or ("Tamil Nadu" if supply_type == "intra" else "Other State")).strip()
    record.tax_mode = tax_mode
    record.taxable_amount = calc["taxable_amount"]
    record.gst_rate = calc["gst_rate"]
    record.cgst_amount = calc["cgst_amount"]
    record.sgst_amount = calc["sgst_amount"]
    record.igst_amount = calc["igst_amount"]
    record.total_gst = calc["total_gst"]
    record.total_amount = calc["total_amount"]
    record.itc_eligible = itc["itc_eligible"]
    record.itc_verified = itc["itc_verified"]
    record.itc_status = itc["itc_status"]
    record.itc_rule_note = itc["itc_rule_note"]
    record.eligible_itc_amount = itc["eligible_itc_amount"]
    record.claimed_itc_amount = itc["claimed_itc_amount"]
    record.reversed_itc_amount = itc["reversed_itc_amount"]
    raw_pid = d.get("product_id")
    record.product_id = int(raw_pid) if raw_pid not in (None, "", 0, "0") else None
    record.quantity = max(0, int(d.get("quantity") or 0))
    record.receive_stock = bool(d.get("receive_stock"))


@api_gst.post("/purchases")
@jwt_required()
def create_purchase():
    from inventory import sync_purchase_stock
    d = request.json or {}
    msg = _validate_purchase_payload(d)
    if msg:
        return err(msg)
    rec = PurchaseGST()
    try:
        _save_purchase(rec, d)
        db.session.add(rec)
        db.session.flush()
        sync_purchase_stock(rec, rec.product_id, rec.quantity, rec.receive_stock)
        db.session.commit()
    except ValueError as e:
        db.session.rollback()
        return err(str(e), 400)
    return ok(rec.to_dict(), "Purchase GST record saved", 201)


@api_gst.put("/purchases/<int:pid>")
@jwt_required()
def update_purchase(pid):
    from inventory import sync_purchase_stock
    rec = db.get_or_404(PurchaseGST, pid)
    d = request.json or {}
    merged = {**rec.to_dict(), **d}
    msg = _validate_purchase_payload(merged, existing_id=pid)
    if msg:
        return err(msg)
    try:
        _save_purchase(rec, merged)
        sync_purchase_stock(rec, rec.product_id, rec.quantity, rec.receive_stock)
        db.session.commit()
    except ValueError as e:
        db.session.rollback()
        return err(str(e), 400)
    return ok(rec.to_dict(), "Purchase GST record updated")


@api_gst.delete("/purchases/<int:pid>")
@jwt_required()
def delete_purchase(pid):
    from inventory import sync_purchase_stock
    rec = db.get_or_404(PurchaseGST, pid)
    try:
        sync_purchase_stock(rec, rec.product_id, 0, False)
        db.session.delete(rec)
        db.session.commit()
    except ValueError as e:
        db.session.rollback()
        return err(str(e), 400)
    return ok(msg="Purchase GST record deleted")
