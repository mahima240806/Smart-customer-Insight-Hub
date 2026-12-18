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
    name = db.Column(db.String(100), nullable=False)
    sku = db.Column(db.String(50), unique=True, index=True)
    category = db.Column(db.String(50), default="General")
    description = db.Column(db.Text, default="")
    unit = db.Column(db.String(20), default="pcs")
    purchase_price = db.Column(db.Numeric(10, 2), default=0)
    price = db.Column(db.Numeric(10, 2), nullable=False)
    stock_qty = db.Column(db.Integer, default=0, nullable=False)
    min_stock = db.Column(db.Integer, default=10, nullable=False)
    image_url = db.Column(db.Text, default="")
    is_active = db.Column(db.Boolean, default=True, nullable=False)
    updated_at = db.Column(db.DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

class Sale(db.Model, Mixin):
    id = db.Column(db.Integer, primary_key=True)
    customer_id = db.Column(db.Integer, db.ForeignKey("customer.id", ondelete="CASCADE"), index=True)
    product_id = db.Column(db.Integer, db.ForeignKey("product.id")); quantity = db.Column(db.Integer, default=1)
    amount = db.Column(db.Numeric(12, 2)); sale_date = db.Column(db.Date, index=True, default=date.today)
    invoice_number = db.Column(db.String(40), unique=True, index=True)
    taxable_amount = db.Column(db.Numeric(12, 2), default=0)
    gst_rate = db.Column(db.Numeric(5, 2), default=18)
    supply_type = db.Column(db.String(15), default="intra")
    customer_state = db.Column(db.String(60), default="Tamil Nadu")
    tax_mode = db.Column(db.String(15), default="exclusive")
    cgst_amount = db.Column(db.Numeric(12, 2), default=0)
    sgst_amount = db.Column(db.Numeric(12, 2), default=0)
    igst_amount = db.Column(db.Numeric(12, 2), default=0)
    total_gst = db.Column(db.Numeric(12, 2), default=0)
    status = db.Column(db.String(15), default="active")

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

class GSTRate(db.Model, Mixin):
    id = db.Column(db.Integer, primary_key=True)
    rate = db.Column(db.Numeric(5, 2), unique=True, nullable=False)
    label = db.Column(db.String(40), nullable=False)
    is_default = db.Column(db.Boolean, default=False)
    is_active = db.Column(db.Boolean, default=True)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)

class PurchaseGST(db.Model, Mixin):
    id = db.Column(db.Integer, primary_key=True)
    supplier_name = db.Column(db.String(120), nullable=False)
    supplier_gstin = db.Column(db.String(15), nullable=False, index=True)
    invoice_number = db.Column(db.String(40), nullable=False, index=True)
    invoice_date = db.Column(db.Date, nullable=False, index=True, default=date.today)
    supply_type = db.Column(db.String(15), default="intra")
    supplier_state = db.Column(db.String(60), default="Tamil Nadu")
    tax_mode = db.Column(db.String(15), default="exclusive")
    taxable_amount = db.Column(db.Numeric(12, 2), nullable=False)
    gst_rate = db.Column(db.Numeric(5, 2), nullable=False)
    cgst_amount = db.Column(db.Numeric(12, 2), default=0)
    sgst_amount = db.Column(db.Numeric(12, 2), default=0)
    igst_amount = db.Column(db.Numeric(12, 2), default=0)
    total_gst = db.Column(db.Numeric(12, 2), default=0)
    total_amount = db.Column(db.Numeric(12, 2), nullable=False)
    itc_eligible = db.Column(db.Boolean, default=False, nullable=False)
    itc_verified = db.Column(db.Boolean, default=False, nullable=False)
    itc_status = db.Column(db.String(20), default="pending", nullable=False)
    itc_rule_note = db.Column(db.String(255), default="")
    eligible_itc_amount = db.Column(db.Numeric(12, 2), default=0)
    claimed_itc_amount = db.Column(db.Numeric(12, 2), default=0)
    reversed_itc_amount = db.Column(db.Numeric(12, 2), default=0)
    product_id = db.Column(db.Integer, db.ForeignKey("product.id", ondelete="SET NULL"), nullable=True, index=True)
    quantity = db.Column(db.Integer, default=0)
    receive_stock = db.Column(db.Boolean, default=False)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)
    updated_at = db.Column(db.DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

class StockMovement(db.Model, Mixin):
    id = db.Column(db.Integer, primary_key=True)
    product_id = db.Column(db.Integer, db.ForeignKey("product.id", ondelete="CASCADE"), nullable=False, index=True)
    movement_type = db.Column(db.String(25), nullable=False, index=True)
    quantity_change = db.Column(db.Integer, nullable=False)
    previous_qty = db.Column(db.Integer, nullable=False)
    new_qty = db.Column(db.Integer, nullable=False)
    unit_cost = db.Column(db.Numeric(10, 2), default=0)
    reason = db.Column(db.String(255), nullable=False, default="")
    reference_type = db.Column(db.String(30), default="manual", index=True)
    reference_id = db.Column(db.Integer, nullable=True, index=True)
    reference_key = db.Column(db.String(80), unique=True, nullable=True)
    created_by = db.Column(db.String(100), default="System")
    created_at = db.Column(db.DateTime, default=datetime.utcnow, index=True)

class IntegrationConfig(db.Model, Mixin):
    id = db.Column(db.Integer, primary_key=True)
    channel = db.Column(db.String(20), unique=True, nullable=False)  # whatsapp | email
    connected = db.Column(db.Boolean, default=False, nullable=False)
    provider_label = db.Column(db.String(80), nullable=False)
    account_identifier = db.Column(db.String(140), default="")
    credentials_json = db.Column(db.Text, default="{}")
    automation_json = db.Column(db.Text, default="{}")
    updated_at = db.Column(db.DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

class WhatsAppTemplate(db.Model, Mixin):
    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(80), unique=True, nullable=False)
    category = db.Column(db.String(30), default="UTILITY")
    language = db.Column(db.String(20), default="en")
    trigger_event = db.Column(db.String(50), default="payment_reminders")
    header_text = db.Column(db.String(120), default="")
    body_text = db.Column(db.Text, nullable=False)
    status = db.Column(db.String(20), default="Approved")
    created_at = db.Column(db.DateTime, default=datetime.utcnow)
    updated_at = db.Column(db.DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

class CommunicationLog(db.Model, Mixin):
    id = db.Column(db.Integer, primary_key=True)
    channel = db.Column(db.String(20), nullable=False, index=True)  # whatsapp | email
    customer_id = db.Column(db.Integer, db.ForeignKey("customer.id", ondelete="SET NULL"), nullable=True, index=True)
    recipient_name = db.Column(db.String(120), nullable=False)
    recipient_contact = db.Column(db.String(140), nullable=False)
    event_type = db.Column(db.String(60), nullable=False)
    subject_or_template = db.Column(db.String(160), nullable=False)
    message_preview = db.Column(db.Text, default="")
    status = db.Column(db.String(20), default="delivered", nullable=False, index=True)  # sent | delivered | failed
    error_message = db.Column(db.String(255), default="")
    created_at = db.Column(db.DateTime, default=datetime.utcnow, index=True)
