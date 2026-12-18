import { useEffect, useState } from "react";
import { Row, Col, Form, Button, Table, Modal } from "react-bootstrap";
import { Bar } from "react-chartjs-2";
import { FiPlus, FiEdit2, FiTrash2, FiShield, FiAlertTriangle, FiCheckCircle } from "react-icons/fi";
import { FaRupeeSign } from "react-icons/fa";
import { toast } from "react-toastify";
import api from "../api";
import { PageHead, Kpi, Loader, Empty, Confirm } from "../components/ui";
import { fmtDate, monthLabel } from "../utils";
import GSTNav, { inrExact } from "../components/GSTNav";

const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;

const emptyForm = () => ({
  supplier_name: "",
  supplier_gstin: "",
  invoice_number: "",
  invoice_date: new Date().toISOString().slice(0, 10),
  supplier_state: "Tamil Nadu",
  supply_type: "intra",
  tax_mode: "exclusive",
  amount: "",
  gst_rate: 18,
  itc_eligible: false,
  itc_verified: false,
  itc_status: "pending",
  itc_rule_note: "",
  product_id: "",
  quantity: "",
  receive_stock: false,
});

const statusBadgeClass = (st) => {
  if (st === "claimed") return "b-paid";
  if (st === "pending") return "b-pending";
  return "b-overdue";
};

