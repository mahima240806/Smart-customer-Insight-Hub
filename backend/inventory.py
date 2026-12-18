"""Inventory management: Product catalog, atomic stock movements, low-stock alerts, and Sales/Purchase hooks."""
from datetime import datetime
from flask import Blueprint, jsonify, request
from flask_jwt_extended import get_jwt, jwt_required
from sqlalchemy import func, inspect, text
from models import Alert, Product, PurchaseGST, Sale, StockMovement, db

api_inventory = Blueprint("api_inventory", __name__, url_prefix="/api/inventory")

ok = lambda data=None, msg="", code=200: (jsonify(success=True, data=data, message=msg), code)
err = lambda msg, code=400: (jsonify(success=False, data=None, message=msg), code)

VALID_MOVEMENT_TYPES = {
    "stock_in",
    "stock_out",
    "adjustment",
    "sale_deduction",
    "sale_return",
    "purchase_receipt",
    "purchase_reversal",
}

DEFAULT_UNITS = {
    "Fasteners & Service": "box",
    "Motors & Pumps": "unit",
    "Valves & Hydraulics": "pcs",
    "CNC & Machined Parts": "pcs",
}


def stock_status_for(qty, min_stock):
    q = int(qty or 0)
    m = int(min_stock or 0)
    if q <= 0:
        return "out_of_stock"
    if q <= m:
        return "low_stock"
    return "in_stock"


def serialize_product(p):
    sell = float(p.price or 0)
    buy = float(p.purchase_price or 0)
    qty = int(p.stock_qty or 0)
    min_q = int(p.min_stock or 0)
    return {
        "id": p.id,
        "name": p.name,
        "sku": p.sku or f"SKU-{p.id:04d}",
        "category": p.category or "General",
        "description": p.description or "",
        "unit": p.unit or "pcs",
        "purchase_price": buy,
        "price": sell,
        "selling_price": sell,
        "stock_qty": qty,
        "min_stock": min_q,
        "image_url": p.image_url or "",
        "is_active": bool(p.is_active if p.is_active is not None else True),
        "stock_status": stock_status_for(qty, min_q),
        "inventory_value": round(buy * qty, 2),
        "selling_value": round(sell * qty, 2),
        "updated_at": p.updated_at.isoformat() if p.updated_at else None,
    }


def _actor_name():
    try:
        return get_jwt().get("name") or "User"
    except Exception:
        return "System"


def apply_stock_movement(
    product,
    delta,
    movement_type,
    reason,
    reference_type="manual",
    reference_id=None,
    reference_key=None,
    unit_cost=None,
    actor=None,
):
    """Apply an atomic stock delta to `product` and log a `StockMovement` row."""
    if movement_type not in VALID_MOVEMENT_TYPES:
        raise ValueError(f"Unsupported stock movement type: {movement_type}")

    delta = int(delta)
    if reference_key:
        existing = StockMovement.query.filter_by(reference_key=reference_key).first()
        if existing:
            return existing, False

    # Lock / refresh row within active transaction before validating available stock
    db.session.flush()
    prev_qty = int(product.stock_qty or 0)
    new_qty = prev_qty + delta
    if new_qty < 0:
        raise ValueError(
            f"Insufficient stock for {product.name}: available {prev_qty} {product.unit or 'pcs'}, requested {abs(delta)}"
        )

    product.stock_qty = new_qty
    mv = StockMovement(
        product_id=product.id,
        movement_type=movement_type,
        quantity_change=delta,
        previous_qty=prev_qty,
        new_qty=new_qty,
        unit_cost=float(unit_cost if unit_cost is not None else (product.purchase_price or 0)),
        reason=(reason or movement_type.replace("_", " ").title()).strip()[:255],
        reference_type=reference_type,
        reference_id=reference_id,
        reference_key=reference_key,
        created_by=actor or _actor_name(),
    )
    db.session.add(mv)

    min_q = int(product.min_stock or 0)
    if delta < 0 and new_qty <= min_q:
        sev = "high" if new_qty == 0 else "medium"
        msg = (
            f"Out of stock: {product.name} ({product.sku or product.id})"
            if new_qty == 0
            else f"Low stock alert: {product.name} has {new_qty} {product.unit or 'pcs'} left (min {min_q})"
        )
        exists_alert = Alert.query.filter_by(type="inventory", is_read=False, message=msg).first()
        if not exists_alert:
            db.session.add(Alert(type="inventory", severity=sev, message=msg[:255]))

    db.session.flush()
    return mv, True


