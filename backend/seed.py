"""python seed.py -> seeds real-world small-scale Precision Engineering & Industrial Parts SME data and trains ML models."""
import random
import bcrypt
from datetime import date, timedelta, datetime
from app import app
from models import db, User, Customer, Product, Sale, Payment, Interaction, Feedback, Followup, GSTRate, PurchaseGST
from gst import calculate_gst_values, ensure_default_rates, infer_state_and_supply, resolve_itc
from integrations import ensure_default_integrations
from inventory import migrate_inventory_schema
import ml

random.seed(24)

FIRST_NAMES = [
    "Karthik", "Suresh", "Ramesh", "Priya", "Anitha", "Vikram", "Arjun", "Divya",
    "Murugan", "Lakshmi", "Ganesh", "Deepa", "Senthil", "Kavya", "Prakash", "Meena",
    "Rajesh", "Nisha", "Harish", "Pooja", "Bala", "Saravanan", "Vignesh", "Revathi",
]
LAST_NAMES = [
    "Subramanian", "Nair", "Reddy", "Iyer", "Gounder", "Patel", "Kulkarni", "Rao",
    "Pillai", "Menon", "Krishnan", "Sharma", "Deshmukh", "Joshi", "Chettiar", "Verma",
]
COMP_PREFIX = [
    "Sri Murugan", "Kovai", "Apex", "Bharath", "Lakshmi", "Narmada", "Vanguard",
    "Deccan", "Cauvery", "Metro", "Surya", "Triveni", "Sakthi", "Meenakshi",
    "Shakti", "Kongu", "Vijaya", "Titan", "Premier", "Navrang", "Prime", "Sovereign",
]
COMP_SUFFIX = [
    "Precision Works", "CNC Turners", "Hydraulics & Valves", "Foundry & Castings",
    "Engineering Works", "Auto Ancillaries", "Pump Systems", "Fabricators",
    "Industrial Supplies", "Gear & Drives", "Machineries", "Agro Mills",
    "Panel Builders", "Tooling Pvt Ltd", "Components", "Metal Craft",
]
CITIES = [
    ("Coimbatore", ["SIDCO Industrial Estate, Kurichi", "Avinashi Road, Peelamedu", "Ganapathy Industrial Hub", "Mettupalayam Road"]),
    ("Chennai", ["Ambattur Industrial Estate", "Guindy SIDCO Sector", "Sriperumbudur SIPCOT", "Padi Industrial Area"]),
    ("Hosur", ["SIPCOT Phase I", "SIPCOT Phase II", "Mookandapalli Industrial Area", "Bagalur Road"]),
    ("Bengaluru", ["Peenya 2nd Stage", "Peenya 4th Phase", "Bommasandra Industrial Area", "Electronic City Phase I"]),
    ("Pune", ["Bhosari MIDC", "Chakan Industrial Area", "Pimpri Industrial Belt", "Talegaon MIDC"]),
    ("Rajkot", ["Shapar Veraval GIDC", "Metoda GIDC Gate 2", "Aji Industrial Estate", "Lodhika GIDC"]),
    ("Madurai", ["Kappalur SIDCO Estate", "K. Pudur Industrial Park", "Thirumangalam Highway", "Dindigul Road"]),
    ("Hyderabad", ["Balanagar Industrial Estate", "Jeedimetla IDA", "Katedan Industrial Park", "Pashamylaram IDA"]),
]

PRODUCTS = {
    "CNC & Machined Parts": [
        ("SS304 CNC Turned Shaft", 2850),
        ("Brass Precision Bushing (10 pcs)", 1650),
        ("MS Flange Coupling 40mm", 1240),
        ("CNC Alloy Gear Pinion", 4200),
    ],
    "Motors & Pumps": [
        ("1HP Single-Phase Induction Motor", 11800),
        ("2HP Submersible Borewell Pump", 16500),
        ("Centrifugal Coolant Pump 0.5HP", 6400),
        ("VFD Speed Controller 1.5kW", 13200),
    ],
    "Valves & Hydraulics": [
        ("SS Ball Valve 1-Inch Threaded", 1450),
        ("Hydraulic Pressure Relief Valve", 3900),
        ("Cast Iron Gate Valve 2-Inch", 5100),
        ("Pneumatic Solenoid Valve 24V", 2250),
    ],
    "Fasteners & Service": [
        ("HT Hex Bolt & Nut Box (500 pcs)", 1850),
        ("SKF Deep Groove Bearing 6205 (10 pcs)", 2600),
        ("Industrial V-Belt B48 Pack", 950),
        ("Annual Preventive AMC Service", 18500),
    ],
}

