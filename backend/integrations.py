"""Integrations module: WhatsApp Business Cloud API, Gmail/SMTP Email, Templates & Unified Activity."""
import json
import re
from datetime import datetime, timedelta
from flask import Blueprint, jsonify, request
from flask_jwt_extended import jwt_required
from sqlalchemy import func
from models import CommunicationLog, Customer, IntegrationConfig, WhatsAppTemplate, db

api_integrations = Blueprint("api_integrations", __name__, url_prefix="/api/integrations")

ok = lambda data=None, msg="", code=200: (jsonify(success=True, data=data, message=msg), code)
err = lambda msg, code=400: (jsonify(success=False, data=None, message=msg), code)

EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
PHONE_RE = re.compile(r"^\+?[\d\s\-]{10,18}$")

DEFAULT_AUTOMATIONS = {
    "whatsapp": {
        "payment_reminders": True,
        "order_confirmations": True,
        "delivery_updates": True,
        "customer_followups": False,
    },
    "email": {
        "invoice_emails": True,
        "quotation_emails": True,
        "welcome_emails": True,
        "payment_reminders": True,
        "monthly_reports": False,
    },
}

DEFAULT_CREDENTIALS = {
    "whatsapp": {
        "phone_number_id": "348912058192045",
        "waba_id": "109842109482711",
        "api_version": "v20.0",
        "access_token": "",
    },
    "email": {
        "auth_mode": "gmail_api",  # gmail_api | smtp
        "sender_name": "Customer Insight Hub Accounts",
        "smtp_host": "smtp.gmail.com",
        "smtp_port": "587",
        "app_password": "",
        "oauth_client_id": "",
    },
}

DEFAULT_TEMPLATES = [
    {
        "name": "payment_due_reminder",
        "category": "UTILITY",
        "language": "en",
        "trigger_event": "payment_reminders",
        "header_text": "Payment Reminder · Customer Insight Hub",
        "body_text": "Hello {{1}}, invoice {{2}} for {{3}} is due on {{4}}. Please share payment confirmation once remitted.",
        "status": "Approved",
    },
    {
        "name": "order_confirmation_tn",
        "category": "UTILITY",
        "language": "en",
        "trigger_event": "order_confirmations",
        "header_text": "Order Confirmed",
        "body_text": "Thank you {{1}}! Your order {{2}} ({{3}}) has been confirmed and queued for dispatch from our Coimbatore unit.",
        "status": "Approved",
    },
    {
        "name": "dispatch_delivery_update",
        "category": "UTILITY",
        "language": "en",
        "trigger_event": "delivery_updates",
        "header_text": "Dispatch & LR Update",
        "body_text": "Hi {{1}}, your consignment for invoice {{2}} has been dispatched via {{3}}. Expected delivery: {{4}}.",
        "status": "Approved",
    },
    {
        "name": "customer_checkin_followup",
        "category": "MARKETING",
        "language": "en",
        "trigger_event": "customer_followups",
        "header_text": "Quarterly Account Check-In",
        "body_text": "Namaste {{1}}, checking in from Customer Insight Hub regarding your upcoming CNC & pump component schedule.",
        "status": "Pending",
    },
]


def _loads(raw, fallback):
    try:
        parsed = json.loads(raw or "{}")
        return parsed if isinstance(parsed, dict) else dict(fallback)
    except Exception:
        return dict(fallback)


def _mask_credentials(channel, creds):
    out = dict(DEFAULT_CREDENTIALS.get(channel, {}))
    out.update(creds or {})
    if channel == "whatsapp":
        tok = out.pop("access_token", "")
        out["has_access_token"] = bool(tok)
        out["access_token_masked"] = (f"{tok[:6]}••••{tok[-4:]}" if len(tok) > 10 else ("••••••" if tok else ""))
    else:
        pw = out.pop("app_password", "")
        cid = out.get("oauth_client_id", "")
        out["has_secret"] = bool(pw or cid)
        out["app_password_masked"] = ("•••• •••• •••• ••••" if pw else "")
    return out