def sync_purchase_stock(rec, product_id, quantity, receive_stock, actor=None):
    """Keep Inventory synchronized cleanly when PurchaseGST records are created, edited, or deleted."""
    target_pid = int(product_id) if (product_id and int(product_id) > 0) else None
    target_qty = int(quantity or 0) if (receive_stock and target_pid and int(quantity or 0) > 0) else 0

    past = (
        StockMovement.query.filter_by(reference_type="purchase", reference_id=rec.id)
        .order_by(StockMovement.id.asc())
        .all()
    )
    by_prod = {}
    for m in past:
        by_prod[m.product_id] = by_prod.get(m.product_id, 0) + int(m.quantity_change)

    seq_base = len(past)

    # Reverse any prior product if the linked product was changed or unlinked
    for old_pid, applied in list(by_prod.items()):
        if applied and old_pid != target_pid:
            old_p = db.session.get(Product, old_pid)
            if old_p:
                seq_base += 1
                apply_stock_movement(
                    old_p,
                    -applied,
                    "purchase_reversal",
                    f"Purchase {rec.invoice_number} product unlinked/updated",
                    reference_type="purchase",
                    reference_id=rec.id,
                    reference_key=f"purchase:{rec.id}:rev:{old_pid}:{seq_base}",
                    actor=actor,
                )

    if target_pid:
        p = db.session.get(Product, target_pid)
        if not p:
            raise ValueError("Selected inventory product does not exist")
        prev_applied = by_prod.get(target_pid, 0)
        delta = target_qty - prev_applied
        if delta != 0:
            seq_base += 1
            m_type = "purchase_receipt" if delta > 0 else "purchase_reversal"
            reason = (
                f"Purchase received ({rec.invoice_number} · {rec.supplier_name})"
                if delta > 0
                else f"Purchase quantity adjusted/reversed ({rec.invoice_number})"
            )
            apply_stock_movement(
                p,
                delta,
                m_type,
                reason,
                reference_type="purchase",
                reference_id=rec.id,
                reference_key=f"purchase:{rec.id}:sync:{target_pid}:{seq_base}",
                unit_cost=(float(rec.taxable_amount or 0) / max(1, target_qty)) if target_qty > 0 else p.purchase_price,
                actor=actor,
            )