INTERACTION_NOTES = [
    "Shared GST quotation for CNC shaft batch; awaiting purchase order",
    "Confirmed dispatch via TCI Freight and shared LR tracking number",
    "Followed up on NEFT credit payment due this week",
    "Technical call on 2HP pump head pressure and motor mounting specs",
    "Sent brass bushing samples for incoming QC inspection",
    "Discussed quarterly rate contract renewal and 5% bulk tier pricing",
    "Field engineer visited workshop for VFD drive commissioning",
]

POS_FEEDBACK = [
    "Machining tolerance on SS304 shafts was spot-on, zero QC rejections",
    "2HP submersible pumps arrived well packed and tested smoothly",
    "Fast dispatch via lorry transport, helpful technical team",
    "Consistent SKF bearing quality and reliable ready stock",
    "Very satisfied with solenoid valve performance on our assembly line",
]
NEU_FEEDBACK = [
    "Delivered as per drawing specifications, packaging was okay",
    "Standard lead time, GST invoice and DC challan matched the PO",
    "Product works as expected for our workshop load",
    "Average turnaround time, material quality is satisfactory",
]
NEG_FEEDBACK = [
    "Delivery was late by 4 days via transporter, held up our assembly line",
    "Billing error on GST invoice, freight charge was billed twice",
    "Poor support on motor warranty claim, no call back from service engineer",
    "Product quality issue on flange batch, surface finish had rust and damage",
    "Pricing is too expensive compared to local SIDCO vendors",
    "Very late delivery and rude response from dispatch desk",
]

