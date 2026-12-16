import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Row, Col, Form, Button, Table, Modal } from "react-bootstrap";
import { FiArrowLeft, FiPower, FiLink2, FiSave, FiPlus, FiEdit2, FiTrash2, FiSend, FiCheckCircle, FiAlertCircle, FiMessageSquare, FiFileText } from "react-icons/fi";
import { toast } from "react-toastify";
import api from "../api";
import { PageHead, Kpi, Loader, Empty, Confirm } from "../components/ui";
import { WhatsAppLogo, StatusPill, activityBadgeClass, formatEventName } from "../components/IntegrationBrand";

const AUTOMATION_ITEMS = [
  { key: "payment_reminders", label: "Payment Reminders", desc: "Send automated WhatsApp reminders before and after invoice due dates" },
  { key: "order_confirmations", label: "Order Confirmations", desc: "Send instant order confirmation with invoice summary after sale creation" },
  { key: "delivery_updates", label: "Delivery Updates", desc: "Notify customers with LR number & courier dispatch milestones" },
  { key: "customer_followups", label: "Customer Follow-ups", desc: "Trigger scheduled check-ins for quotes and dormant accounts" },
];

const emptyTpl = () => ({
  name: "",
  category: "UTILITY",
  language: "en",
  trigger_event: "payment_reminders",
  header_text: "",
  body_text: "",
  status: "Approved",
});