def migrate_inventory_schema():
    """Safely migrate existing `product` and `purchase_gst` tables and backfill initial inventory state."""
    insp = inspect(db.engine)
    tables = set(insp.get_table_names())

    if "product" in tables:
        existing = {c["name"] for c in insp.get_columns("product")}
        alters = [
            ("sku", "VARCHAR(50)"),
            ("description", "TEXT"),
            ("unit", "VARCHAR(20) DEFAULT 'pcs'"),
            ("purchase_price", "NUMERIC(10,2) DEFAULT 0"),
            ("stock_qty", "INTEGER DEFAULT 0 NOT NULL"),
            ("min_stock", "INTEGER DEFAULT 10 NOT NULL"),
            ("image_url", "TEXT"),
            ("is_active", "BOOLEAN DEFAULT 1 NOT NULL"),
            ("updated_at", "DATETIME"),
        ]
        for col, ddl in alters:
            if col not in existing:
                db.session.execute(text(f"ALTER TABLE product ADD COLUMN {col} {ddl}"))
        db.session.commit()

    if "purchase_gst" in tables:
        existing_p = {c["name"] for c in insp.get_columns("purchase_gst")}
        p_alters = [
            ("product_id", "INTEGER"),
            ("quantity", "INTEGER DEFAULT 0"),
            ("receive_stock", "BOOLEAN DEFAULT 0"),
        ]
        for col, ddl in p_alters:
            if col not in existing_p:
                db.session.execute(text(f"ALTER TABLE purchase_gst ADD COLUMN {col} {ddl}"))
        db.session.commit()

    # Backfill existing seeded products that lack SKU or initial stock
    products = Product.query.order_by(Product.id.asc()).all()
    if products:
        has_movements = StockMovement.query.count() > 0
        sample_qtys = [48, 8, 65, 34, 22, 0, 18, 12, 95, 7, 29, 41, 110, 6, 75, 25]
        sample_mins = [15, 12, 20, 10, 8, 6, 6, 5, 25, 10, 10, 12, 30, 10, 20, 5]
        changed = False
        for idx, p in enumerate(products):
            if not p.sku:
                cat_code = "".join(ch for ch in (p.category or "GEN").upper() if ch.isalpha())[:3] or "PRD"
                p.sku = f"{cat_code}-{p.id:04d}"
                changed = True
            if not p.unit:
                p.unit = "service" if "AMC" in (p.name or "") else DEFAULT_UNITS.get(p.category, "pcs")
                changed = True
            if not p.purchase_price or float(p.purchase_price) == 0:
                p.purchase_price = round(float(p.price or 0) * 0.72, 2)
                changed = True
            if not p.description:
                p.description = f"Industrial-grade {p.name} ({p.category})"
                changed = True
            if not has_movements and int(p.stock_qty or 0) == 0:
                init_q = sample_qtys[idx % len(sample_qtys)]
                init_m = sample_mins[idx % len(sample_mins)]
                p.min_stock = init_m
                p.stock_qty = init_q
                changed = True
                if init_q > 0:
                    db.session.add(
                        StockMovement(
                            product_id=p.id,
                            movement_type="stock_in",
                            quantity_change=init_q,
                            previous_qty=0,
                            new_qty=init_q,
                            unit_cost=float(p.purchase_price or 0),
                            reason="Opening warehouse stock balance",
                            reference_type="initial",
                            reference_id=p.id,
                            reference_key=f"init:{p.id}",
                            created_by="System",
                        )
                    )
        if changed:
            db.session.commit()


def _validate_product_payload(d, existing_id=None):
    name = (d.get("name") or "").strip()
    if not name:
        return "Product name is required"
    sku = (d.get("sku") or "").strip().upper()
    if not sku:
        return "SKU is required"
    dup = Product.query.filter(func.upper(Product.sku) == sku)
    if existing_id:
        dup = dup.filter(Product.id != existing_id)
    if dup.first():
        return f"SKU '{sku}' already exists"
    try:
        buy = float(d.get("purchase_price", 0) or 0)
        sell = float(d.get("selling_price", d.get("price", -1)))
        min_q = int(d.get("min_stock", 0) if d.get("min_stock") not in (None, "") else 0)
        stock_q = int(d.get("stock_qty", 0) if d.get("stock_qty") not in (None, "") else 0)
        if buy < 0 or sell < 0 or min_q < 0 or stock_q < 0:
            return "Prices and stock quantities cannot be negative"
    except (TypeError, ValueError):
        return "Enter valid numeric values for prices and stock quantities"
    return None


@api_inventory.get("/summary")
@jwt_required()
def inventory_summary():
    migrate_inventory_schema()
    prods = Product.query.filter(Product.is_active == True).order_by(Product.name.asc()).all()
    items = [serialize_product(p) for p in prods]
    low_items = [x for x in items if x["stock_status"] == "low_stock"]
    out_items = [x for x in items if x["stock_status"] == "out_of_stock"]
    in_items = [x for x in items if x["stock_status"] == "in_stock"]

    mvs = (
        db.session.query(StockMovement, Product.name, Product.sku, Product.unit)
        .join(Product, Product.id == StockMovement.product_id)
        .order_by(StockMovement.created_at.desc(), StockMovement.id.desc())
        .limit(15)
        .all()
    )
    recent_movements = [
        {**m.to_dict(), "product_name": pname, "sku": psku, "unit": punit}
        for m, pname, psku, punit in mvs
    ]

    return ok({
        "total_products": len(items),
        "total_stock_qty": sum(x["stock_qty"] for x in items),
        "total_inventory_value": round(sum(x["inventory_value"] for x in items), 2),
        "total_selling_value": round(sum(x["selling_value"] for x in items), 2),
        "in_stock_count": len(in_items),
        "low_stock_count": len(low_items),
        "out_of_stock_count": len(out_items),
        "restock_needed_count": len(low_items) + len(out_items),
        "low_stock_items": out_items + low_items,
        "recent_movements": recent_movements,
        "categories": sorted({x["category"] for x in items if x["category"]}),
    })


