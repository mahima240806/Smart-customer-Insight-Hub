import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Row, Col, Form, Button, Table, Modal } from "react-bootstrap";
import { FiArrowLeft, FiPower, FiLink2, FiSave, FiSend, FiMail, FiAlertCircle, FiTrendingUp, FiSliders } from "react-icons/fi";
import { toast } from "react-toastify";
import api from "../api";
import { PageHead, Kpi, Loader, Empty } from "../components/ui";
import { GmailLogo, StatusPill, activityBadgeClass, formatEventName } from "../components/IntegrationBrand";

const EMAIL_TRIGGERS = [
  { key: "invoice_emails", label: "Invoice Emails", desc: "Automatically attach & email GST tax invoices when sales are recorded" },
  { key: "quotation_emails", label: "Quotation Emails", desc: "Send itemized product & GST quotes directly from customer profiles" },
  { key: "welcome_emails", label: "Welcome Emails", desc: "Send onboarding welcome email when a new customer account is added" },
  { key: "payment_reminders", label: "Payment Reminders", desc: "Email due balance reminders for pending and overdue receivables" },
  { key: "monthly_reports", label: "Monthly Reports", desc: "Send monthly revenue & GST summary digest to finance admins" },
];

export default function EmailSettings() {
  const nav = useNavigate();
  const [loading, setLoading] = useState(true);
  const [cfg, setCfg] = useState(null);

  const [emailAddr, setEmailAddr] = useState("");
  const [authMode, setAuthMode] = useState("gmail_api");
  const [senderName, setSenderName] = useState("");
  const [smtpHost, setSmtpHost] = useState("smtp.gmail.com");
  const [smtpPort, setSmtpPort] = useState("587");
  const [oauthClientId, setOauthClientId] = useState("");
  const [appPassword, setAppPassword] = useState("");
  const [automations, setAutomations] = useState({});
  const [saving, setSaving] = useState(false);

  const [testModal, setTestModal] = useState(false);
  const [testForm, setTestForm] = useState({
    recipient_name: "Kovai Hydraulics & Valves",
    recipient_contact: "accounts@kovaihydraulics.in",
    subject_or_template: "GST Tax Invoice INV-2026-1055",
    message_preview: "Please find enclosed your GST tax invoice with CGST/SGST details from Customer Insight Hub.",
  });

  const load = async () => {
    setLoading(true);
    try {
      const res = await api.get("/integrations/email");
      const d = res.data;
      setCfg(d);
      setEmailAddr(d.account_identifier || "");
      setAuthMode(d.credentials?.auth_mode || "gmail_api");
      setSenderName(d.credentials?.sender_name || "Customer Insight Hub Accounts");
      setSmtpHost(d.credentials?.smtp_host || "smtp.gmail.com");
      setSmtpPort(d.credentials?.smtp_port || "587");
      setOauthClientId(d.credentials?.oauth_client_id || "");
      setAutomations(d.automations || {});
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const toggleConnection = async () => {
    setSaving(true);
    try {
      if (cfg.connected) {
        await api.post("/integrations/email/disconnect");
        toast.info("Gmail / Email integration disconnected");
      } else {
        await api.post("/integrations/email/connect", {
          account_identifier: emailAddr,
          credentials: {
            auth_mode: authMode,
            sender_name: senderName,
            smtp_host: smtpHost,
            smtp_port: smtpPort,
            oauth_client_id: oauthClientId,
            ...(appPassword ? { app_password: appPassword } : {}),
          },
        });
        toast.success("Gmail / Email integration connected");
        setAppPassword("");
      }
      await load();
    } finally {
      setSaving(false);
    }
  };

  const saveSettings = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api.put("/integrations/email/config", {
        account_identifier: emailAddr,
        credentials: {
          auth_mode: authMode,
          sender_name: senderName,
          smtp_host: smtpHost,
          smtp_port: smtpPort,
          oauth_client_id: oauthClientId,
          ...(appPassword ? { app_password: appPassword } : {}),
        },
        automations,
      });
      toast.success("Email configuration and triggers saved");
      setAppPassword("");
      await load();
    } finally {
      setSaving(false);
    }
  };

  const sendTest = async (e) => {
    e.preventDefault();
    try {
      await api.post("/integrations/email/send-test", {
        ...testForm,
        event_type: "invoice_emails",
      });
      toast.success("Test email sent");
      setTestModal(false);
      load();
    } catch {
      load();
    }
  };

  if (loading && !cfg) return <Loader />;

  const stats = cfg?.stats || {};
  const activity = cfg?.activity || [];
  const totalEmails = (stats.emails_sent || 0) + (stats.failed_emails || 0);
  const deliveryRate = totalEmails > 0 ? `${Math.round(((stats.emails_sent || 0) / totalEmails) * 100)}%` : "100%";
  const enabledCount = Object.values(automations).filter(Boolean).length;

  return (
    <>
      <div className="mb-3">
        <Button size="sm" variant="light" onClick={() => nav("/integrations")} className="d-inline-flex align-items-center gap-1">
          <FiArrowLeft size={14} /> Back to Integrations
        </Button>
      </div>

      <PageHead
        title={
          <span className="d-inline-flex align-items-center gap-2">
            <GmailLogo size={34} />
            <span>Gmail / Email Integration</span>
            <StatusPill connected={cfg?.connected} />
          </span>
        }
        sub="Gmail API / SMTP · Configure sender mailbox, credentials, and automated customer emails"
      >
        <Button size="sm" variant="light" onClick={() => setTestModal(true)}>
          <FiSend size={14} className="me-1" /> Send Test Email
        </Button>
        <Button
          size="sm"
          variant={cfg?.connected ? "outline-danger" : "primary"}
          disabled={saving}
          onClick={toggleConnection}
        >
          {cfg?.connected ? <><FiPower size={14} className="me-1" /> Disconnect</> : <><FiLink2 size={14} className="me-1" /> Connect</>}
        </Button>
      </PageHead>

      <Row className="g-3 mb-3">
        <Col sm={6} lg={3}>
          <Kpi icon={<FiMail size={18} />} label="Emails Sent" value={stats.emails_sent ?? 0} color="#1C1C21" />
        </Col>
        <Col sm={6} lg={3}>
          <Kpi icon={<FiAlertCircle size={18} />} label="Failed Emails" value={stats.failed_emails ?? 0} color="#FB7185" />
        </Col>
        <Col sm={6} lg={3}>
          <Kpi icon={<FiTrendingUp size={18} />} label="Delivery Rate" value={deliveryRate} color="#10B981" />
        </Col>
        <Col sm={6} lg={3}>
          <Kpi icon={<FiSliders size={18} />} label="Active Automations" value={`${enabledCount} / ${EMAIL_TRIGGERS.length}`} color="#FF6B2B" />
        </Col>
      </Row>

      <Form onSubmit={saveSettings}>
        <Row className="g-3 mb-3">
          <Col lg={6}>
            <div className="panel h-100">
              <h6 className="mb-3 fw-bold">Gmail API / SMTP Configuration</h6>
              <Row className="g-3">
                <Col md={12}>
                  <Form.Label className="fw-semibold">Connection Provider Mode</Form.Label>
                  <Form.Select value={authMode} onChange={(e) => setAuthMode(e.target.value)}>
                    <option value="gmail_api">Gmail API (Google Workspace OAuth 2.0)</option>
                    <option value="smtp">Gmail SMTP Relay (App Password)</option>
                  </Form.Select>
                </Col>
                <Col md={12}>
                  <Form.Label className="fw-semibold">Connected Email Address *</Form.Label>
                  <Form.Control
                    type="email"
                    value={emailAddr}
                    onChange={(e) => setEmailAddr(e.target.value)}
                    placeholder="accounts@customerinsighthub.in"
                    required
                  />
                </Col>
                <Col md={12}>
                  <Form.Label className="fw-semibold">Sender Display Name</Form.Label>
                  <Form.Control value={senderName} onChange={(e) => setSenderName(e.target.value)} placeholder="Customer Insight Hub Accounts" />
                </Col>
                {authMode === "gmail_api" ? (
                  <Col md={12}>
                    <Form.Label className="fw-semibold">Google OAuth Client ID</Form.Label>
                    <Form.Control value={oauthClientId} onChange={(e) => setOauthClientId(e.target.value)} placeholder="xxxx.apps.googleusercontent.com" />
                  </Col>
                ) : (
                  <>
                    <Col md={8}>
                      <Form.Label className="fw-semibold">SMTP Host</Form.Label>
                      <Form.Control value={smtpHost} onChange={(e) => setSmtpHost(e.target.value)} placeholder="smtp.gmail.com" />
                    </Col>
                    <Col md={4}>
                      <Form.Label className="fw-semibold">SMTP Port</Form.Label>
                      <Form.Control value={smtpPort} onChange={(e) => setSmtpPort(e.target.value)} placeholder="587" />
                    </Col>
                    <Col md={12}>
                      <Form.Label className="fw-semibold">
                        Gmail App Password {cfg?.credentials?.has_secret && <small className="text-success">(Configured)</small>}
                      </Form.Label>
                      <Form.Control
                        type="password"
                        value={appPassword}
                        onChange={(e) => setAppPassword(e.target.value)}
                        placeholder={cfg?.credentials?.app_password_masked || "16-character Google App Password"}
                      />
                    </Col>
                  </>
                )}
              </Row>
            </div>
          </Col>

          <Col lg={6}>
            <div className="panel h-100 d-flex flex-column justify-content-between">
              <div>
                <h6 className="mb-3 fw-bold">Email Automation Rules</h6>
                <div className="d-flex flex-column gap-3">
                  {EMAIL_TRIGGERS.map((item) => (
                    <div key={item.key} className="d-flex justify-content-between align-items-start gap-3 pb-2 border-bottom">
                      <div>
                        <div className="fw-semibold">{item.label}</div>
                        <div className="small text-muted">{item.desc}</div>
                      </div>
                      <Form.Check
                        type="switch"
                        id={`email-auto-${item.key}`}
                        checked={Boolean(automations[item.key])}
                        onChange={(e) => setAutomations({ ...automations, [item.key]: e.target.checked })}
                      />
                    </div>
                  ))}
                </div>
              </div>
              <div className="mt-3 text-end">
                <Button type="submit" variant="primary" disabled={saving}>
                  <FiSave size={14} className="me-1" /> {saving ? "Saving..." : "Save Configuration"}
                </Button>
              </div>
            </div>
          </Col>
        </Row>
      </Form>

      {/* Email Activity Log */}
      <div className="panel">
        <h6 className="mb-3 fw-bold">Recent Email Delivery Log</h6>
        {!activity.length ? (
          <Empty text="No email logs recorded yet." />
        ) : (
          <div className="table-responsive">
            <Table hover size="sm" className="align-middle">
              <thead>
                <tr>
                  <th>Recipient</th>
                  <th>Trigger</th>
                  <th>Subject & Summary</th>
                  <th>Time</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {activity.map((row) => (
                  <tr key={row.id}>
                    <td>
                      <div className="fw-semibold">{row.recipient_name}</div>
                      <small className="text-muted">{row.recipient_contact}</small>
                    </td>
                    <td>{formatEventName(row.event_type)}</td>
                    <td>
                      <div className="fw-medium">{row.subject_or_template}</div>
                      <small className="text-muted">{row.error_message || row.message_preview}</small>
                    </td>
                    <td className="small text-muted text-nowrap">
                      {row.created_at ? new Date(row.created_at).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "-"}
                    </td>
                    <td>
                      <span className={`badge-soft ${activityBadgeClass(row.status)}`}>{row.status}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </div>
        )}
      </div>

      {/* Send Test Email Modal */}
      <Modal show={testModal} onHide={() => setTestModal(false)} centered>
        <Form onSubmit={sendTest}>
          <Modal.Header closeButton><Modal.Title>Send Test Email</Modal.Title></Modal.Header>
          <Modal.Body>
            <Form.Group className="mb-2">
              <Form.Label className="small fw-semibold">Recipient Name</Form.Label>
              <Form.Control value={testForm.recipient_name} onChange={(e) => setTestForm({ ...testForm, recipient_name: e.target.value })} />
            </Form.Group>
            <Form.Group className="mb-2">
              <Form.Label className="small fw-semibold">Recipient Email *</Form.Label>
              <Form.Control type="email" value={testForm.recipient_contact} onChange={(e) => setTestForm({ ...testForm, recipient_contact: e.target.value })} required />
            </Form.Group>
            <Form.Group className="mb-2">
              <Form.Label className="small fw-semibold">Subject *</Form.Label>
              <Form.Control value={testForm.subject_or_template} onChange={(e) => setTestForm({ ...testForm, subject_or_template: e.target.value })} required />
            </Form.Group>
            <Form.Group>
              <Form.Label className="small fw-semibold">Email Body Preview</Form.Label>
              <Form.Control as="textarea" rows={2} value={testForm.message_preview} onChange={(e) => setTestForm({ ...testForm, message_preview: e.target.value })} />
            </Form.Group>
          </Modal.Body>
          <Modal.Footer>
            <Button variant="light" onClick={() => setTestModal(false)}>Cancel</Button>
            <Button variant="primary" type="submit">Send Test Email</Button>
          </Modal.Footer>
        </Form>
      </Modal>
    </>
  );
}