export default function PurchaseGST() {
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState({ items: [], summary: {}, monthly: [], yearly: [] });
  const [rates, setRates] = useState([]);
  const [invProducts, setInvProducts] = useState([]);

  const [search, setSearch] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [rateFilter, setRateFilter] = useState("");
  const [itcFilter, setItcFilter] = useState("");
  const [reportView, setReportView] = useState("monthly");

  const [showModal, setShowModal] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(emptyForm());
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");
  const [delTarget, setDelTarget] = useState(null);

  const loadRates = async () => {
    const [r, p] = await Promise.all([api.get("/gst/rates"), api.get("/inventory/products")]);
    setRates(r.data?.rates || []);
    setInvProducts(p.data || []);
  };

  const loadPurchases = async (overrides = {}) => {
    setLoading(true);
    try {
      const params = {
        search: overrides.search !== undefined ? overrides.search : search.trim() || undefined,
        from: overrides.from !== undefined ? overrides.from : fromDate || undefined,
        to: overrides.to !== undefined ? overrides.to : toDate || undefined,
        gst_rate: overrides.gst_rate !== undefined ? overrides.gst_rate : rateFilter !== "" ? rateFilter : undefined,
        itc_status: overrides.itc_status !== undefined ? overrides.itc_status : itcFilter || undefined,
      };
      const res = await api.get("/gst/purchases", { params });
      setData(res.data || { items: [], summary: {}, monthly: [], yearly: [] });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadRates();
    loadPurchases();
  }, []);

  const resetFilters = () => {
    setSearch("");
    setFromDate("");
    setToDate("");
    setRateFilter("");
    setItcFilter("");
    loadPurchases({ search: undefined, from: undefined, to: undefined, gst_rate: undefined, itc_status: undefined });
  };

  const openAdd = () => {
    setEditingId(null);
    setForm(emptyForm());
    setFormError("");
    setShowModal(true);
  };

  const openEdit = (row) => {
    setEditingId(row.id);
    setForm({
      supplier_name: row.supplier_name || "",
      supplier_gstin: row.supplier_gstin || "",
      invoice_number: row.invoice_number || "",
      invoice_date: (row.invoice_date || "").slice(0, 10),
      supplier_state: row.supplier_state || "Tamil Nadu",
      supply_type: row.supply_type || "intra",
      tax_mode: row.tax_mode || "exclusive",
      amount: String(row.taxable_amount ?? ""),
      gst_rate: Number(row.gst_rate ?? 18),
      itc_eligible: Boolean(row.itc_eligible),
      itc_verified: Boolean(row.itc_verified),
      itc_status: row.itc_status || "pending",
      itc_rule_note: row.itc_rule_note || "",
      product_id: row.product_id ? String(row.product_id) : "",
      quantity: row.quantity ? String(row.quantity) : "",
      receive_stock: Boolean(row.receive_stock),
    });
    setFormError("");
    setShowModal(true);
  };

  const rawAmt = Number(form.amount || 0);
  const rawRate = Number(form.gst_rate || 0);
  let previewTaxable = 0;
  let previewGst = 0;
  let previewTotal = 0;
  if (rawAmt > 0 && rawRate >= 0) {
    if (form.tax_mode === "inclusive") {
      previewTotal = rawAmt;
      previewTaxable = +(rawAmt * 100 / (100 + rawRate)).toFixed(2);
      previewGst = +(previewTotal - previewTaxable).toFixed(2);
    } else {
      previewTaxable = +rawAmt.toFixed(2);
      previewGst = +(previewTaxable * rawRate / 100).toFixed(2);
      previewTotal = +(previewTaxable + previewGst).toFixed(2);
    }
  }
  const previewCgst = form.supply_type === "intra" ? +(previewGst / 2).toFixed(2) : 0;
  const previewSgst = form.supply_type === "intra" ? +(previewGst - previewCgst).toFixed(2) : 0;
  const previewIgst = form.supply_type === "inter" ? previewGst : 0;

  const savePurchase = async (e) => {
    e.preventDefault();
    const gstin = form.supplier_gstin.trim().toUpperCase();
    if (!form.supplier_name.trim()) return setFormError("Supplier name is required.");
    if (!GSTIN_REGEX.test(gstin)) return setFormError("Enter a valid 15-character GSTIN (e.g. 33AABCS1429B1Z5).");
    if (!form.invoice_number.trim()) return setFormError("Purchase invoice number is required.");
    if (!form.invoice_date) return setFormError("Invoice date is required.");
    if (!form.amount || Number(form.amount) <= 0) return setFormError("Enter a taxable amount greater than 0.");
    if (form.itc_eligible && form.itc_status === "claimed" && !form.itc_verified) {
      return setFormError("Verify ITC eligibility against GST rules before marking status as Claimed.");
    }

    setFormError("");
    setSaving(true);
    try {
      const payload = {
        ...form,
        supplier_name: form.supplier_name.trim(),
        supplier_gstin: gstin,
        invoice_number: form.invoice_number.trim(),
        amount: Number(form.amount),
        gst_rate: Number(form.gst_rate),
        itc_status: form.itc_eligible ? form.itc_status : "ineligible",
      };
      if (editingId) {
        await api.put(`/gst/purchases/${editingId}`, payload);
        toast.success("Purchase GST record updated");
      } else {
        await api.post("/gst/purchases", payload);
        toast.success("Purchase GST record added");
      }
      setShowModal(false);
      loadPurchases();
    } catch (err) {
      setFormError(err.response?.data?.message || "Failed to save purchase record.");
    } finally {
      setSaving(false);
    }
  };

  const deletePurchase = async () => {
    if (!delTarget) return;
    await api.delete(`/gst/purchases/${delTarget.id}`);
    toast.success(`Deleted ${delTarget.invoice_number}`);
    setDelTarget(null);
    loadPurchases();
  };

  const s = data.summary || {};
  const chartRows = (reportView === "monthly" ? data.monthly : data.yearly) || [];
  const barData = {
    labels: chartRows.map((r) => (reportView === "monthly" ? monthLabel(r.period) : r.period)),
    datasets: [
      { label: "Total Purchase GST", data: chartRows.map((r) => r.total_gst), backgroundColor: "#1C1C21", borderRadius: 4 },
      { label: "Eligible ITC", data: chartRows.map((r) => r.eligible_itc), backgroundColor: "#FF6B2B", borderRadius: 4 },
      { label: "Ineligible GST", data: chartRows.map((r) => r.ineligible_gst), backgroundColor: "#FBBF24", borderRadius: 4 },
    ],
  };

  return (
    <>
      <PageHead
        title="GST Management · Purchase GST & ITC"
        sub={`${s.count || 0} purchase invoices · Claimed ITC: ${inrExact(s.claimed_itc)} · Pending Verification: ${inrExact(s.pending_itc)}`}
      >
        <div className="btn-group">
          <Button size="sm" variant={reportView === "monthly" ? "primary" : "light"} onClick={() => setReportView("monthly")}>
            Monthly Report
          </Button>
          <Button size="sm" variant={reportView === "yearly" ? "primary" : "light"} onClick={() => setReportView("yearly")}>
            Yearly Report
          </Button>
        </div>
        <Button size="sm" variant="primary" onClick={openAdd}>
          <FiPlus size={15} className="me-1" /> Add Purchase GST
        </Button>
      </PageHead>
      <GSTNav />

      <Row className="g-3 mb-3">
        <Col sm={6} lg={3}>
          <Kpi icon={<FaRupeeSign size={18} />} label="Total Purchase GST" value={inrExact(s.total_purchase_gst)} color="#1C1C21" />
        </Col>
        <Col sm={6} lg={3}>
          <Kpi icon={<FiShield size={18} />} label="Eligible ITC" value={inrExact(s.eligible_itc)} color="#FF6B2B" />
        </Col>
        <Col sm={6} lg={3}>
          <Kpi icon={<FiCheckCircle size={18} />} label="Claimed ITC" value={inrExact(s.claimed_itc)} color="#D97706" />
        </Col>
        <Col sm={6} lg={3}>
          <Kpi
            icon={<FiAlertTriangle size={18} />}
            label="Ineligible / Reversed"
            value={inrExact((s.ineligible_gst || 0) + (s.reversed_itc || 0))}
            color="#FB7185"
          />
        </Col>
      </Row>

      <div className="panel mb-3">
        <Row className="g-2 align-items-end">
          <Col md={3}>
            <Form.Label className="small fw-semibold">Search Supplier / GSTIN / Invoice</Form.Label>
            <Form.Control
              size="sm"
              placeholder="Supplier, 33AABC..., PUR-..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </Col>
          <Col md={2}>
            <Form.Label className="small fw-semibold">From Date</Form.Label>
            <Form.Control size="sm" type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} />
          </Col>
          <Col md={2}>
            <Form.Label className="small fw-semibold">To Date</Form.Label>
            <Form.Control size="sm" type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} />
          </Col>
          <Col md={2}>
            <Form.Label className="small fw-semibold">GST Rate</Form.Label>
            <Form.Select size="sm" value={rateFilter} onChange={(e) => setRateFilter(e.target.value)}>
              <option value="">All Rates</option>
              {rates.map((r) => (
                <option key={r.id} value={r.rate}>
                  {Number(r.rate)}%
                </option>
              ))}
            </Form.Select>
          </Col>
          <Col md={3}>
            <Form.Label className="small fw-semibold">ITC Status</Form.Label>
            <Form.Select size="sm" value={itcFilter} onChange={(e) => setItcFilter(e.target.value)}>
              <option value="">All ITC Statuses</option>
              <option value="claimed">Claimed</option>
              <option value="pending">Pending Verification</option>
              <option value="ineligible">Ineligible (Blocked Sec 17(5))</option>
              <option value="reversed">Reversed ITC</option>
            </Form.Select>
          </Col>
        </Row>
        <div className="d-flex justify-content-between align-items-center mt-3 flex-wrap gap-2">
          <div className="small text-muted">
            Reversed ITC: <strong className="text-dark">{inrExact(s.reversed_itc)}</strong> · Ineligible Purchase GST:{" "}
            <strong className="text-dark">{inrExact(s.ineligible_gst)}</strong>
          </div>
          <div className="d-flex gap-2">
            <Button size="sm" variant="primary" onClick={() => loadPurchases()}>
              Apply Filters
            </Button>
            <Button size="sm" variant="light" onClick={resetFilters}>
              Reset
            </Button>
          </div>
        </div>
      </div>

      {loading ? (
        <Loader />
      ) : (
        <>
          <Row className="g-3 mb-3">
            <Col lg={7}>
              <div className="panel h-100">
                <h6 className="mb-3">{reportView === "monthly" ? "Monthly" : "Yearly"} Purchase GST vs Eligible ITC</h6>
                {chartRows.length === 0 ? (
                  <Empty text="No purchase tax data for selected filters." />
                ) : (
                  <div style={{ height: 245 }}>
                    <Bar data={barData} options={{ responsive: true, maintainAspectRatio: false }} />
                  </div>
                )}
              </div>
            </Col>
            <Col lg={5}>
              <div className="panel h-100">
                <h6 className="mb-3">{reportView === "monthly" ? "Monthly" : "Yearly"} ITC Summary</h6>
                {chartRows.length === 0 ? (
                  <Empty text="No report rows." />
                ) : (
                  <div className="table-responsive" style={{ maxHeight: 245, overflowY: "auto" }}>
                    <Table size="sm" hover>
                      <thead>
                        <tr>
                          <th>Period</th>
                          <th>Purchase GST</th>
                          <th>Eligible ITC</th>
                          <th>Claimed</th>
                        </tr>
                      </thead>
                      <tbody>
                        {[...chartRows].reverse().map((row) => (
                          <tr key={row.period}>
                            <td>{reportView === "monthly" ? monthLabel(row.period) : row.period}</td>
                            <td>{inrExact(row.total_gst)}</td>
                            <td className="fw-semibold">{inrExact(row.eligible_itc)}</td>
                            <td>{inrExact(row.claimed_itc)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </Table>
                  </div>
                )}
              </div>
            </Col>
          </Row>

          <div className="panel">
            <div className="d-flex justify-content-between align-items-center mb-2">
              <h6 className="mb-0">Purchase Invoices & ITC Verification Register</h6>
              <span className="small text-muted">{data.items?.length || 0} records</span>
            </div>
            {!data.items?.length ? (
              <Empty text="No purchase GST records found." action={<Button size="sm" onClick={openAdd}>Add Purchase Record</Button>} />
            ) : (
              <div className="table-responsive">
                <Table hover size="sm" className="align-middle">
                  <thead>
                    <tr>
                      <th>Invoice #</th>
                      <th>Date</th>
                      <th>Supplier & GSTIN</th>
                      <th>Taxable</th>
                      <th>Rate</th>
                      <th>CGST</th>
                      <th>SGST</th>
                      <th>IGST</th>
                      <th>Total GST</th>
                      <th>ITC Status</th>
                      <th>Eligible ITC</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.items.map((row) => (
                      <tr key={row.id}>
                        <td className="fw-semibold">{row.invoice_number}</td>
                        <td>{fmtDate(row.invoice_date)}</td>
                        <td>
                          <div className="fw-medium">{row.supplier_name}</div>
                          <small className="text-muted">
                            {row.supplier_gstin} · {row.supplier_state}
                          </small>
                        </td>
                        <td>{inrExact(row.taxable_amount)}</td>
                        <td>{Number(row.gst_rate)}%</td>
                        <td>{inrExact(row.cgst_amount)}</td>
                        <td>{inrExact(row.sgst_amount)}</td>
                        <td>{inrExact(row.igst_amount)}</td>
                        <td className="fw-semibold">{inrExact(row.total_gst)}</td>
                        <td>
                          <span className={`badge-soft ${statusBadgeClass(row.itc_status)}`}>
                            {row.itc_status}
                          </span>
                          {row.itc_rule_note && (
                            <div className="small text-muted text-truncate" style={{ maxWidth: 165 }} title={row.itc_rule_note}>
                              {row.itc_rule_note}
                            </div>
                          )}
                        </td>
                        <td className="fw-bold">{inrExact(row.eligible_itc_amount)}</td>
                        <td className="text-nowrap">
                          <Button size="sm" variant="light" className="me-1" onClick={() => openEdit(row)} title="Edit record">
                            <FiEdit2 size={13} />
                          </Button>
                          <Button size="sm" variant="outline-danger" onClick={() => setDelTarget(row)} title="Delete record">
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
        </>
      )}

      <Modal show={showModal} onHide={() => setShowModal(false)} size="lg" centered>
        <Form onSubmit={savePurchase}>
          <Modal.Header closeButton>
            <Modal.Title>{editingId ? "Edit Purchase GST & ITC Record" : "Add Purchase GST Record"}</Modal.Title>
          </Modal.Header>
          <Modal.Body>
            {formError && <div className="alert alert-danger py-2 small">{formError}</div>}
            <Row className="g-3">
              <Col md={6}>
                <Form.Label className="fw-semibold">Supplier Name *</Form.Label>
                <Form.Control
                  value={form.supplier_name}
                  onChange={(e) => setForm({ ...form, supplier_name: e.target.value })}
                  placeholder="e.g. Salem Steel Alloys Pvt Ltd"
                  required
                />
              </Col>
              <Col md={6}>
                <Form.Label className="fw-semibold">Supplier GSTIN (15-char) *</Form.Label>
                <Form.Control
                  value={form.supplier_gstin}
                  maxLength={15}
                  onChange={(e) => setForm({ ...form, supplier_gstin: e.target.value.toUpperCase() })}
                  placeholder="33AABCS1429B1Z5"
                  required
                />
              </Col>
              <Col md={4}>
                <Form.Label className="fw-semibold">Invoice Number *</Form.Label>
                <Form.Control
                  value={form.invoice_number}
                  onChange={(e) => setForm({ ...form, invoice_number: e.target.value })}
                  placeholder="PUR-2026-0401"
                  required
                />
              </Col>
              <Col md={4}>
                <Form.Label className="fw-semibold">Invoice Date *</Form.Label>
                <Form.Control
                  type="date"
                  value={form.invoice_date}
                  onChange={(e) => setForm({ ...form, invoice_date: e.target.value })}
                  required
                />
              </Col>
              <Col md={4}>
                <Form.Label className="fw-semibold">Supplier State</Form.Label>
                <Form.Control
                  value={form.supplier_state}
                  onChange={(e) => {
                    const st = e.target.value;
                    setForm({
                      ...form,
                      supplier_state: st,
                      supply_type: st.trim().toLowerCase() === "tamil nadu" ? "intra" : "inter",
                    });
                  }}
                />
              </Col>
              <Col md={4}>
                <Form.Label className="fw-semibold">
                  {form.tax_mode === "inclusive" ? "Total Amount (₹) *" : "Taxable Amount (₹) *"}
                </Form.Label>
                <Form.Control
                  type="number"
                  min={0.01}
                  step="0.01"
                  value={form.amount}
                  onChange={(e) => setForm({ ...form, amount: e.target.value })}
                  placeholder="10000"
                  required
                />
              </Col>
              <Col md={3}>
                <Form.Label className="fw-semibold">GST Rate *</Form.Label>
                <Form.Select value={form.gst_rate} onChange={(e) => setForm({ ...form, gst_rate: Number(e.target.value) })}>
                  {(rates.length ? rates : [0, 5, 12, 18, 28].map((r) => ({ id: r, rate: r }))).map((r) => (
                    <option key={r.id} value={r.rate}>
                      {Number(r.rate)}%
                    </option>
                  ))}
                </Form.Select>
              </Col>
              <Col md={3}>
                <Form.Label className="fw-semibold">Supply Type</Form.Label>
                <Form.Select value={form.supply_type} onChange={(e) => setForm({ ...form, supply_type: e.target.value })}>
                  <option value="intra">Intra-state (CGST+SGST)</option>
                  <option value="inter">Inter-state (IGST)</option>
                </Form.Select>
              </Col>
              <Col md={2}>
                <Form.Label className="fw-semibold">Mode</Form.Label>
                <Form.Select value={form.tax_mode} onChange={(e) => setForm({ ...form, tax_mode: e.target.value })}>
                  <option value="exclusive">Exclusive</option>
                  <option value="inclusive">Inclusive</option>
                </Form.Select>
              </Col>

              <Col md={12}>
                <div className="p-2 px-3 rounded-3 d-flex justify-content-between flex-wrap gap-2 small" style={{ background: "rgba(255,107,43,0.08)" }}>
                  <span>Taxable: <strong>{inrExact(previewTaxable)}</strong></span>
                  <span>CGST: <strong>{inrExact(previewCgst)}</strong></span>
                  <span>SGST: <strong>{inrExact(previewSgst)}</strong></span>
                  <span>IGST: <strong>{inrExact(previewIgst)}</strong></span>
                  <span>Total GST: <strong>{inrExact(previewGst)}</strong></span>
                  <span>Invoice Total: <strong>{inrExact(previewTotal)}</strong></span>
                </div>
              </Col>

              <Col md={12}>
                <hr className="my-1" />
                <div className="fw-semibold mb-2">Input Tax Credit (ITC) Eligibility & Verification</div>
              </Col>
              <Col md={4}>
                <Form.Check
                  type="switch"
                  id="itc-eligible-switch"
                  label="Eligible for ITC (Sec 16)"
                  checked={form.itc_eligible}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setForm({
                      ...form,
                      itc_eligible: checked,
                      itc_status: checked ? (form.itc_status === "ineligible" ? "pending" : form.itc_status) : "ineligible",
                    });
                  }}
                />
              </Col>
              <Col md={4}>
                <Form.Check
                  type="checkbox"
                  id="itc-verified-check"
                  label="Verified against GSTR-2B & Rules"
                  checked={form.itc_verified}
                  onChange={(e) => setForm({ ...form, itc_verified: e.target.checked })}
                />
              </Col>
              <Col md={4}>
                <Form.Select
                  size="sm"
                  aria-label="ITC Status"
                  value={form.itc_eligible ? form.itc_status : "ineligible"}
                  disabled={!form.itc_eligible}
                  onChange={(e) => setForm({ ...form, itc_status: e.target.value })}
                >
                  <option value="pending">Pending Verification</option>
                  <option value="claimed">Claimed</option>
                  <option value="reversed">Reversed</option>
                  <option value="ineligible">Ineligible</option>
                </Form.Select>
              </Col>
              <Col md={12}>
                <Form.Label className="small fw-semibold">GST Rule / Verification Note</Form.Label>
                <Form.Control
                  size="sm"
                  value={form.itc_rule_note}
                  onChange={(e) => setForm({ ...form, itc_rule_note: e.target.value })}
                  placeholder="e.g. Verified in GSTR-2B; or Blocked u/s 17(5)"
                />
              </Col>

              <Col md={12}>
                <hr className="my-1" />
                <div className="fw-semibold mb-2">Inventory Stock Receipt (Optional)</div>
              </Col>
              <Col md={5}>
                <Form.Label className="small fw-semibold">Link Inventory Product</Form.Label>
                <Form.Select
                  size="sm"
                  value={form.product_id}
                  onChange={(e) => setForm({ ...form, product_id: e.target.value, receive_stock: Boolean(e.target.value) })}
                >
                  <option value="">Not linked to stock item</option>
                  {invProducts.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.sku} · Stock: {p.stock_qty})
                    </option>
                  ))}
                </Form.Select>
              </Col>
              <Col md={3}>
                <Form.Label className="small fw-semibold">Quantity Received</Form.Label>
                <Form.Control
                  size="sm"
                  type="number"
                  min={0}
                  value={form.quantity}
                  disabled={!form.product_id}
                  onChange={(e) => setForm({ ...form, quantity: e.target.value })}
                  placeholder="0"
                />
              </Col>
              <Col md={4} className="d-flex align-items-end pb-1">
                <Form.Check
                  type="switch"
                  id="pur-receive-stock"
                  label="Receive into Inventory Stock"
                  checked={Boolean(form.receive_stock)}
                  disabled={!form.product_id}
                  onChange={(e) => setForm({ ...form, receive_stock: e.target.checked })}
                />
              </Col>
            </Row>
          </Modal.Body>
          <Modal.Footer>
            <Button variant="light" onClick={() => setShowModal(false)}>Cancel</Button>
            <Button variant="primary" type="submit" disabled={saving}>
              {saving ? "Saving..." : editingId ? "Update Record" : "Save Purchase"}
            </Button>
          </Modal.Footer>
        </Form>
      </Modal>

      <Confirm
        show={!!delTarget}
        title="Delete Purchase GST Record?"
        body={`Delete purchase invoice ${delTarget?.invoice_number} from ${delTarget?.supplier_name}? This cannot be undone.`}
        yes="Delete"
        onYes={deletePurchase}
        onNo={() => setDelTarget(null)}
      />
    </>
  );
}