@api_inventory.get("/products")
@jwt_required()
def list_products():
    migrate_inventory_schema()
    q = Product.query.filter(Product.is_active == True)
    a = request.args
    search = (a.get("search") or "").strip().lower()
    cat = (a.get("category") or "").strip()
    status = (a.get("stock_status") or "").strip()
    if cat:
        q = q.filter(Product.category == cat)
    items = [serialize_product(p) for p in q.order_by(Product.id.desc()).all()]
    if search:
        items = [
            x for x in items
            if search in x["name"].lower() or search in x["sku"].lower() or search in x["category"].lower()
        ]
    if status in ("in_stock", "low_stock", "out_of_stock"):
        items = [x for x in items if x["stock_status"] == status]
    return ok(items)


@api_inventory.post("/products")
@jwt_required()
def create_product():
    d = request.json or {}
    msg = _validate_product_payload(d)
    if msg:
        return err(msg)

    init_qty = int(d.get("stock_qty", 0) or 0)
    p = Product(
        name=d["name"].strip(),
        sku=d["sku"].strip().upper(),
        category=(d.get("category") or "General").strip(),
        description=(d.get("description") or "").strip(),
        unit=(d.get("unit") or "pcs").strip(),
        purchase_price=round(float(d.get("purchase_price", 0) or 0), 2),
        price=round(float(d.get("selling_price", d.get("price", 0))), 2),
        stock_qty=0,
        min_stock=int(d.get("min_stock", 10) if d.get("min_stock") not in (None, "") else 10),
        image_url=(d.get("image_url") or "").strip(),
        is_active=True,
    )
    try:
        db.session.add(p)
        db.session.flush()
        if init_qty > 0:
            apply_stock_movement(
                p,
                init_qty,
                "stock_in",
                "Initial opening stock",
                reference_type="initial",
                reference_id=p.id,
                reference_key=f"init:{p.id}",
                unit_cost=p.purchase_price,
            )
        db.session.commit()
    except Exception as e:
        db.session.rollback()
        return err(str(e), 400)
    return ok(serialize_product(p), "Product added to inventory", 201)


@api_inventory.put("/products/<int:pid>")
@jwt_required()
def update_product(pid):
    p = db.get_or_404(Product, pid)
    d = request.json or {}
    merged = {**serialize_product(p), **d}
    msg = _validate_product_payload(merged, existing_id=pid)
    if msg:
        return err(msg)

    try:
        p.name = merged["name"].strip()
        p.sku = merged["sku"].strip().upper()
        p.category = (merged.get("category") or "General").strip()
        p.description = (merged.get("description") or "").strip()
        p.unit = (merged.get("unit") or "pcs").strip()
        p.purchase_price = round(float(merged.get("purchase_price", 0) or 0), 2)
        p.price = round(float(merged.get("selling_price", merged.get("price", p.price))), 2)
        p.min_stock = int(merged.get("min_stock", p.min_stock) if merged.get("min_stock") not in (None, "") else p.min_stock)
        if "image_url" in d:
            p.image_url = (d.get("image_url") or "").strip()

        if "stock_qty" in d and d["stock_qty"] not in (None, ""):
            new_q = int(d["stock_qty"])
            delta = new_q - int(p.stock_qty or 0)
            if delta != 0:
                apply_stock_movement(
                    p,
                    delta,
                    "adjustment",
                    (d.get("adjustment_reason") or "Manual stock edit on product update").strip(),
                    reference_type="manual",
                )
        db.session.commit()
    except Exception as e:
        db.session.rollback()
        return err(str(e), 400)
    return ok(serialize_product(p), "Product updated")