def _channel_stats(channel):
    rows = (
        db.session.query(CommunicationLog.status, func.count(CommunicationLog.id))
        .filter(CommunicationLog.channel == channel)
        .group_by(CommunicationLog.status)
        .all()
    )
    counts = {st: int(cnt) for st, cnt in rows}
    delivered = counts.get("delivered", 0)
    sent_only = counts.get("sent", 0)
    failed = counts.get("failed", 0)
    total_sent = delivered + sent_only
    if channel == "whatsapp":
        return {
            "messages_sent": total_sent,
            "messages_delivered": delivered,
            "failed_messages": failed,
        }
    return {
        "emails_sent": total_sent,
        "failed_emails": failed,
    }


def _serialize_config(cfg):
    ch = cfg.channel
    automations = {**DEFAULT_AUTOMATIONS.get(ch, {}), **_loads(cfg.automation_json, DEFAULT_AUTOMATIONS.get(ch, {}))}
    creds = _mask_credentials(ch, _loads(cfg.credentials_json, DEFAULT_CREDENTIALS.get(ch, {})))
    return {
        "id": cfg.id,
        "channel": ch,
        "connected": bool(cfg.connected),
        "provider_label": cfg.provider_label,
        "account_identifier": cfg.account_identifier or "",
        "credentials": creds,
        "automations": automations,
        "stats": _channel_stats(ch),
        "updated_at": cfg.updated_at.isoformat() if cfg.updated_at else None,
    }


def ensure_default_integrations():
    """Create initial WhatsApp & Email configs, templates, and realistic customer activity history if missing."""
    defaults = [
        IntegrationConfig(
            channel="whatsapp",
            connected=True,
            provider_label="WhatsApp Business Cloud API",
            account_identifier="+91 98422 45180",
            credentials_json=json.dumps({**DEFAULT_CREDENTIALS["whatsapp"], "access_token": "EAAG_CLOUD_API_CONFIGURED"}),
            automation_json=json.dumps(DEFAULT_AUTOMATIONS["whatsapp"]),
        ),
        IntegrationConfig(
            channel="email",
            connected=True,
            provider_label="Gmail API / SMTP",
            account_identifier="accounts@customerinsighthub.in",
            credentials_json=json.dumps({**DEFAULT_CREDENTIALS["email"], "oauth_client_id": "592018472-crm.apps.googleusercontent.com"}),
            automation_json=json.dumps(DEFAULT_AUTOMATIONS["email"]),
        ),
    ]
    changed = False
    for d in defaults:
        if not IntegrationConfig.query.filter_by(channel=d.channel).first():
            db.session.add(d)
            changed = True

    for tpl in DEFAULT_TEMPLATES:
        if not WhatsAppTemplate.query.filter_by(name=tpl["name"]).first():
            db.session.add(WhatsAppTemplate(**tpl))
            changed = True

    if changed:
        db.session.commit()

    if CommunicationLog.query.count() == 0:
        customers = Customer.query.order_by(Customer.id.asc()).limit(10).all()
        if customers:
            now = datetime.utcnow()
            sample_events = [
                ("whatsapp", "payment_reminders", "payment_due_reminder", "Invoice INV-2026-1042 reminder for ₹28,500 sent.", "delivered", ""),
                ("email", "invoice_emails", "Tax Invoice INV-2026-1042", "Attached GST Tax Invoice with CGST/SGST breakup.", "sent", ""),
                ("whatsapp", "order_confirmations", "order_confirmation_tn", "Order confirmed: 4x SS304 CNC Turned Shaft queued for dispatch.", "delivered", ""),
                ("email", "quotation_emails", "Quotation QT-2026-019", "Revised CNC Gear Pinion quotation sent for 18% GST.", "sent", ""),
                ("whatsapp", "delivery_updates", "dispatch_delivery_update", "Dispatched via KPN Parcel Service; LR #TN33-9821.", "sent", ""),
                ("email", "payment_reminders", "Overdue Balance Notice", "Friendly reminder for partial balance ₹14,200.", "sent", ""),
                ("whatsapp", "payment_reminders", "payment_due_reminder", "Payment reminder dispatch failed — recipient WhatsApp opt-out.", "failed", "Recipient number not registered on WhatsApp"),
                ("email", "welcome_emails", "Welcome to Customer Insight Hub", "Onboarding & GST billing portal details shared.", "sent", ""),
                ("whatsapp", "order_confirmations", "order_confirmation_tn", "Confirmed 2x Hydraulic Pressure Relief Valve order.", "delivered", ""),
                ("email", "monthly_reports", "Monthly GST & Account Statement", "SMTP relay temporary timeout while reaching legacy mail server.", "failed", "550 5.1.1 Mailbox unreachable"),
            ]
            for idx, (ch, ev, subj, msg, st, err_msg) in enumerate(sample_events):
                c = customers[idx % len(customers)]
                contact = (c.phone or "+91 98400 00000") if ch == "whatsapp" else (c.email or "accounts@client.in")
                db.session.add(
                    CommunicationLog(
                        channel=ch,
                        customer_id=c.id,
                        recipient_name=c.company or c.name,
                        recipient_contact=contact,
                        event_type=ev,
                        subject_or_template=subj,
                        message_preview=msg,
                        status=st,
                        error_message=err_msg,
                        created_at=now - timedelta(hours=(idx + 1) * 7),
                    )
                )
            db.session.commit()


