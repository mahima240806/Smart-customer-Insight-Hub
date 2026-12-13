"""python seed.py  -> creates tables, demo data (300 customers, ~3000 sales, feedback) and trains all models."""
import random, bcrypt
from datetime import date, timedelta, datetime
from app import app
from models import *
import ml
random.seed(7)
FN = "Rahul Priya Amit Sneha Vikram Anitha Karthik Divya Arjun Meena Suresh Lakshmi Ravi Kavya Ganesh Deepa Vijay Nisha Hari Pooja".split()
LN = "Sharma Nair Kumar Reddy Singh Iyer Menon Rao Pillai Gupta Krishnan Das".split()
CITY = "Coimbatore Chennai Bengaluru Hyderabad Kochi Madurai Mumbai Pune".split()
PROD = {"Software": [("CRM Licence", 25000), ("Billing App", 12000), ("Cloud Backup", 6000)],
        "Hardware": [("Laptop", 55000), ("Printer", 14000), ("Router", 3500), ("Monitor", 11000)],
        "Services": [("AMC Contract", 18000), ("Installation", 2500), ("Training", 8000)],
        "Accessories": [("Keyboard", 1200), ("Mouse", 600), ("UPS", 6500), ("Headset", 1800)]}
POS = ["Excellent service, very happy", "Great product quality, thank you", "Fast delivery and helpful staff",
       "Good experience overall", "Support team was very helpful"]
NEU = ["Product is okay", "Average experience", "Delivered as described", "It works as expected"]
NEG = ["Delivery was late again, very disappointed", "Billing error on my invoice, charged twice",
       "Poor support, no one called back", "Product quality is bad, received damaged item",
       "Price is too expensive compared to others", "Very late delivery and rude response"]

with app.app_context():
    db.drop_all(); db.create_all()
    pw = lambda p: bcrypt.hashpw(p.encode(), bcrypt.gensalt()).decode()
    db.session.add_all([User(name="Admin", email="admin@crm.com", password_hash=pw("Admin@123"), role="admin"),
                        User(name="Staff One", email="staff1@crm.com", password_hash=pw("Staff@123")),
                        User(name="Staff Two", email="staff2@crm.com", password_hash=pw("Staff@123"))])
    prods = [Product(name=n, category=c, price=p) for c, l in PROD.items() for n, p in l]
    db.session.add_all(prods); db.session.commit()
    today = date.today(); start = today - timedelta(days=540)
    for i in range(300):
        n = f"{random.choice(FN)} {random.choice(LN)}"
        c = Customer(name=n, email=f"{n.lower().replace(' ', '.')}{i}@mail.com", phone=f"9{random.randint(100000000, 999999999)}",
                     company=f"{random.choice(LN)} Enterprises", city=random.choice(CITY),
                     created_at=datetime.combine(start + timedelta(days=random.randint(0, 500)), datetime.min.time()))
        db.session.add(c); db.session.flush()
        kind = random.choices(["loyal", "normal", "churner", "new"], [0.2, 0.45, 0.25, 0.1])[0]
        first = c.created_at.date()
        last = today - timedelta(days=random.randint(120, 400)) if kind == "churner" else today
        if kind == "new": first = today - timedelta(days=random.randint(5, 60))
        nsales = {"loyal": random.randint(15, 30), "normal": random.randint(5, 14), "churner": random.randint(2, 8), "new": random.randint(1, 3)}[kind]
        if last <= first: last = first + timedelta(days=10)
        for _ in range(nsales):
            p = random.choice(prods[:4] if kind == "loyal" and random.random() < .5 else prods)
            q = random.randint(1, 3); d = first + timedelta(days=random.randint(0, (min(last, today) - first).days))
            s = Sale(customer_id=c.id, product_id=p.id, quantity=q, amount=float(p.price) * q, sale_date=d)
            db.session.add(s); db.session.flush()
            st = "paid" if (today - d).days > 45 or random.random() < .85 else random.choice(["pending", "partial"])
            paid = float(s.amount) if st == "paid" else (float(s.amount) / 2 if st == "partial" else 0)
            db.session.add(Payment(sale_id=s.id, customer_id=c.id, amount_paid=paid, due_amount=float(s.amount) - paid,
                                   payment_date=d if paid else None, due_date=d + timedelta(days=15),
                                   method=random.choice(["UPI", "Card", "Cash", "Bank"]), status=st))
        for _ in range(random.randint(1, 5)):
            db.session.add(Interaction(customer_id=c.id, type=random.choice(["call", "email", "meeting", "whatsapp", "visit"]),
                                       notes="Discussed requirements and follow-up",
                                       interaction_date=datetime.combine(first + timedelta(days=random.randint(0, max(1, (last - first).days))), datetime.min.time())))
        for _ in range(random.randint(1, 3)):
            w = [0.2, 0.2, 0.6] if kind == "churner" else [0.65, 0.2, 0.15]
            msg = random.choice(random.choices([POS, NEU, NEG], w)[0])
            lab, sc = ml.sentiment(msg)
            db.session.add(Feedback(customer_id=c.id, message=msg, rating={"positive": 5, "neutral": 3, "negative": random.randint(1, 2)}[lab],
                                    sentiment=lab, sentiment_score=sc, is_complaint=lab == "negative",
                                    status=random.choice(["open", "resolved"]) if lab == "negative" else "resolved",
                                    created_at=datetime.combine(today - timedelta(days=random.randint(0, 300)), datetime.min.time())))
    # deliberate anomalies: two spike days
    for k in (40, 95):
        c = random.randint(1, 300)
        for _ in range(6): db.session.add(Sale(customer_id=c, product_id=prods[3].id, quantity=3, amount=165000, sale_date=today - timedelta(days=k)))
    db.session.commit()
    print("Data seeded. Training models...")
    print("Churn:", ml.train_churn(app.config["CHURN_DAYS"]))
    print("Segments:", ml.segment())
    print("CLV:", ml.train_clv())
    print("Done. Login: admin@crm.com / Admin@123")