@api_inventory.delete("/products/<int:pid>")
@jwt_required()
def delete_product(pid):
    p = db.get_or_404(Product, pid)
    has_sales = Sale.query.filter_by(product_id=pid).first() is not None
    if has_sales:
        p.is_active = False
        db.session.commit()
        return ok({"archived": True}, f"{p.name} archived (linked to historical sales invoices)")
    db.session.delete(p)
    db.session.commit()
    return ok({"deleted": True}, f"{p.name} deleted")


def _manual_stock_op(kind):
    d = request.json or {}
    pid = d.get("product_id")
    if not pid:
        return err("Select a product")
    p = db.session.get(Product, int(pid))
    if not p or not p.is_active:
        return err("Product not found", 404)

    ref_key = (d.get("reference_key") or "").strip() or None
    reason = (d.get("reason") or "").strip()

    try:
        if kind == "adjust":
            if not reason:
                return err("Adjustment reason is required")
            if d.get("new_qty") not in (None, ""):
                new_q = int(d["new_qty"])
                if new_q < 0:
                    return err("Adjusted quantity cannot be negative")
                delta = new_q - int(p.stock_qty or 0)
            else:
                delta = int(d.get("delta_qty", 0))
            if delta == 0:
                return err("Stock quantity is already at the specified level")
            mv, created = apply_stock_movement(
                p,
                delta,
                "adjustment",
                reason,
                reference_type="manual",
                reference_key=ref_key,
            )
        else:
            qty = int(d.get("quantity", 0) or 0)
            if qty <= 0:
                return err("Quantity must be greater than 0")
            delta = qty if kind == "in" else -qty
            mv_type = "stock_in" if kind == "in" else "stock_out"
            default_reason = "Manual Stock In" if kind == "in" else "Manual Stock Out"
            unit_cost = d.get("unit_cost") if kind == "in" and d.get("unit_cost") not in (None, "") else None
            mv, created = apply_stock_movement(
                p,
                delta,
                mv_type,
                reason or default_reason,
                reference_type="manual",
                reference_key=ref_key,
                unit_cost=unit_cost,
            )
        db.session.commit()
    except Exception as e:
        db.session.rollback()
        return err(str(e), 400)

    return ok({"product": serialize_product(p), "movement": mv.to_dict(), "duplicate": not created}, "Stock updated")


@api_inventory.post("/stock-in")
@jwt_required()
def stock_in():
    return _manual_stock_op("in")


@api_inventory.post("/stock-out")
@jwt_required()
def stock_out():
    return _manual_stock_op("out")


@api_inventory.post("/adjust")
@jwt_required()
def adjust_stock():
    return _manual_stock_op("adjust")


@api_inventory.get("/movements")
@jwt_required()
def list_movements():
    migrate_inventory_schema()
    a = request.args
    q = db.session.query(StockMovement, Product.name, Product.sku, Product.unit).join(
        Product, Product.id == StockMovement.product_id
    )
    if a.get("product_id"):
        q = q.filter(StockMovement.product_id == int(a["product_id"]))
    if a.get("movement_type"):
        q = q.filter(StockMovement.movement_type == a["movement_type"])
    search = (a.get("search") or "").strip()
    if search:
        like = f"%{search}%"
        q = q.filter(
            Product.name.ilike(like)
            | Product.sku.ilike(like)
            | StockMovement.reason.ilike(like)
        )
    limit = min(250, max(1, int(a.get("limit", 100) or 100)))
    rows = q.order_by(StockMovement.created_at.desc(), StockMovement.id.desc()).limit(limit).all()
    return ok([{**m.to_dict(), "product_name": pname, "sku": psku, "unit": punit} for m, pname, psku, punit in rows])