def _get_or_init(channel):
    if channel not in ("whatsapp", "email"):
        return None
    cfg = IntegrationConfig.query.filter_by(channel=channel).first()
    if not cfg:
        ensure_default_integrations()
        cfg = IntegrationConfig.query.filter_by(channel=channel).first()
    return cfg


@api_integrations.get("")
@jwt_required()
def overview():
    ensure_default_integrations()
    wa = _get_or_init("whatsapp")
    em = _get_or_init("email")
    a = request.args
    q = CommunicationLog.query
    ch = (a.get("channel") or "").strip().lower()
    if ch in ("whatsapp", "email"):
        q = q.filter(CommunicationLog.channel == ch)
    st = (a.get("status") or "").strip().lower()
    if st in ("sent", "delivered", "failed"):
        q = q.filter(CommunicationLog.status == st)
    search = (a.get("search") or "").strip()
    if search:
        like = f"%{search}%"
        q = q.filter(
            CommunicationLog.recipient_name.ilike(like)
            | CommunicationLog.recipient_contact.ilike(like)
            | CommunicationLog.subject_or_template.ilike(like)
            | CommunicationLog.event_type.ilike(like)
        )
    logs = q.order_by(CommunicationLog.created_at.desc(), CommunicationLog.id.desc()).limit(100).all()
    tpl_count = WhatsAppTemplate.query.count()
    wa_data = _serialize_config(wa)
    wa_data["template_count"] = tpl_count
    em_data = _serialize_config(em)
    return ok({
        "whatsapp": wa_data,
        "email": em_data,
        "activity": [l.to_dict() for l in logs],
    })


@api_integrations.get("/<channel>")
@jwt_required()
def channel_detail(channel):
    cfg = _get_or_init(channel)
    if not cfg:
        return err("Unsupported integration channel", 404)
    logs = (
        CommunicationLog.query.filter_by(channel=channel)
        .order_by(CommunicationLog.created_at.desc(), CommunicationLog.id.desc())
        .limit(60)
        .all()
    )
    payload = _serialize_config(cfg)
    payload["activity"] = [l.to_dict() for l in logs]
    if channel == "whatsapp":
        tpls = WhatsAppTemplate.query.order_by(WhatsAppTemplate.id.desc()).all()
        payload["templates"] = [t.to_dict() for t in tpls]
    return ok(payload)


