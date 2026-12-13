import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Doughnut, Bar, Line } from "react-chartjs-2";
import { Modal, Button } from "react-bootstrap";
import { toast } from "react-toastify";
import { FiPlus } from "react-icons/fi";
import api from "../api";
import { Loader, Badge, Empty, PageHead } from "../components/ui";
import { fmtDate, PALETTE, SENT_COLORS, monthLabel } from "../utils";

export default function Feedback() {
  const [ins, setIns] = useState(null); const [list, setList] = useState([]); const [filter, setFilter] = useState("");
  const [show, setShow] = useState(false); const [f, setF] = useState({ customer_id: "", message: "", rating: 5 });
  const [cq, setCq] = useState(""); const [custs, setCusts] = useState([]);
  const [failed, setFailed] = useState(false); const [busy, setBusy] = useState(false);
  const load = () => {
    setFailed(false);
    Promise.all([
      api.get("/feedback/insights").then((r) => setIns(r.data)),
      api.get("/feedback", { params: { sentiment: filter } }).then((r) => setList(r.data)),
    ]).catch(() => setFailed(true));
  };
  useEffect(load, [filter]);
  useEffect(() => { if (cq.length > 1) api.get("/customers", { params: { search: cq, per_page: 8 } }).then((r) => setCusts(r.data.items)).catch(() => {}); }, [cq]);
  const save = async () => {
    if (!f.customer_id || !f.message.trim()) return toast.warn("Choose a customer and write the feedback.");
    setBusy(true);
    try {
      const r = await api.post("/feedback", f); toast.success(r.message); setShow(false); setF({ customer_id: "", message: "", rating: 5 }); setCq(""); load();
    } catch {} finally { setBusy(false); }
  };
  const resolve = async (id) => { try { await api.put(`/feedback/${id}/resolve`); toast.success("Resolved"); load(); } catch {} };
  if (failed) return <Empty text="Could not load feedback analysis." action={<Button size="sm" onClick={load}>Retry</Button>} />;
  if (!ins) return <Loader />;
  const s = ins.sentiment;
  return <>
    <PageHead title="Feedback analysis" sub={`${ins.open_complaints} open complaints`}><Button onClick={() => setShow(true)}><FiPlus /> Add feedback</Button></PageHead>
    <div className="row g-3 mb-3">
      <div className="col-lg-3"><div className="panel"><h6>Sentiment (VADER)</h6>
        <Doughnut data={{ labels: Object.keys(s), datasets: [{ data: Object.values(s), backgroundColor: Object.keys(s).map((k) => SENT_COLORS[k]), borderWidth: 0 }] }} options={{ cutout: "65%", plugins: { legend: { position: "bottom" } } }} /></div></div>
      <div className="col-lg-5"><div className="panel"><h6>Repeated complaint themes</h6>
        <Bar data={{ labels: Object.keys(ins.themes), datasets: [{ data: Object.values(ins.themes), backgroundColor: PALETTE.blue, borderRadius: 8 }] }} options={{ indexAxis: "y", plugins: { legend: { display: false } } }} /></div></div>
      <div className="col-lg-4"><div className="panel"><h6>Average rating by month</h6>
        <Line data={{ labels: ins.rating_trend.map((r) => monthLabel(r.month)), datasets: [{ data: ins.rating_trend.map((r) => r.rating), borderColor: PALETTE.violet, tension: .3 }] }} options={{ plugins: { legend: { display: false } }, scales: { y: { min: 1, max: 5 } } }} /></div></div>
    </div>
    <div className="row g-3">
      <div className="col-lg-4"><div className="panel"><h6>Customers with repeated complaints</h6>
        {ins.repeat_complainers.length ? <table className="table"><tbody>{ins.repeat_complainers.map((c) => <tr key={c.id}><td><Link to={`/customers/${c.id}`}>{c.name}</Link></td>
          <td className="text-end"><span className="badge-soft b-negative">{c.count} complaints</span></td></tr>)}</tbody></table> : <Empty text="No repeated complaints." />}</div></div>
      <div className="col-lg-8"><div className="panel">
        <div className="d-flex justify-content-between"><h6>All feedback</h6>
          <select className="form-select form-select-sm w-auto" value={filter} onChange={(e) => setFilter(e.target.value)}>
            <option value="">All sentiment</option><option value="positive">Positive</option><option value="neutral">Neutral</option><option value="negative">Negative</option></select></div>
        <div className="table-responsive" style={{ maxHeight: 480 }}><table className="table align-middle"><thead><tr><th>Customer</th><th>Feedback</th><th>Theme</th><th>Sentiment</th><th>Date</th><th></th></tr></thead>
          <tbody>{list.map((x) => <tr key={x.id}><td>{x.customer}</td><td className="small">{x.message} <span className="text-muted">({x.rating}/5)</span></td>
            <td className="small">{x.is_complaint ? x.theme : "-"}</td><td><Badge v={x.sentiment} /></td><td className="small">{fmtDate(x.created_at)}</td>
            <td>{x.is_complaint && x.status === "open" ? <Button size="sm" variant="outline-success" onClick={() => resolve(x.id)}>Resolve</Button> : <Badge v={x.status} />}</td></tr>)}</tbody></table></div>
      </div></div>
    </div>
    <Modal show={show} onHide={() => setShow(false)} centered>
      <Modal.Header closeButton><Modal.Title>Add feedback</Modal.Title></Modal.Header>
      <Modal.Body>
        <label className="form-label small">Customer</label>
        <input className="form-control mb-1" placeholder="Type a name to search" value={cq} onChange={(e) => { setCq(e.target.value); setF({ ...f, customer_id: "" }); }} />
        {cq.length > 1 && !f.customer_id && <div className="border rounded mb-2">{custs.map((c) => <div key={c.id} role="button" className="px-2 py-1 small" onClick={() => { setF({ ...f, customer_id: c.id }); setCq(c.name); }}>{c.name} · {c.city}</div>)}</div>}
        <label className="form-label small mt-2">Feedback</label>
        <textarea className="form-control mb-2" rows={3} value={f.message} onChange={(e) => setF({ ...f, message: e.target.value })} />
        <label className="form-label small">Rating</label>
        <select className="form-select" value={f.rating} onChange={(e) => setF({ ...f, rating: +e.target.value })}>{[5, 4, 3, 2, 1].map((r) => <option key={r} value={r}>{r} / 5</option>)}</select>
        <div className="small text-muted mt-2">Sentiment is detected automatically when you save.</div>
      </Modal.Body>
      <Modal.Footer><Button variant="light" onClick={() => setShow(false)}>Cancel</Button><Button disabled={busy} onClick={save}>{busy ? "Saving…" : "Save feedback"}</Button></Modal.Footer>
    </Modal>
  </>;
}