export default function WhatsAppSettings() {
  const nav = useNavigate();
  const [loading, setLoading] = useState(true);
  const [cfg, setCfg] = useState(null);

  const [phone, setPhone] = useState("");
  const [phoneId, setPhoneId] = useState("");
  const [wabaId, setWabaId] = useState("");
  const [apiVersion, setApiVersion] = useState("v20.0");
  const [accessToken, setAccessToken] = useState("");
  const [automations, setAutomations] = useState({});
  const [saving, setSaving] = useState(false);

  const [tplModal, setTplModal] = useState(false);
  const [editTplId, setEditTplId] = useState(null);
  const [tplForm, setTplForm] = useState(emptyTpl());
  const [delTpl, setDelTpl] = useState(null);

  const [testModal, setTestModal] = useState(false);
  const [testForm, setTestForm] = useState({ recipient_name: "Sri Murugan Precision Works", recipient_contact: "+91 98422 11220", subject_or_template: "payment_due_reminder", message_preview: "Hello Sri Murugan Precision Works, invoice INV-2026-1042 for ₹28,500 is due soon." });

  const load = async () => {
    setLoading(true);
    try {
      const res = await api.get("/integrations/whatsapp");
      const d = res.data;
      setCfg(d);
      setPhone(d.account_identifier || "");
      setPhoneId(d.credentials?.phone_number_id || "");
      setWabaId(d.credentials?.waba_id || "");
      setApiVersion(d.credentials?.api_version || "v20.0");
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
        await api.post("/integrations/whatsapp/disconnect");
        toast.info("WhatsApp Business Cloud API disconnected");
      } else {
        await api.post("/integrations/whatsapp/connect", {
          account_identifier: phone,
          credentials: { phone_number_id: phoneId, waba_id: wabaId, api_version: apiVersion, access_token: accessToken },
        });
        toast.success("WhatsApp Business Cloud API connected");
        setAccessToken("");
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
      await api.put("/integrations/whatsapp/config", {
        account_identifier: phone,
        credentials: {
          phone_number_id: phoneId,
          waba_id: wabaId,
          api_version: apiVersion,
          ...(accessToken ? { access_token: accessToken } : {}),
        },
        automations,
      });
      toast.success("WhatsApp configuration and triggers saved");
      setAccessToken("");
      await load();
    } finally {
      setSaving(false);
    }
  };

  const openAddTpl = () => {
    setEditTplId(null);
    setTplForm(emptyTpl());
    setTplModal(true);
  };

  const openEditTpl = (t) => {
    setEditTplId(t.id);
    setTplForm({
      name: t.name,
      category: t.category,
      language: t.language,
      trigger_event: t.trigger_event,
      header_text: t.header_text || "",
      body_text: t.body_text,
      status: t.status,
    });
    setTplModal(true);
  };

  const saveTemplate = async (e) => {
    e.preventDefault();
    if (editTplId) {
      await api.put(`/integrations/whatsapp/templates/${editTplId}`, tplForm);
      toast.success("WhatsApp template updated");
    } else {
      await api.post("/integrations/whatsapp/templates", tplForm);
      toast.success("WhatsApp template created");
    }
    setTplModal(false);
    load();
  };

  const confirmDeleteTemplate = async () => {
    if (!delTpl) return;
    await api.delete(`/integrations/whatsapp/templates/${delTpl.id}`);
    toast.success(`Deleted template ${delTpl.name}`);
    setDelTpl(null);
    load();
  };

  const sendTest = async (e) => {
    e.preventDefault();
    try {
      await api.post("/integrations/whatsapp/send-test", {
        ...testForm,
        event_type: "payment_reminders",
      });
      toast.success("Test WhatsApp message delivered");
      setTestModal(false);
      load();
    } catch {
      load();
    }
  };

  if (loading && !cfg) return <Loader />;

  const stats = cfg?.stats || {};
  const templates = cfg?.templates || [];
  const activity = cfg?.activity || [];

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
            <WhatsAppLogo size={34} />
            <span>WhatsApp Business Integration</span>
            <StatusPill connected={cfg?.connected} />
          </span>
        }
        sub="WhatsApp Business Cloud API · Configure phone number, triggers, and approved templates"
      >
        <Button size="sm" variant="light" onClick={() => setTestModal(true)}>
          <FiSend size={14} className="me-1" /> Send Test Message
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
          <Kpi icon={<FiMessageSquare size={18} />} label="Messages Sent" value={stats.messages_sent ?? 0} color="#1C1C21" />
        </Col>
        <Col sm={6} lg={3}>
          <Kpi icon={<FiCheckCircle size={18} />} label="Messages Delivered" value={stats.messages_delivered ?? 0} color="#10B981" />
        </Col>
        <Col sm={6} lg={3}>
          <Kpi icon={<FiAlertCircle size={18} />} label="Failed Messages" value={stats.failed_messages ?? 0} color="#FB7185" />
        </Col>
        <Col sm={6} lg={3}>
          <Kpi icon={<FiFileText size={18} />} label="Message Templates" value={templates.length} color="#FF6B2B" />
        </Col>
      </Row>

      <Form onSubmit={saveSettings}>
        <Row className="g-3 mb-3">
          <Col lg={6}>
            <div className="panel h-100">
              <h6 className="mb-3 fw-bold">WhatsApp Business Cloud API Credentials</h6>
              <Row className="g-3">
                <Col md={12}>
                  <Form.Label className="fw-semibold">Business Phone Number *</Form.Label>
                  <Form.Control value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+91 98422 45180" required />
                </Col>
                <Col md={6}>
                  <Form.Label className="fw-semibold">Phone Number ID</Form.Label>
                  <Form.Control value={phoneId} onChange={(e) => setPhoneId(e.target.value)} placeholder="Meta Phone Number ID" />
                </Col>
                <Col md={6}>
                  <Form.Label className="fw-semibold">WhatsApp Business Account ID</Form.Label>
                  <Form.Control value={wabaId} onChange={(e) => setWabaId(e.target.value)} placeholder="WABA ID" />
                </Col>
                <Col md={4}>
                  <Form.Label className="fw-semibold">Cloud API Version</Form.Label>
                  <Form.Select value={apiVersion} onChange={(e) => setApiVersion(e.target.value)}>
                    <option value="v20.0">v20.0</option>
                    <option value="v19.0">v19.0</option>
                    <option value="v18.0">v18.0</option>
                  </Form.Select>
                </Col>
                <Col md={8}>
                  <Form.Label className="fw-semibold">
                    Access Token {cfg?.credentials?.has_access_token && <small className="text-success">(Configured)</small>}
                  </Form.Label>
                  <Form.Control
                    type="password"
                    value={accessToken}
                    onChange={(e) => setAccessToken(e.target.value)}
                    placeholder={cfg?.credentials?.access_token_masked || "Paste permanent Cloud API token"}
                  />
                </Col>
              </Row>
            </div>
          </Col>

          <Col lg={6}>
            <div className="panel h-100 d-flex flex-column justify-content-between">
              <div>
                <h6 className="mb-3 fw-bold">WhatsApp Automation Triggers</h6>
                <div className="d-flex flex-column gap-3">
                  {AUTOMATION_ITEMS.map((item) => (
                    <div key={item.key} className="d-flex justify-content-between align-items-start gap-3 pb-2 border-bottom">
                      <div>
                        <div className="fw-semibold">{item.label}</div>
                        <div className="small text-muted">{item.desc}</div>
                      </div>
                      <Form.Check
                        type="switch"
                        id={`wa-auto-${item.key}`}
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

      {/* Templates Management */}
      <div className="panel mb-3">
        <div className="d-flex justify-content-between align-items-center mb-3 flex-wrap gap-2">
          <div>
            <h6 className="mb-0 fw-bold">WhatsApp Message Templates</h6>
            <div className="small text-muted">Manage approved templates mapped to CRM & GST events</div>
          </div>
          <Button size="sm" variant="primary" onClick={openAddTpl}>
            <FiPlus size={14} className="me-1" /> Add Template
          </Button>
        </div>

        {!templates.length ? (
          <Empty text="No WhatsApp templates created yet." />
        ) : (
          <div className="table-responsive">
            <Table hover size="sm" className="align-middle">
              <thead>
                <tr>
                  <th>Template Name</th>
                  <th>Category</th>
                  <th>Trigger Event</th>
                  <th>Body Preview</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {templates.map((t) => (
                  <tr key={t.id}>
                    <td className="fw-semibold">
                      <div>{t.name}</div>
                      {t.header_text && <small className="text-muted">{t.header_text}</small>}
                    </td>
                    <td>{t.category}</td>
                    <td>{formatEventName(t.trigger_event)}</td>
                    <td style={{ maxWidth: 340 }}>
                      <small className="text-muted">{t.body_text}</small>
                    </td>
                    <td>
                      <span className={`badge-soft ${t.status === "Approved" ? "b-paid" : "b-pending"}`}>{t.status}</span>
                    </td>
                    <td className="text-nowrap">
                      <Button size="sm" variant="light" className="me-1" onClick={() => openEditTpl(t)} title="Edit template">
                        <FiEdit2 size={13} />
                      </Button>
                      <Button size="sm" variant="outline-danger" onClick={() => setDelTpl(t)} title="Delete template">
                        <FiTrash2 size={13} />
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </div>
        )}
      </div>

      {/* WhatsApp Channel Activity */}
      <div className="panel">
        <h6 className="mb-3 fw-bold">Recent WhatsApp Message Log</h6>
        {!activity.length ? (
          <Empty text="No WhatsApp messages recorded yet." />
        ) : (
          <div className="table-responsive">
            <Table hover size="sm" className="align-middle">
              <thead>
                <tr>
                  <th>Recipient</th>
                  <th>Event</th>
                  <th>Template & Message</th>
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

      {/* Template Modal */}
      <Modal show={tplModal} onHide={() => setTplModal(false)} centered>
        <Form onSubmit={saveTemplate}>
          <Modal.Header closeButton>
            <Modal.Title>{editTplId ? "Edit WhatsApp Template" : "New WhatsApp Template"}</Modal.Title>
          </Modal.Header>
          <Modal.Body>
            <Row className="g-2">
              <Col md={7}>
                <Form.Label className="small fw-semibold">Template Name (lowercase_underscore) *</Form.Label>
                <Form.Control
                  value={tplForm.name}
                  onChange={(e) => setTplForm({ ...tplForm, name: e.target.value })}
                  placeholder="gst_invoice_notice"
                  required
                />
              </Col>
              <Col md={5}>
                <Form.Label className="small fw-semibold">Category</Form.Label>
                <Form.Select value={tplForm.category} onChange={(e) => setTplForm({ ...tplForm, category: e.target.value })}>
                  <option value="UTILITY">UTILITY</option>
                  <option value="TRANSACTIONAL">TRANSACTIONAL</option>
                  <option value="MARKETING">MARKETING</option>
                </Form.Select>
              </Col>
              <Col md={6}>
                <Form.Label className="small fw-semibold">Trigger Event</Form.Label>
                <Form.Select value={tplForm.trigger_event} onChange={(e) => setTplForm({ ...tplForm, trigger_event: e.target.value })}>
                  {AUTOMATION_ITEMS.map((a) => (
                    <option key={a.key} value={a.key}>{a.label}</option>
                  ))}
                </Form.Select>
              </Col>
              <Col md={6}>
                <Form.Label className="small fw-semibold">Approval Status</Form.Label>
                <Form.Select value={tplForm.status} onChange={(e) => setTplForm({ ...tplForm, status: e.target.value })}>
                  <option value="Approved">Approved</option>
                  <option value="Pending">Pending</option>
                  <option value="Draft">Draft</option>
                </Form.Select>
              </Col>
              <Col md={12}>
                <Form.Label className="small fw-semibold">Header Text</Form.Label>
                <Form.Control value={tplForm.header_text} onChange={(e) => setTplForm({ ...tplForm, header_text: e.target.value })} placeholder="Customer Insight Hub Update" />
              </Col>
              <Col md={12}>
                <Form.Label className="small fw-semibold">Body Text (supports {"{{1}}"} variables) *</Form.Label>
                <Form.Control as="textarea" rows={3} value={tplForm.body_text} onChange={(e) => setTplForm({ ...tplForm, body_text: e.target.value })} required />
              </Col>
            </Row>
          </Modal.Body>
          <Modal.Footer>
            <Button variant="light" onClick={() => setTplModal(false)}>Cancel</Button>
            <Button variant="primary" type="submit">{editTplId ? "Update Template" : "Create Template"}</Button>
          </Modal.Footer>
        </Form>
      </Modal>

      {/* Send Test WhatsApp Modal */}
      <Modal show={testModal} onHide={() => setTestModal(false)} centered>
        <Form onSubmit={sendTest}>
          <Modal.Header closeButton><Modal.Title>Send Test WhatsApp Message</Modal.Title></Modal.Header>
          <Modal.Body>
            <Form.Group className="mb-2">
              <Form.Label className="small fw-semibold">Recipient Name</Form.Label>
              <Form.Control value={testForm.recipient_name} onChange={(e) => setTestForm({ ...testForm, recipient_name: e.target.value })} />
            </Form.Group>
            <Form.Group className="mb-2">
              <Form.Label className="small fw-semibold">Recipient WhatsApp Phone *</Form.Label>
              <Form.Control value={testForm.recipient_contact} onChange={(e) => setTestForm({ ...testForm, recipient_contact: e.target.value })} required />
            </Form.Group>
            <Form.Group className="mb-2">
              <Form.Label className="small fw-semibold">Template</Form.Label>
              <Form.Select value={testForm.subject_or_template} onChange={(e) => setTestForm({ ...testForm, subject_or_template: e.target.value })}>
                {templates.map((t) => <option key={t.id} value={t.name}>{t.name}</option>)}
              </Form.Select>
            </Form.Group>
            <Form.Group>
              <Form.Label className="small fw-semibold">Message Preview</Form.Label>
              <Form.Control as="textarea" rows={2} value={testForm.message_preview} onChange={(e) => setTestForm({ ...testForm, message_preview: e.target.value })} />
            </Form.Group>
          </Modal.Body>
          <Modal.Footer>
            <Button variant="light" onClick={() => setTestModal(false)}>Cancel</Button>
            <Button variant="primary" type="submit">Dispatch Test Message</Button>
          </Modal.Footer>
        </Form>
      </Modal>

      <Confirm
        show={!!delTpl}
        title="Delete WhatsApp Template?"
        body={`Delete template "${delTpl?.name}"?`}
        yes="Delete"
        onYes={confirmDeleteTemplate}
        onNo={() => setDelTpl(null)}
      />
    </>
  );
}