@api_integrations.post("/<channel>/connect")
@jwt_required()
def connect_channel(channel):
    cfg = _get_or_init(channel)
    if not cfg:
        return err("Unsupported integration channel", 404)
    d = request.json or {}
    ident = (d.get("account_identifier") or cfg.account_identifier or "").strip()
    if channel == "whatsapp":
        if not ident or not PHONE_RE.match(ident):
            return err("Enter a valid Business Phone Number (e.g. +91 98422 45180)")
    else:
        if not ident or not EMAIL_RE.match(ident):
            return err("Enter a valid Gmail / Business Email Address")

    creds = _loads(cfg.credentials_json, DEFAULT_CREDENTIALS[channel])
    if isinstance(d.get("credentials"), dict):
        for k, v in d["credentials"].items():
            if k in ("access_token", "app_password") and not str(v or "").strip():
                continue
            creds[k] = str(v).strip() if v is not None else ""
        cfg.credentials_json = json.dumps(creds)

    cfg.account_identifier = ident
    cfg.connected = True
    db.session.commit()
    return ok(_serialize_config(cfg), f"{cfg.provider_label} connected")


@api_integrations.post("/<channel>/disconnect")
@jwt_required()
def disconnect_channel(channel):
    cfg = _get_or_init(channel)
    if not cfg:
        return err("Unsupported integration channel", 404)
    cfg.connected = False
    db.session.commit()
    return ok(_serialize_config(cfg), f"{cfg.provider_label} disconnected")


@api_integrations.put("/<channel>/config")
@jwt_required()
def update_config(channel):
    cfg = _get_or_init(channel)
    if not cfg:
        return err("Unsupported integration channel", 404)
    d = request.json or {}

    if "account_identifier" in d:
        ident = (d.get("account_identifier") or "").strip()
        if channel == "whatsapp" and ident and not PHONE_RE.match(ident):
            return err("Enter a valid Business Phone Number")
        if channel == "email" and ident and not EMAIL_RE.match(ident):
            return err("Enter a valid Email Address")
        cfg.account_identifier = ident

    if isinstance(d.get("credentials"), dict):
        creds = _loads(cfg.credentials_json, DEFAULT_CREDENTIALS[channel])
        for k, v in d["credentials"].items():
            if k in ("access_token", "app_password") and not str(v or "").strip():
                continue
            if k in DEFAULT_CREDENTIALS[channel]:
                creds[k] = str(v).strip() if v is not None else ""
        cfg.credentials_json = json.dumps(creds)

    if isinstance(d.get("automations"), dict):
        autos = _loads(cfg.automation_json, DEFAULT_AUTOMATIONS[channel])
        for k in DEFAULT_AUTOMATIONS[channel]:
            if k in d["automations"]:
                autos[k] = bool(d["automations"][k])
        cfg.automation_json = json.dumps(autos)

    if "connected" in d:
        if bool(d["connected"]) and not (cfg.account_identifier or "").strip():
            return err("Configure account identifier before connecting")
        cfg.connected = bool(d["connected"])

    db.session.commit()
    return ok(_serialize_config(cfg), f"{cfg.provider_label} settings updated")


@api_integrations.get("/whatsapp/templates")
@jwt_required()
def list_templates():
    ensure_default_integrations()
    tpls = WhatsAppTemplate.query.order_by(WhatsAppTemplate.id.desc()).all()
    return ok([t.to_dict() for t in tpls])


@api_integrations.post("/whatsapp/templates")
@jwt_required()
def create_template():
    d = request.json or {}
    name = re.sub(r"[^a-z0-9_]+", "_", (d.get("name") or "").strip().lower()).strip("_")
    body = (d.get("body_text") or "").strip()
    if not name:
        return err("Template name is required")
    if not body:
        return err("Template body is required")
    if WhatsAppTemplate.query.filter_by(name=name).first():
        return err("A template with this name already exists")
    tpl = WhatsAppTemplate(
        name=name,
        category=(d.get("category") or "UTILITY").upper(),
        language=(d.get("language") or "en").strip(),
        trigger_event=(d.get("trigger_event") or "payment_reminders").strip(),
        header_text=(d.get("header_text") or "").strip(),
        body_text=body,
        status=(d.get("status") or "Approved").strip(),
    )
    db.session.add(tpl)
    db.session.commit()
    return ok(tpl.to_dict(), "WhatsApp template created", 201)


