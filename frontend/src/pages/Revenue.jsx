import { useEffect, useState } from "react";
import { Bar } from "react-chartjs-2";
import { Tabs, Tab, Modal, Button } from "react-bootstrap";
import { toast } from "react-toastify";
import { FiPlus } from "react-icons/fi";
import { FaRupeeSign } from "react-icons/fa";
import { FiCalendar, FiClock } from "react-icons/fi";
import api from "../api";
import { Loader, Badge, Empty, Kpi, Change, PageHead } from "../components/ui";
import { inr, inrShort, fmtDate, PALETTE, monthLabel } from "../utils";

const TN_CITIES = new Set(["coimbatore", "chennai", "hosur", "madurai", "tiruppur", "salem", "trichy", "erode", "vellore", "tamil nadu"]);
const inr2 = (v) => "₹" + Number(v || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export default function Revenue() {
  const [sum, setSum] = useState(null); const [pending, setPending] = useState([]); const [tx, setTx] = useState([]);
  const [range, setRange] = useState({ from: "", to: "" });
  const [show, setShow] = useState(false); const [products, setProducts] = useState([]); const [custs, setCusts] = useState([]);
  const [gstRates, setGstRates] = useState([]); const [selCust, setSelCust] = useState(null);
  const [f, setF] = useState({ customer_id: "", product_id: "", quantity: 1, amount_paid: "", method: "UPI", gst_rate: 18, supply_type: "intra", tax_mode: "exclusive" }); const [cq, setCq] = useState("");
  const [failed, setFailed] = useState(false); const [busy, setBusy] = useState(false);
  const load = () => {
    setFailed(false);
    Promise.all([
      api.get("/revenue/summary", { params: range }).then((r) => setSum(r.data)),
      api.get("/payments/pending").then((r) => setPending(r.data)),
      api.get("/transactions", { params: { limit: 100 } }).then((r) => setTx(r.data)),
    ]).catch(() => setFailed(true));
  };
  useEffect(load, [range]);
  useEffect(() => {
    if (!show) return;
    if (!products.length) api.get("/products").then((r) => setProducts(r.data)).catch(() => {});
    if (!gstRates.length) api.get("/gst/rates").then((r) => setGstRates(r.data?.rates || [])).catch(() => {});
  }, [show]);
  useEffect(() => { if (cq.length > 1) api.get("/customers", { params: { search: cq, per_page: 8 } }).then((r) => setCusts(r.data.items)).catch(() => {}); }, [cq]);
  const prod = products.find((p) => p.id === +f.product_id);
  const baseAmt = prod ? Number(prod.price) * f.quantity : 0;
  const gRate = Number(f.gst_rate || 0);
  const taxableAmt = f.tax_mode === "inclusive" ? +(baseAmt * 100 / (100 + gRate)).toFixed(2) : +baseAmt.toFixed(2);
  const totalGst = f.tax_mode === "inclusive" ? +(baseAmt - taxableAmt).toFixed(2) : +(taxableAmt * gRate / 100).toFixed(2);
  const total = f.tax_mode === "inclusive" ? +baseAmt.toFixed(2) : +(taxableAmt + totalGst).toFixed(2);
  const cgstAmt = f.supply_type === "intra" ? +(totalGst / 2).toFixed(2) : 0;
  const sgstAmt = f.supply_type === "intra" ? +(totalGst - cgstAmt).toFixed(2) : 0;
  const igstAmt = f.supply_type === "inter" ? totalGst : 0;
  const saveSale = async () => {
    if (!f.customer_id || !f.product_id) return toast.warn("Choose a customer and a product.");
    const paid = f.amount_paid === "" ? total : +f.amount_paid;
    if (Number.isNaN(paid) || paid < 0 || paid > total) return toast.warn("Paid amount must be between 0 and total.");
    setBusy(true);
    try {
      const r = await api.post("/sales", { ...f, customer_state: selCust?.city || undefined, amount_paid: paid });
      toast.success(`${r.message} (${r.data?.invoice_number || "GST saved"})`); setShow(false);
      setF({ customer_id: "", product_id: "", quantity: 1, amount_paid: "", method: "UPI", gst_rate: 18, supply_type: "intra", tax_mode: "exclusive" });
      setCq(""); setSelCust(null); load();
    } catch {} finally { setBusy(false); }
  };
  const markPaid = async (id) => { try { await api.put(`/payments/${id}/paid`); toast.success("Marked as paid"); load(); } catch {} };
  if (failed) return <Empty text="Could not load revenue data. Check that the backend is running." action={<Button size="sm" onClick={load}>Retry</Button>} />;
  if (!sum) return <Loader />;
  const last = sum.monthly.at(-1) || {}; const pendTotal = pending.reduce((a, p) => a + p.due_amount, 0);
  const bar = { labels: sum.monthly.map((m) => monthLabel(m.month)), datasets: [{ label: "Monthly income", data: sum.monthly.map((m) => m.revenue), backgroundColor: PALETTE.gold, borderRadius: 8 }] };
  return <>
    <PageHead title="Revenue management" sub="Sales, payments and monthly income">
      <input type="date" className="form-control" value={range.from} onChange={(e) => setRange({ ...range, from: e.target.value })} aria-label="From date" />
      <input type="date" className="form-control" value={range.to} onChange={(e) => setRange({ ...range, to: e.target.value })} aria-label="To date" />
      <Button onClick={() => setShow(true)} className="text-nowrap"><FiPlus /> Record sale</Button>
    </PageHead>
    <div className="row g-3 mb-3">
      <div className="col-md-4"><Kpi icon={<FaRupeeSign />} label={range.from || range.to ? "Revenue in range" : "Total revenue"} value={inrShort(sum.total)} color={PALETTE.green} /></div>
      <div className="col-md-4"><Kpi icon={<FiCalendar />} label="This month" value={inrShort(last.revenue)} change={last.change} color={PALETTE.violet} /></div>
      <div className="col-md-4"><Kpi icon={<FiClock />} label={`Pending (${pending.length} payments)`} value={inr(pendTotal)} color={PALETTE.amber} /></div>
    </div>
    <div className="panel">
      <Tabs defaultActiveKey="monthly" className="mb-3">
        <Tab eventKey="monthly" title="Monthly income">
          <Bar data={bar} options={{ plugins: { legend: { display: false } }, scales: { y: { ticks: { callback: (v) => inrShort(v) } } } }} height={90} />
          <div className="row g-3 mt-2">
            <div className="col-md-6"><h6>Top products</h6><table className="table"><tbody>{sum.by_product.map((p) => <tr key={p.name}><td>{p.name}</td><td className="text-end">{inr(p.revenue)}</td></tr>)}</tbody></table></div>
            <div className="col-md-6"><h6>Top customers</h6><table className="table"><tbody>{sum.top_customers.map((c) => <tr key={c.id}><td>{c.name}</td><td className="text-end">{inr(c.revenue)}</td></tr>)}</tbody></table></div>
          </div>
          <h6 className="mt-2">Month by month</h6>
          <table className="table"><thead><tr><th>Month</th><th>Income</th><th>Change</th></tr></thead>
            <tbody>{[...sum.monthly].reverse().map((m) => <tr key={m.month}><td>{monthLabel(m.month)}</td><td>{inr(m.revenue)}</td><td><Change v={m.change} /></td></tr>)}</tbody></table>
        </Tab>
        <Tab eventKey="pending" title={`Pending payments (${pending.length})`}>
          {pending.length ? <div className="table-responsive"><table className="table align-middle">
            <thead><tr><th>Customer</th><th>Due amount</th><th>Due date</th><th>Days overdue</th><th>Status</th><th></th></tr></thead>
            <tbody>{pending.map((p) => <tr key={p.id}><td>{p.customer}</td><td>{inr(p.due_amount)}</td><td>{fmtDate(p.due_date)}</td>
              <td className={p.days_overdue ? "text-danger fw-bold" : ""}>{p.days_overdue}</td><td><Badge v={p.status} /></td>
              <td><Button size="sm" variant="outline-success" onClick={() => markPaid(p.id)}>Mark as paid</Button></td></tr>)}</tbody></table></div>
            : <Empty text="All payments are collected." />}
        </Tab>
        <Tab eventKey="tx" title="Transactions">
          <div className="table-responsive"><table className="table"><thead><tr><th>Date</th><th>Customer</th><th>Qty</th><th>Amount</th><th>Status</th></tr></thead>
            <tbody>{tx.map((t) => <tr key={t.id}><td>{fmtDate(t.sale_date)}</td><td>{t.customer}</td><td>{t.quantity}</td><td>{inr(t.amount)}</td><td><Badge v={t.status} /></td></tr>)}</tbody></table></div>
        </Tab>
      </Tabs>
    </div>
    <Modal show={show} onHide={() => setShow(false)} centered>
      <Modal.Header closeButton><Modal.Title>Record sale</Modal.Title></Modal.Header>
      <Modal.Body>
        <label className="form-label small">Customer</label>
        <input className="form-control mb-1" placeholder="Type a name to search" value={cq} onChange={(e) => { setCq(e.target.value); setF({ ...f, customer_id: "" }); setSelCust(null); }} />
        {cq.length > 1 && !f.customer_id && <div className="border rounded mb-2">{custs.map((c) =>
          <div key={c.id} role="button" className="px-2 py-1 small" onClick={() => {
            const st = TN_CITIES.has((c.city || "").trim().toLowerCase()) ? "intra" : "inter";
            setF({ ...f, customer_id: c.id, supply_type: st }); setSelCust(c); setCq(c.name);
          }}>{c.name} · {c.city}</div>)}</div>}
        <label className="form-label small mt-2">Product</label>
        <select className="form-select mb-2" value={f.product_id} onChange={(e) => setF({ ...f, product_id: e.target.value })}>
          <option value="">Choose a product</option>{products.map((p) => <option key={p.id} value={p.id}>{p.name} ({inr(p.price)} · Stock: {p.stock_qty ?? 0} {p.unit || "pcs"})</option>)}</select>
        {prod && f.quantity > (prod.stock_qty ?? 0) && (
          <div className="alert alert-danger py-1 px-2 small mb-2">
            Insufficient stock: only {prod.stock_qty ?? 0} {prod.unit || "pcs"} available in inventory.
          </div>
        )}
        <div className="row g-2"><div className="col"><label className="form-label small">Quantity</label>
          <input type="number" min="1" className="form-control" value={f.quantity} onChange={(e) => setF({ ...f, quantity: Math.max(1, +e.target.value) })} /></div>
          <div className="col"><label className="form-label small">Payment method</label>
          <select className="form-select" value={f.method} onChange={(e) => setF({ ...f, method: e.target.value })}>{["UPI", "Card", "Cash", "Bank"].map((m) => <option key={m}>{m}</option>)}</select></div></div>
        <div className="row g-2 mt-1">
          <div className="col-4"><label className="form-label small">GST Rate</label>
            <select className="form-select" value={f.gst_rate} onChange={(e) => setF({ ...f, gst_rate: +e.target.value })}>
              {(gstRates.length ? gstRates : [0, 5, 12, 18, 28].map((r) => ({ id: r, rate: r }))).map((r) => <option key={r.id} value={r.rate}>{Number(r.rate)}%</option>)}
            </select></div>
          <div className="col-4"><label className="form-label small">Supply Type</label>
            <select className="form-select" value={f.supply_type} onChange={(e) => setF({ ...f, supply_type: e.target.value })}>
              <option value="intra">Intra (TN)</option><option value="inter">Inter-State</option>
            </select></div>
          <div className="col-4"><label className="form-label small">Tax Mode</label>
            <select className="form-select" value={f.tax_mode} onChange={(e) => setF({ ...f, tax_mode: e.target.value })}>
              <option value="exclusive">Exclusive</option><option value="inclusive">Inclusive</option>
            </select></div>
        </div>
        <label className="form-label small mt-2">Amount paid now (leave empty if fully paid)</label>
        <input type="number" className="form-control" value={f.amount_paid} placeholder={total ? String(total) : ""} onChange={(e) => setF({ ...f, amount_paid: e.target.value })} />
        <div className="mt-3 p-2 rounded small" style={{ background: "rgba(255,107,43,0.08)" }}>
          <div>Taxable: <strong>{inr2(taxableAmt)}</strong> · {f.supply_type === "intra" ? `CGST ${inr2(cgstAmt)} + SGST ${inr2(sgstAmt)}` : `IGST ${inr2(igstAmt)}`}</div>
          <div className="fw-bold mt-1">Invoice Total (incl. GST {inr2(totalGst)}): {inr2(total)}</div>
        </div>
      </Modal.Body>
      <Modal.Footer><Button variant="light" onClick={() => setShow(false)}>Cancel</Button><Button disabled={busy} onClick={saveSale}>{busy ? "Saving…" : "Record sale"}</Button></Modal.Footer>
    </Modal>
  </>;
}
