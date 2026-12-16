import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Row, Col, Button, Form, Table, Modal } from "react-bootstrap";
import { FiSettings, FiPower, FiLink2, FiSearch, FiArrowRight, FiCheckCircle } from "react-icons/fi";
import { toast } from "react-toastify";
import api from "../api";
import { PageHead, Loader, Empty, Confirm } from "../components/ui";
import { WhatsAppLogo, GmailLogo, StatusPill, activityBadgeClass, formatEventName } from "../components/IntegrationBrand";

const WA_LABELS = {
  payment_reminders: "Payment Reminders",
  order_confirmations: "Order Confirmations",
  delivery_updates: "Delivery Updates",
  customer_followups: "Customer Follow-ups",
};

const EMAIL_LABELS = {
  invoice_emails: "Invoice Emails",
  quotation_emails: "Quotation Emails",
  welcome_emails: "Welcome Emails",
  payment_reminders: "Payment Reminders",
  monthly_reports: "Monthly Reports",
};

export default function Integrations() {
  const nav = useNavigate();
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState({ whatsapp: null, email: null, activity: [] });
  const [channelFilter, setChannelFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [busyChannel, setBusyChannel] = useState("");
  const [connectModal, setConnectModal] = useState(null); // { channel, account_identifier }
  const [disconnectTarget, setDisconnectTarget] = useState(null);

  const loadOverview = async (overrides = {}) => {
    setLoading(true);
    try {
      const ch = overrides.channel !== undefined ? overrides.channel : channelFilter;
      const st = overrides.status !== undefined ? overrides.status : statusFilter;
      const q = overrides.search !== undefined ? overrides.search : search;
      const res = await api.get("/integrations", {
        params: {
          channel: ch !== "all" ? ch : undefined,
          status: st !== "all" ? st : undefined,
          search: q.trim() || undefined,
        },
      });
      setData(res.data || { whatsapp: null, email: null, activity: [] });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadOverview();
  }, []);

  const openConnect = (e, channel, current) => {
    e.stopPropagation();
    setConnectModal({
      channel,
      account_identifier: current?.account_identifier || (channel === "whatsapp" ? "+91 98422 45180" : "accounts@customerinsighthub.in"),
    });
  };

  const submitConnect = async (e) => {
    e.preventDefault();
    if (!connectModal) return;
    setBusyChannel(connectModal.channel);
    try {
      await api.post(`/integrations/${connectModal.channel}/connect`, {
        account_identifier: connectModal.account_identifier.trim(),
      });
      toast.success(`${connectModal.channel === "whatsapp" ? "WhatsApp Business" : "Gmail / Email"} connected`);
      setConnectModal(null);
      loadOverview();
    } finally {
      setBusyChannel("");
    }
  };

  const confirmDisconnect = async () => {
    if (!disconnectTarget) return;
    setBusyChannel(disconnectTarget);
    try {
      await api.post(`/integrations/${disconnectTarget}/disconnect`);
      toast.info(`${disconnectTarget === "whatsapp" ? "WhatsApp Business" : "Gmail / Email"} disconnected`);
      setDisconnectTarget(null);
      loadOverview();
    } finally {
      setBusyChannel("");
    }
  };

  if (loading && !data.whatsapp) return <Loader />;

  const wa = data.whatsapp || { connected: false, stats: {}, automations: {} };
  const em = data.email || { connected: false, stats: {}, automations: {} };
  const emailTotal = (em.stats?.emails_sent || 0) + (em.stats?.failed_emails || 0);
  const emailRate = emailTotal > 0 ? Math.round(((em.stats?.emails_sent || 0) / emailTotal) * 100) : 100;

  return (
    <>
      <PageHead
        title="Integrations"
        sub="Connect WhatsApp Business Cloud API and Gmail / SMTP to automate customer invoices, reminders, and follow-ups"
      />

      <Row className="g-4 mb-4">
        {/* Card 1: WhatsApp Business Integration */}
        <Col lg={6}>
          <div
            className="panel h-100 d-flex flex-column justify-content-between"
            role="button"
            tabIndex={0}
            onClick={() => nav("/integrations/whatsapp")}
            onKeyDown={(e) => e.key === "Enter" && nav("/integrations/whatsapp")}
            style={{ cursor: "pointer", transition: "transform 0.18s ease, box-shadow 0.18s ease" }}
          >
            <div>
              <div className="d-flex justify-content-between align-items-start gap-2 mb-3">
                <div className="d-flex align-items-center gap-3">
                  <WhatsAppLogo size={46} />
                  <div>
                    <h5 className="mb-0 fw-bold">WhatsApp Business</h5>
                    <div className="small text-muted">{wa.provider_label || "WhatsApp Business Cloud API"}</div>
                  </div>
                </div>
                <StatusPill connected={wa.connected} />
              </div>

              <div className="p-3 rounded-4 mb-3" style={{ background: "rgba(255,255,255,0.58)", border: "1px solid rgba(24,24,27,0.07)" }}>
                <div className="d-flex justify-content-between align-items-center mb-2">
                  <span className="small text-muted">Business Phone Number</span>
                  <span className="fw-semibold text-dark">{wa.account_identifier || "Not configured"}</span>
                </div>
                <Row className="g-2 text-center pt-2 border-top">
                  <Col xs={4}>
                    <div className="small text-muted">Messages Sent</div>
                    <div className="h5 mb-0 fw-bold">{wa.stats?.messages_sent ?? 0}</div>
                  </Col>
                  <Col xs={4}>
                    <div className="small text-muted">Delivered</div>
                    <div className="h5 mb-0 fw-bold" style={{ color: "#047857" }}>{wa.stats?.messages_delivered ?? 0}</div>
                  </Col>
                  <Col xs={4}>
                    <div className="small text-muted">Failed</div>
                    <div className="h5 mb-0 fw-bold text-danger">{wa.stats?.failed_messages ?? 0}</div>
                  </Col>
                </Row>
              </div>

              <div className="mb-3">
                <div className="small fw-semibold text-muted mb-2">
                  Automations & Templates ({wa.template_count ?? 4} templates)
                </div>
                <div className="d-flex flex-wrap gap-1">
                  {Object.entries(WA_LABELS).map(([k, lbl]) => {
                    const on = Boolean(wa.automations?.[k]);
                    return (
                      <span
                        key={k}
                        className={`badge-soft ${on ? "b-paid" : "b-neutral"}`}
                        style={{ fontSize: "0.72rem", opacity: on ? 1 : 0.6 }}
                      >
                        {on && <FiCheckCircle size={10} className="me-1" />}
                        {lbl}
                      </span>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="d-flex justify-content-between align-items-center pt-3 border-top flex-wrap gap-2">
              <div className="d-flex gap-2">
                {wa.connected ? (
                  <Button
                    size="sm"
                    variant="outline-danger"
                    disabled={busyChannel === "whatsapp"}
                    onClick={(e) => { e.stopPropagation(); setDisconnectTarget("whatsapp"); }}
                  >
                    <FiPower size={13} className="me-1" /> Disconnect
                  </Button>
                ) : (
                  <Button
                    size="sm"
                    variant="primary"
                    disabled={busyChannel === "whatsapp"}
                    onClick={(e) => openConnect(e, "whatsapp", wa)}
                  >
                    <FiLink2 size={13} className="me-1" /> Connect
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="light"
                  onClick={(e) => { e.stopPropagation(); nav("/integrations/whatsapp"); }}
                >
                  <FiSettings size={13} className="me-1" /> Configure
                </Button>
              </div>
              <span className="small fw-semibold d-inline-flex align-items-center gap-1" style={{ color: "#FF6B2B" }}>
                Open Settings <FiArrowRight size={13} />
              </span>
            </div>
          </div>
        </Col>

        {/* Card 2: Gmail / Email Integration */}
        <Col lg={6}>
          <div
            className="panel h-100 d-flex flex-column justify-content-between"
            role="button"
            tabIndex={0}
            onClick={() => nav("/integrations/email")}
            onKeyDown={(e) => e.key === "Enter" && nav("/integrations/email")}
            style={{ cursor: "pointer", transition: "transform 0.18s ease, box-shadow 0.18s ease" }}
          >
            <div>
              <div className="d-flex justify-content-between align-items-start gap-2 mb-3">
                <div className="d-flex align-items-center gap-3">
                  <GmailLogo size={46} />
                  <div>
                    <h5 className="mb-0 fw-bold">Gmail / Email Integration</h5>
                    <div className="small text-muted">{em.provider_label || "Gmail API / SMTP"}</div>
                  </div>
                </div>
                <StatusPill connected={em.connected} />
              </div>

              <div className="p-3 rounded-4 mb-3" style={{ background: "rgba(255,255,255,0.58)", border: "1px solid rgba(24,24,27,0.07)" }}>
                <div className="d-flex justify-content-between align-items-center mb-2">
                  <span className="small text-muted">Connected Email Address</span>
                  <span className="fw-semibold text-dark">{em.account_identifier || "Not configured"}</span>
                </div>
                <Row className="g-2 text-center pt-2 border-top">
                  <Col xs={4}>
                    <div className="small text-muted">Emails Sent</div>
                    <div className="h5 mb-0 fw-bold">{em.stats?.emails_sent ?? 0}</div>
                  </Col>
                  <Col xs={4}>
                    <div className="small text-muted">Failed Emails</div>
                    <div className="h5 mb-0 fw-bold text-danger">{em.stats?.failed_emails ?? 0}</div>
                  </Col>
                  <Col xs={4}>
                    <div className="small text-muted">Delivery Rate</div>
                    <div className="h5 mb-0 fw-bold" style={{ color: "#FF6B2B" }}>{emailRate}%</div>
                  </Col>
                </Row>
              </div>

              <div className="mb-3">
                <div className="small fw-semibold text-muted mb-2">
                  Configured Email Triggers
                </div>
                <div className="d-flex flex-wrap gap-1">
                  {Object.entries(EMAIL_LABELS).map(([k, lbl]) => {
                    const on = Boolean(em.automations?.[k]);
                    return (
                      <span
                        key={k}
                        className={`badge-soft ${on ? "b-paid" : "b-neutral"}`}
                        style={{ fontSize: "0.72rem", opacity: on ? 1 : 0.6 }}
                      >
                        {on && <FiCheckCircle size={10} className="me-1" />}
                        {lbl}
                      </span>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="d-flex justify-content-between align-items-center pt-3 border-top flex-wrap gap-2">
              <div className="d-flex gap-2">
                {em.connected ? (
                  <Button
                    size="sm"
                    variant="outline-danger"
                    disabled={busyChannel === "email"}
                    onClick={(e) => { e.stopPropagation(); setDisconnectTarget("email"); }}
                  >
                    <FiPower size={13} className="me-1" /> Disconnect
                  </Button>
                ) : (
                  <Button
                    size="sm"
                    variant="primary"
                    disabled={busyChannel === "email"}
                    onClick={(e) => openConnect(e, "email", em)}
                  >
                    <FiLink2 size={13} className="me-1" /> Connect
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="light"
                  onClick={(e) => { e.stopPropagation(); nav("/integrations/email"); }}
                >
                  <FiSettings size={13} className="me-1" /> Configure
                </Button>
              </div>
              <span className="small fw-semibold d-inline-flex align-items-center gap-1" style={{ color: "#FF6B2B" }}>
                Open Settings <FiArrowRight size={13} />
              </span>
            </div>
          </div>
        </Col>
      </Row>

      {/* Unified Communication Activity History */}
      <div className="panel">
        <div className="d-flex justify-content-between align-items-center flex-wrap gap-2 mb-3">
          <div>
            <h6 className="mb-0 fw-bold">Unified Communication Activity History</h6>
            <div className="small text-muted">Combined WhatsApp Cloud API & Gmail/SMTP delivery log</div>
          </div>
          <div className="d-flex align-items-center gap-2 flex-wrap">
            <div className="input-group input-group-sm" style={{ width: 220 }}>
              <span className="input-group-text"><FiSearch size={13} /></span>
              <Form.Control
                placeholder="Search customer or subject..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && loadOverview()}
              />
            </div>
            <Form.Select
              size="sm"
              style={{ width: 145 }}
              value={channelFilter}
              onChange={(e) => { setChannelFilter(e.target.value); loadOverview({ channel: e.target.value }); }}
            >
              <option value="all">All Channels</option>
              <option value="whatsapp">WhatsApp</option>
              <option value="email">Email (Gmail)</option>
            </Form.Select>
            <Form.Select
              size="sm"
              style={{ width: 135 }}
              value={statusFilter}
              onChange={(e) => { setStatusFilter(e.target.value); loadOverview({ status: e.target.value }); }}
            >
              <option value="all">All Statuses</option>
              <option value="delivered">Delivered</option>
              <option value="sent">Sent</option>
              <option value="failed">Failed</option>
            </Form.Select>
            <Button size="sm" variant="primary" onClick={() => loadOverview()}>Filter</Button>
          </div>
        </div>

        {!data.activity?.length ? (
          <Empty text="No communication messages match the selected filters." />
        ) : (
          <div className="table-responsive">
            <Table hover size="sm" className="align-middle">
              <thead>
                <tr>
                  <th>Channel</th>
                  <th>Customer / Contact</th>
                  <th>Event</th>
                  <th>Template / Subject & Message</th>
                  <th>Time</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {data.activity.map((row) => (
                  <tr key={row.id}>
                    <td>
                      <div className="d-inline-flex align-items-center gap-2 fw-medium">
                        {row.channel === "whatsapp" ? <WhatsAppLogo size={20} /> : <GmailLogo size={20} />}
                        <span className="text-capitalize">{row.channel === "whatsapp" ? "WhatsApp" : "Email"}</span>
                      </div>
                    </td>
                    <td>
                      <div className="fw-semibold">{row.recipient_name}</div>
                      <small className="text-muted">{row.recipient_contact}</small>
                    </td>
                    <td>
                      <span className="small fw-medium">{formatEventName(row.event_type)}</span>
                    </td>
                    <td>
                      <div className="fw-medium">{row.subject_or_template}</div>
                      <small className="text-muted d-block text-truncate" style={{ maxWidth: 340 }} title={row.error_message || row.message_preview}>
                        {row.status === "failed" && row.error_message ? `Error: ${row.error_message}` : row.message_preview}
                      </small>
                    </td>
                    <td className="text-nowrap small text-muted">
                      {row.created_at ? new Date(row.created_at).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "-"}
                    </td>
                    <td>
                      <span className={`badge-soft ${activityBadgeClass(row.status)}`}>
                        {row.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </div>
        )}
      </div>

      {/* Quick Connect Modal */}
      <Modal show={!!connectModal} onHide={() => setConnectModal(null)} centered>
        <Form onSubmit={submitConnect}>
          <Modal.Header closeButton>
            <Modal.Title>
              Connect {connectModal?.channel === "whatsapp" ? "WhatsApp Business Cloud API" : "Gmail / Email Integration"}
            </Modal.Title>
          </Modal.Header>
          <Modal.Body>
            <Form.Label className="fw-semibold">
              {connectModal?.channel === "whatsapp" ? "Business Phone Number *" : "Connected Gmail / Business Email *"}
            </Form.Label>
            <Form.Control
              value={connectModal?.account_identifier || ""}
              onChange={(e) => setConnectModal({ ...connectModal, account_identifier: e.target.value })}
              placeholder={connectModal?.channel === "whatsapp" ? "+91 98422 45180" : "accounts@company.in"}
              required
            />
            <div className="small text-muted mt-2">
              You can manage API tokens, SMTP credentials, automation triggers, and templates inside Configure.
            </div>
          </Modal.Body>
          <Modal.Footer>
            <Button variant="light" onClick={() => setConnectModal(null)}>Cancel</Button>
            <Button variant="primary" type="submit" disabled={!!busyChannel}>
              {busyChannel ? "Connecting..." : "Connect Now"}
            </Button>
          </Modal.Footer>
        </Form>
      </Modal>

      <Confirm
        show={!!disconnectTarget}
        title={`Disconnect ${disconnectTarget === "whatsapp" ? "WhatsApp Business" : "Gmail / Email"}?`}
        body="Automated messages for this channel will pause until reconnected."
        yes="Disconnect"
        onYes={confirmDisconnect}
        onNo={() => setDisconnectTarget(null)}
      />
    </>
  );
}
