import { useEffect, useState } from "react";
import { Row, Col, Form, Button, Table } from "react-bootstrap";
import { Bar } from "react-chartjs-2";
import { FiFileText, FiLayers, FiSliders, FiSlash, FiRotateCcw } from "react-icons/fi";
import { FaRupeeSign } from "react-icons/fa";
import { toast } from "react-toastify";
import api from "../api";
import { PageHead, Kpi, Loader, Empty, Confirm } from "../components/ui";
import { fmtDate, monthLabel } from "../utils";
import GSTNav, { inrExact } from "../components/GSTNav";

export default function SalesGST() {
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState({ items: [], summary: {}, monthly: [], yearly: [], by_rate: [] });
  const [rates, setRates] = useState([]);
  const [customers, setCustomers] = useState([]);

  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [customerId, setCustomerId] = useState("");
  const [invoiceNumber, setInvoiceNumber] = useState("");
  const [gstRate, setGstRate] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [reportView, setReportView] = useState("monthly");
  const [targetSale, setTargetSale] = useState(null);

  const loadMeta = async () => {
    const [rRes, cRes] = await Promise.all([
      api.get("/gst/rates"),
      api.get("/customers", { params: { per_page: 250 } }),
    ]);
    setRates(rRes.data?.rates || []);
    setCustomers(cRes.data?.items || cRes.data || []);
  };

  const loadSalesGST = async (overrides = {}) => {
    setLoading(true);
    try {
      const params = {
        from: overrides.from !== undefined ? overrides.from : fromDate || undefined,
        to: overrides.to !== undefined ? overrides.to : toDate || undefined,
        customer_id: overrides.customer_id !== undefined ? overrides.customer_id : customerId || undefined,
        invoice_number: overrides.invoice_number !== undefined ? overrides.invoice_number : invoiceNumber.trim() || undefined,
        gst_rate: overrides.gst_rate !== undefined ? overrides.gst_rate : gstRate !== "" ? gstRate : undefined,
        status: overrides.status !== undefined ? overrides.status : statusFilter,
        limit: 200,
      };
      const res = await api.get("/gst/sales", { params });
      setData(res.data || { items: [], summary: {}, monthly: [], yearly: [], by_rate: [] });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadMeta();
    loadSalesGST();
  }, []);

  const resetFilters = () => {
    setFromDate("");
    setToDate("");
    setCustomerId("");
    setInvoiceNumber("");
    setGstRate("");
    setStatusFilter("all");
    loadSalesGST({ from: undefined, to: undefined, customer_id: undefined, invoice_number: undefined, gst_rate: undefined, status: "all" });
  };

  const toggleSaleStatus = async () => {
    if (!targetSale) return;
    const nextStatus = targetSale.status === "cancelled" ? "active" : "cancelled";
    await api.put(`/gst/sales/${targetSale.id}/cancel`, { status: nextStatus });
    toast.success(nextStatus === "cancelled" ? "Invoice cancelled & excluded from GST summary" : "Invoice restored to active GST summary");
    setTargetSale(null);
    loadSalesGST();
  };

  const s = data.summary || {};
  const chartRows = (reportView === "monthly" ? data.monthly : data.yearly) || [];
  const barData = {
    labels: chartRows.map((r) => (reportView === "monthly" ? monthLabel(r.period) : r.period)),
    datasets: [
      { label: "CGST", data: chartRows.map((r) => r.cgst_amount), backgroundColor: "#1C1C21", borderRadius: 4 },
      { label: "SGST", data: chartRows.map((r) => r.sgst_amount), backgroundColor: "#FBBF24", borderRadius: 4 },
      { label: "IGST", data: chartRows.map((r) => r.igst_amount), backgroundColor: "#FF6B2B", borderRadius: 4 },
    ],
  };

  return (
    <>
      <PageHead
        title="GST Management · Sales GST"
        sub={`Active invoices: ${s.active_count || 0} · Cancelled (excluded from totals): ${s.cancelled_count || 0}`}
      >
        <div className="btn-group">
          <Button size="sm" variant={reportView === "monthly" ? "primary" : "light"} onClick={() => setReportView("monthly")}>
            Monthly Report
          </Button>
          <Button size="sm" variant={reportView === "yearly" ? "primary" : "light"} onClick={() => setReportView("yearly")}>
            Yearly Report
          </Button>
        </div>
      </PageHead>
      <GSTNav />

      <Row className="g-3 mb-3">
        <Col sm={6} lg={3}>
          <Kpi icon={<FaRupeeSign size={18} />} label="Total Sales GST" value={inrExact(s.total_gst)} color="#FF6B2B" />
        </Col>
        <Col sm={6} lg={3}>
          <Kpi icon={<FiLayers size={18} />} label="CGST Collected" value={inrExact(s.total_cgst)} color="#1C1C21" />
        </Col>
        <Col sm={6} lg={3}>
          <Kpi icon={<FiLayers size={18} />} label="SGST Collected" value={inrExact(s.total_sgst)} color="#D97706" />
        </Col>
        <Col sm={6} lg={3}>
          <Kpi icon={<FiSliders size={18} />} label="IGST Collected" value={inrExact(s.total_igst)} color="#FF6B2B" />
        </Col>
      </Row>

      <div className="panel mb-3">
        <Row className="g-2 align-items-end">
          <Col md={2}>
            <Form.Label className="small fw-semibold">From Date</Form.Label>
            <Form.Control size="sm" type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} />
          </Col>
          <Col md={2}>
            <Form.Label className="small fw-semibold">To Date</Form.Label>
            <Form.Control size="sm" type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} />
          </Col>
          <Col md={3}>
            <Form.Label className="small fw-semibold">Customer</Form.Label>
            <Form.Select size="sm" value={customerId} onChange={(e) => setCustomerId(e.target.value)}>
              <option value="">All Customers</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.company || c.name}
                </option>
              ))}
            </Form.Select>
          </Col>
          <Col md={2}>
            <Form.Label className="small fw-semibold">Invoice Number</Form.Label>
            <Form.Control
              size="sm"
              placeholder="e.g. INV-2026"
              value={invoiceNumber}
              onChange={(e) => setInvoiceNumber(e.target.value)}
            />
          </Col>
          <Col md={1}>
            <Form.Label className="small fw-semibold">Rate</Form.Label>
            <Form.Select size="sm" value={gstRate} onChange={(e) => setGstRate(e.target.value)}>
              <option value="">All</option>
              {rates.map((r) => (
                <option key={r.id} value={r.rate}>
                  {Number(r.rate)}%
                </option>
              ))}
            </Form.Select>
          </Col>
          <Col md={2}>
            <Form.Label className="small fw-semibold">Status</Form.Label>
            <Form.Select size="sm" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
              <option value="all">All Invoices</option>
              <option value="active">Active Only</option>
              <option value="cancelled">Cancelled Only</option>
            </Form.Select>
          </Col>
        </Row>
        <div className="d-flex justify-content-between align-items-center mt-3 flex-wrap gap-2">
          <div className="small text-muted">
            Taxable Sales Total: <strong className="text-dark">{inrExact(s.total_taxable)}</strong> · Net Invoice Value:{" "}
            <strong className="text-dark">{inrExact(s.total_invoice)}</strong>
          </div>
          <div className="d-flex gap-2">
            <Button size="sm" variant="primary" onClick={() => loadSalesGST()}>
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
                <h6 className="mb-3 d-flex align-items-center gap-2">
                  <FiFileText size={16} /> {reportView === "monthly" ? "Monthly" : "Yearly"} Sales GST Breakdown
                </h6>
                {chartRows.length === 0 ? (
                  <Empty text="No active sales GST summary for selected filters." />
                ) : (
                  <div style={{ height: 245 }}>
                    <Bar
                      data={barData}
                      options={{
                        responsive: true,
                        maintainAspectRatio: false,
                        scales: { x: { stacked: true }, y: { stacked: true } },
                      }}
                    />
                  </div>
                )}
              </div>
            </Col>
            <Col lg={5}>
              <div className="panel h-100">
                <h6 className="mb-3">{reportView === "monthly" ? "Monthly" : "Yearly"} Summary Table</h6>
                {chartRows.length === 0 ? (
                  <Empty text="No summary rows." />
                ) : (
                  <div className="table-responsive" style={{ maxHeight: 245, overflowY: "auto" }}>
                    <Table size="sm" hover>
                      <thead>
                        <tr>
                          <th>Period</th>
                          <th>Inv</th>
                          <th>Taxable</th>
                          <th>Total GST</th>
                        </tr>
                      </thead>
                      <tbody>
                        {[...chartRows].reverse().map((row) => (
                          <tr key={row.period}>
                            <td>{reportView === "monthly" ? monthLabel(row.period) : row.period}</td>
                            <td>{row.invoices}</td>
                            <td>{inrExact(row.taxable_amount)}</td>
                            <td className="fw-semibold">{inrExact(row.total_gst)}</td>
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
              <h6 className="mb-0">Invoice-wise Sales GST Register</h6>
              <span className="small text-muted">Showing {data.items?.length || 0} invoices</span>
            </div>
            {!data.items?.length ? (
              <Empty text="No sales invoices match these filters." />
            ) : (
              <div className="table-responsive">
                <Table hover size="sm" className="align-middle">
                  <thead>
                    <tr>
                      <th>Invoice #</th>
                      <th>Date</th>
                      <th>Customer (State)</th>
                      <th>Product</th>
                      <th>Taxable</th>
                      <th>Rate</th>
                      <th>CGST</th>
                      <th>SGST</th>
                      <th>IGST</th>
                      <th>Total GST</th>
                      <th>Invoice Amt</th>
                      <th>Status</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.items.map((row) => {
                      const isCancelled = row.status === "cancelled";
                      return (
                        <tr key={row.id} style={{ opacity: isCancelled ? 0.55 : 1 }}>
                          <td className="fw-semibold">{row.invoice_number}</td>
                          <td>{fmtDate(row.sale_date)}</td>
                          <td>
                            <div>{row.company || row.customer}</div>
                            <small className="text-muted">
                              {row.customer_state} · {row.supply_type === "intra" ? "Intra" : "Inter"}
                            </small>
                          </td>
                          <td>{row.product}</td>
                          <td>{inrExact(row.taxable_amount)}</td>
                          <td>{Number(row.gst_rate)}%</td>
                          <td>{inrExact(row.cgst_amount)}</td>
                          <td>{inrExact(row.sgst_amount)}</td>
                          <td>{inrExact(row.igst_amount)}</td>
                          <td className="fw-semibold">{inrExact(row.total_gst)}</td>
                          <td className="fw-bold">{inrExact(row.amount)}</td>
                          <td>
                            <span className={`badge-soft ${isCancelled ? "b-overdue" : "b-paid"}`}>
                              {isCancelled ? "Cancelled" : "Active"}
                            </span>
                          </td>
                          <td>
                            <Button
                              size="sm"
                              variant={isCancelled ? "outline-success" : "outline-danger"}
                              onClick={() => setTargetSale(row)}
                              title={isCancelled ? "Restore invoice" : "Cancel invoice"}
                            >
                              {isCancelled ? <FiRotateCcw size={13} /> : <FiSlash size={13} />}
                            </Button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </Table>
              </div>
            )}
          </div>
        </>
      )}

      <Confirm
        show={!!targetSale}
        title={targetSale?.status === "cancelled" ? "Restore Sales Invoice?" : "Cancel Sales Invoice?"}
        body={
          targetSale?.status === "cancelled"
            ? `Restore ${targetSale?.invoice_number} back to active GST summaries?`
            : `Cancel ${targetSale?.invoice_number}? Cancelled invoices are excluded from CGST/SGST/IGST sales totals.`
        }
        yes={targetSale?.status === "cancelled" ? "Restore" : "Cancel Invoice"}
        onYes={toggleSaleStatus}
        onNo={() => setTargetSale(null)}
      />
    </>
  );
}