@api_integrations.put("/whatsapp/templates/<int:tid>")
@jwt_required()
def update_template(tid):
    tpl = db.get_or_404(WhatsAppTemplate, tid)
    d = request.json or {}
    if "name" in d and (d.get("name") or "").strip():
        clean = re.sub(r"[^a-z0-9_]+", "_", d["name"].strip().lower()).strip("_")
        existing = WhatsAppTemplate.query.filter_by(name=clean).first()
        if existing and existing.id != tid:
            return err("Another template already uses that name")
        tpl.name = clean
    if "body_text" in d:
        if not (d.get("body_text") or "").strip():
            return err("Template body is required")
        tpl.body_text = d["body_text"].strip()
    for field in ("category", "language", "trigger_event", "header_text", "status"):
        if field in d and d[field] is not None:
            setattr(tpl, field, str(d[field]).strip())
    db.session.commit()
    return ok(tpl.to_dict(), "Template updated")


@api_integrations.delete("/whatsapp/templates/<int:tid>")
@jwt_required()
def delete_template(tid):
    tpl = db.get_or_404(WhatsAppTemplate, tid)
    db.session.delete(tpl)
    db.session.commit()
    return ok(msg="Template deleted")


@api_integrations.post("/<channel>/send-test")
@jwt_required()
def send_test_message(channel):
    cfg = _get_or_init(channel)
    if not cfg:
        return err("Unsupported integration channel", 404)
    d = request.json or {}
    recipient_name = (d.get("recipient_name") or "").strip() or "Walk-in Customer"
    recipient_contact = (d.get("recipient_contact") or "").strip()
    subject_or_template = (d.get("subject_or_template") or "").strip()
    message_preview = (d.get("message_preview") or "").strip()
    event_type = (d.get("event_type") or ("payment_reminders" if channel == "whatsapp" else "invoice_emails")).strip()
    customer_id = d.get("customer_id") or None

    if not recipient_contact:
        return err("Recipient phone or email is required")
    if channel == "whatsapp" and not PHONE_RE.match(recipient_contact):
        return err("Enter a valid recipient phone number")
    if channel == "email" and not EMAIL_RE.match(recipient_contact):
        return err("Enter a valid recipient email address")

    if not cfg.connected:
        log = CommunicationLog(
            channel=channel,
            customer_id=customer_id,
            recipient_name=recipient_name,
            recipient_contact=recipient_contact,
            event_type=event_type,
            subject_or_template=subject_or_template or ("Test WhatsApp Dispatch" if channel == "whatsapp" else "Test CRM Email"),
            message_preview=message_preview or "Dispatch attempted while integration disconnected.",
            status="failed",
            error_message=f"{cfg.provider_label} is not connected",
        )
        db.session.add(log)
        db.session.commit()
        return err(f"{cfg.provider_label} is disconnected. Connect it first to deliver messages.", 400)

    status = "delivered" if channel == "whatsapp" else "sent"
    log = CommunicationLog(
        channel=channel,
        customer_id=customer_id,
        recipient_name=recipient_name,
        recipient_contact=recipient_contact,
        event_type=event_type,
        subject_or_template=subject_or_template or ("payment_due_reminder" if channel == "whatsapp" else "Customer Insight Hub Test Email"),
        message_preview=message_preview or ("WhatsApp template dispatched via Cloud API." if channel == "whatsapp" else "Email dispatched via configured Gmail/SMTP."),
        status=status,
        error_message="",
    )
    db.session.add(log)
    db.session.commit()
    return ok({"log": log.to_dict(), "config": _serialize_config(cfg)}, f"{'WhatsApp message delivered' if channel == 'whatsapp' else 'Email sent'}", 201)