with app.app_context():
    db.drop_all()
    db.create_all()
    ensure_default_rates()

    pw = lambda p: bcrypt.hashpw(p.encode(), bcrypt.gensalt()).decode()
    db.session.add_all([
        User(name="Mahima S", email="admin@crm.com", password_hash=pw("Admin@123"), role="admin"),
        User(name="Divya Menon", email="staff1@crm.com", password_hash=pw("Staff@123"), role="staff"),
        User(name="Arjun Nair", email="staff2@crm.com", password_hash=pw("Staff@123"), role="staff"),
    ])

    prods = [Product(name=n, category=c, price=p) for c, items in PRODUCTS.items() for n, p in items]
    db.session.add_all(prods)
    db.session.commit()

    today = date.today()
    start = today - timedelta(days=540)
    used_companies = set()
    inv_seq = 1000
    rate_choices = [5.0, 12.0, 18.0, 18.0, 18.0, 28.0, 0.0]

    for i in range(240):
        person = f"{random.choice(FIRST_NAMES)} {random.choice(LAST_NAMES)}"
        while True:
            company = f"{random.choice(COMP_PREFIX)} {random.choice(COMP_SUFFIX)}"
            if company not in used_companies or len(used_companies) > 300:
                used_companies.add(company)
                break
        slug = "".join(ch for ch in company.lower() if ch.isalnum())[:16]
        city, streets = random.choice(CITIES)
        address = f"Plot {random.randint(12, 185)}, {random.choice(streets)}, {city}"
        phone = f"{random.choice(['98', '94', '97', '96', '99'])}{random.randint(10000000, 99999999)}"
        role_mail = random.choice(["purchase", "accounts", "stores", "orders"])

        kind = random.choices(["oem_loyal", "workshop", "churner", "new"], [0.22, 0.45, 0.23, 0.10])[0]
        created_day = (today - timedelta(days=random.randint(5, 55))) if kind == "new" else (start + timedelta(days=random.randint(0, 140)))
        c = Customer(
            name=person,
            email=f"{role_mail}@{slug}{i}.in",
            phone=phone,
            company=company,
            city=city,
            address=address,
            created_at=datetime.combine(created_day, datetime.min.time()),
        )
        db.session.add(c)
        db.session.flush()

        first = c.created_at.date()
        last = today - timedelta(days=random.randint(120, 260)) if kind == "churner" else today
        if last <= first:
            last = first + timedelta(days=10)

        nsales = {
            "oem_loyal": random.randint(14, 26),
            "workshop": random.randint(5, 13),
            "churner": random.randint(2, 7),
            "new": random.randint(1, 3),
        }[kind]

        for _ in range(nsales):
            pool = prods[:8] if kind == "oem_loyal" and random.random() < 0.6 else prods
            p = random.choice(pool)
            qty = random.randint(2, 8) if kind == "oem_loyal" else random.randint(1, 4)
            span = max(1, (min(last, today) - first).days)
            d = first + timedelta(days=random.randint(0, span))
            base_amt = round(float(p.price) * qty, 2)
            c_state, s_type = infer_state_and_supply(city)
            g_rate = 18.0 if p.category in ("CNC & Machined Parts", "Motors & Pumps") else random.choice(rate_choices)
            t_mode = "exclusive" if random.random() < 0.85 else "inclusive"
            gst = calculate_gst_values(base_amt, g_rate, s_type, t_mode)
            amt = gst["total_amount"]
            inv_seq += 1
            sale_status = "cancelled" if random.random() < 0.03 else "active"
            s = Sale(
                customer_id=c.id,
                product_id=p.id,
                quantity=qty,
                amount=amt,
                sale_date=d,
                invoice_number=f"INV-{d.year}-{inv_seq:04d}",
                taxable_amount=gst["taxable_amount"],
                gst_rate=gst["gst_rate"],
                supply_type=gst["supply_type"],
                customer_state=c_state,
                tax_mode=gst["tax_mode"],
                cgst_amount=gst["cgst_amount"],
                sgst_amount=gst["sgst_amount"],
                igst_amount=gst["igst_amount"],
                total_gst=gst["total_gst"],
                status=sale_status,
            )
            db.session.add(s)
            db.session.flush()

            age = (today - d).days
            st = "paid" if sale_status == "cancelled" or age > 45 or random.random() < 0.80 else random.choice(["pending", "partial"])
            paid = 0.0 if sale_status == "cancelled" else (amt if st == "paid" else (round(amt * 0.5, 2) if st == "partial" else 0.0))
            due_amt = 0.0 if sale_status == "cancelled" else round(amt - paid, 2)
            due_dt = d + timedelta(days=15)
            db.session.add(Payment(
                sale_id=s.id,
                customer_id=c.id,
                amount_paid=paid,
                due_amount=due_amt,
                payment_date=d if paid else None,
                due_date=due_dt,
                method=random.choice(["Bank", "UPI", "Card", "Cash"]),
                status=st,
            ))
            if sale_status == "active" and st != "paid" and random.random() < 0.35:
                db.session.add(Followup(
                    customer_id=c.id,
                    reason=f"Collect ₹{int(amt - paid):,} ({company})",
                    due_date=due_dt,
                    status="pending",
                ))

        for _ in range(random.randint(1, 4)):
            span = max(1, (min(last, today) - first).days)
            idate = datetime.combine(first + timedelta(days=random.randint(0, span)), datetime.min.time())
            db.session.add(Interaction(
                customer_id=c.id,
                type=random.choice(["call", "email", "meeting", "whatsapp", "visit"]),
                notes=random.choice(INTERACTION_NOTES),
                interaction_date=idate,
            ))

        for _ in range(random.randint(1, 3)):
            weights = [0.15, 0.20, 0.65] if kind == "churner" else [0.68, 0.18, 0.14]
            msg = random.choice(random.choices([POS_FEEDBACK, NEU_FEEDBACK, NEG_FEEDBACK], weights)[0])
            lab, sc = ml.sentiment(msg)
            db.session.add(Feedback(
                customer_id=c.id,
                message=msg,
                rating={"positive": 5, "neutral": 3, "negative": random.randint(1, 2)}[lab],
                sentiment=lab,
                sentiment_score=sc,
                is_complaint=lab == "negative",
                status=random.choice(["open", "resolved"]) if lab == "negative" else "resolved",
                created_at=datetime.combine(today - timedelta(days=random.randint(0, 280)), datetime.min.time()),
            ))

    # Realistic quarterly OEM bulk procurement spikes for Anomaly Detection
    for days_ago in (38, 92):
        cid = random.randint(1, 240)
        for _ in range(6):
            p = prods[5]  # 2HP Submersible Borewell Pump
            qty = 3
            sdate = today - timedelta(days=days_ago)
            gst = calculate_gst_values(float(p.price) * qty, 18.0, "intra", "exclusive")
            amt = gst["total_amount"]
            inv_seq += 1
            s = Sale(
                customer_id=cid,
                product_id=p.id,
                quantity=qty,
                amount=amt,
                sale_date=sdate,
                invoice_number=f"INV-{sdate.year}-{inv_seq:04d}",
                taxable_amount=gst["taxable_amount"],
                gst_rate=gst["gst_rate"],
                supply_type="intra",
                customer_state="Tamil Nadu",
                tax_mode="exclusive",
                cgst_amount=gst["cgst_amount"],
                sgst_amount=gst["sgst_amount"],
                igst_amount=gst["igst_amount"],
                total_gst=gst["total_gst"],
                status="active",
            )
            db.session.add(s)
            db.session.flush()
            db.session.add(Payment(
                sale_id=s.id, customer_id=cid, amount_paid=amt, due_amount=0,
                payment_date=s.sale_date, due_date=s.sale_date + timedelta(days=15), method="Bank", status="paid",
            ))

    # Realistic MSME Purchase GST & Input Tax Credit (ITC) records
    SUPPLIERS = [
        ("Salem Steel Alloys Pvt Ltd", "33AABCS1429B1Z5", "Tamil Nadu", "intra", 18.0, True, True, "claimed", "Eligible Sec 16(1) raw material input verified in GSTR-2B"),
        ("Kovai Carbide Toolings", "33AAACK8821D1Z2", "Tamil Nadu", "intra", 18.0, True, True, "claimed", "Verified CNC cutting inserts used in taxable production"),
        ("Bharat Bearings & Drives", "29AAACB4419M1Z9", "Karnataka", "inter", 18.0, True, True, "claimed", "Inter-state IGST purchase verified against e-way bill"),
        ("Peenya Hydraulics Components", "29AADCP7732K1Z1", "Karnataka", "inter", 28.0, True, True, "claimed", "Capital spare assembly — eligible after invoice matching"),
        ("Ambattur Industrial Lubricants", "33AABCA5510E1Z8", "Tamil Nadu", "intra", 18.0, True, False, "pending", "Awaiting GSTR-2B reflection before ITC claim"),
        ("Sri Lakshmi Packaging Cartons", "33AABCS9012H1Z4", "Tamil Nadu", "intra", 12.0, True, True, "claimed", "Packing material input ITC verified"),
        ("Gujarat Forgings & Flanges", "24AAACG3190L1Z7", "Gujarat", "inter", 18.0, True, False, "pending", "Goods received; supplier GSTR-1 filing pending"),
        ("Kovai Executive Canteen Services", "33AADCK2094R1Z3", "Tamil Nadu", "intra", 5.0, False, True, "ineligible", "Blocked credit u/s 17(5)(b) — outdoor catering / food"),
        ("Metro Auto Care & Insurance", "33AABCM6418P1Z6", "Tamil Nadu", "intra", 18.0, False, True, "ineligible", "Blocked credit u/s 17(5)(a) — passenger motor vehicle servicing"),
        ("Aravind Civil Contractors", "33AAACA7823N1Z0", "Tamil Nadu", "intra", 18.0, False, True, "ineligible", "Blocked credit u/s 17(5)(c) — factory building works contract"),
        ("Pune CNC Spindles India Ltd", "27AAACP4820F1Z5", "Maharashtra", "inter", 18.0, True, True, "reversed", "ITC reversed under Rule 37 (payment beyond 180 days)"),
        ("Hosur Fasteners Depot", "33AABCH3917Q1Z2", "Tamil Nadu", "intra", 12.0, True, True, "claimed", "Fastener consumables reconciled with stock register"),
    ]
    for p_idx in range(32):
        sup_name, gstin, st_name, s_type, g_rate, elig, verif, itc_st, note = SUPPLIERS[p_idx % len(SUPPLIERS)]
        inv_date = today - timedelta(days=int(p_idx * 13 + random.randint(1, 6)))
        taxable = round(random.uniform(12500, 94000), 2)
        gst = calculate_gst_values(taxable, g_rate, s_type, "exclusive")
        itc = resolve_itc(gst["total_gst"], elig, verif, itc_st, note)
        db.session.add(PurchaseGST(
            supplier_name=sup_name,
            supplier_gstin=gstin,
            invoice_number=f"PUR-{inv_date.year}-{301 + p_idx:04d}",
            invoice_date=inv_date,
            supply_type=gst["supply_type"],
            supplier_state=st_name,
            tax_mode="exclusive",
            taxable_amount=gst["taxable_amount"],
            gst_rate=gst["gst_rate"],
            cgst_amount=gst["cgst_amount"],
            sgst_amount=gst["sgst_amount"],
            igst_amount=gst["igst_amount"],
            total_gst=gst["total_gst"],
            total_amount=gst["total_amount"],
            **itc,
        ))

    db.session.commit()
    migrate_inventory_schema()
    ensure_default_integrations()
    print("Precision Engineering MSME data seeded. Training models...")
    print("Churn:", ml.train_churn(app.config["CHURN_DAYS"]))
    print("Segments:", ml.segment())
    print("CLV:", ml.train_clv())
    print("Anomalies:", len(ml.anomalies()["anomalies"]), "days flagged")
    print("Done. Login: admin@crm.com / Admin@123")
