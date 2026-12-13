from datetime import datetime, date
from decimal import Decimal
from flask_sqlalchemy import SQLAlchemy
db = SQLAlchemy()

class Mixin:
    def to_dict(self):
        out = {}
        for c in self.__table__.columns:
            v = getattr(self, c.name)
            if isinstance(v, (datetime, date)): v = v.isoformat()
            elif isinstance(v, Decimal): v = float(v)
            if c.name != "password_hash": out[c.name] = v
        return out

class User(db.Model, Mixin):
    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(100)); email = db.Column(db.String(120), unique=True)
    password_hash = db.Column(db.String(200)); role = db.Column(db.String(10), default="staff")
    created_at = db.Column(db.DateTime, default=datetime.utcnow)

class Customer(db.Model, Mixin):
    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(100), nullable=False); email = db.Column(db.String(120))
    phone = db.Column(db.String(20)); company = db.Column(db.String(120)); city = db.Column(db.String(60))
    address = db.Column(db.String(255)); segment = db.Column(db.String(20), default="New")
    status = db.Column(db.String(10), default="active"); churn_risk = db.Column(db.Float, default=0)
    predicted_clv = db.Column(db.Numeric(12, 2), default=0)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)
    updated_at = db.Column(db.DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

class Interaction(db.Model, Mixin):
    id = db.Column(db.Integer, primary_key=True)
    customer_id = db.Column(db.Integer, db.ForeignKey("customer.id", ondelete="CASCADE"), index=True)
    type = db.Column(db.String(15)); notes = db.Column(db.Text)
    interaction_date = db.Column(db.DateTime, default=datetime.utcnow)

class Product(db.Model, Mixin):
    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(100)); category = db.Column(db.String(50)); price = db.Column(db.Numeric(10, 2))

class Sale(db.Model, Mixin):
    id = db.Column(db.Integer, primary_key=True)
    customer_id = db.Column(db.Integer, db.ForeignKey("customer.id", ondelete="CASCADE"), index=True)
    product_id = db.Column(db.Integer, db.ForeignKey("product.id")); quantity = db.Column(db.Integer, default=1)
    amount = db.Column(db.Numeric(12, 2)); sale_date = db.Column(db.Date, index=True, default=date.today)

class Payment(db.Model, Mixin):
    id = db.Column(db.Integer, primary_key=True)
    sale_id = db.Column(db.Integer, db.ForeignKey("sale.id", ondelete="CASCADE"))
    customer_id = db.Column(db.Integer, db.ForeignKey("customer.id", ondelete="CASCADE"), index=True)
    amount_paid = db.Column(db.Numeric(12, 2), default=0); due_amount = db.Column(db.Numeric(12, 2))
    payment_date = db.Column(db.Date); due_date = db.Column(db.Date)
    method = db.Column(db.String(20)); status = db.Column(db.String(10), default="pending")

class Feedback(db.Model, Mixin):
    id = db.Column(db.Integer, primary_key=True)
    customer_id = db.Column(db.Integer, db.ForeignKey("customer.id", ondelete="CASCADE"), index=True)
    message = db.Column(db.Text); rating = db.Column(db.Integer)
    sentiment = db.Column(db.String(10)); sentiment_score = db.Column(db.Float)
    is_complaint = db.Column(db.Boolean, default=False); status = db.Column(db.String(10), default="open")
    created_at = db.Column(db.DateTime, default=datetime.utcnow)

class Followup(db.Model, Mixin):
    id = db.Column(db.Integer, primary_key=True)
    customer_id = db.Column(db.Integer, db.ForeignKey("customer.id", ondelete="CASCADE"))
    reason = db.Column(db.String(255)); due_date = db.Column(db.Date); status = db.Column(db.String(10), default="pending")

class Alert(db.Model, Mixin):
    id = db.Column(db.Integer, primary_key=True)
    type = db.Column(db.String(30)); severity = db.Column(db.String(10)); message = db.Column(db.String(255))
    is_read = db.Column(db.Boolean, default=False); created_at = db.Column(db.DateTime, default=datetime.utcnow)

class AIReport(db.Model, Mixin):
    id = db.Column(db.Integer, primary_key=True)
    report_type = db.Column(db.String(30)); content = db.Column(db.Text)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)

class ChatHistory(db.Model, Mixin):
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer); question = db.Column(db.Text); answer = db.Column(db.Text)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)
