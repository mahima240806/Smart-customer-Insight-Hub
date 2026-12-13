import { useEffect, useState } from "react";
import { useParams, Link } from "react-router-dom";
import { toast } from "react-toastify";
import api from "../api";
import { Loader, Badge, Empty, Kpi } from "../components/ui";
import { inr, fmtDate, PALETTE } from "../utils";
import { FaRupeeSign, FaRegGem } from "react-icons/fa";
import { FiAlertTriangle, FiCalendar } from "react-icons/fi";

export default function CustomerProfile() {
  const { id } = useParams(); const [d, setD] = useState(null); const [failed, setFailed] = useState(false);
  const [it, setIt] = useState({ type: "call", notes: "" });
  const load = () => { setFailed(false); api.get(`/customers/${id}`).then((r) => setD(r.data)).catch(() => setFailed(true)); };
  useEffect(() => { load(); }, [id]);
  const addInteraction = async () => {
    if (!it.notes.trim()) return toast.warn("Add a note about the interaction.");
    try { await api.post(`/customers/${id}/interactions`, it); toast.success("Interaction added"); setIt({ type: "call", notes: "" }); load(); } catch {}
  };
  if (failed) return <Empty text="Could not load customer profile." action={<Link to="/customers" className="btn btn-primary btn-sm">Back to customers</Link>} />;
  if (!d) return <Loader />;
  const c = d.customer;
  return <>
    <Link to="/customers" className="small">Back to customers</Link>
    <div className="welcome mt-2"><div><h2>{c.name}</h2><div className="text-muted">{c.company} · {c.city} · {c.email} · {c.phone}</div></div>
      <div className="d-flex gap-2"><span className="badge-soft b-pending">{c.segment}</span><Badge v={c.status} /></div></div>
    <div className="row g-3 mb-3">
      <div className="col-6 col-lg-3"><Kpi icon={<FaRupeeSign />} label="Total spent" value={inr(d.total_spent)} color={PALETTE.green} /></div>
      <div className="col-6 col-lg-3"><Kpi icon={<FiCalendar />} label="Last purchase" value={fmtDate(d.last_purchase)} color={PALETTE.blue} /></div>
      <div className="col-6 col-lg-3"><Kpi icon={<FiAlertTriangle />} label="Churn risk" value={`${Math.round(c.churn_risk * 100)}%`} color={c.churn_risk >= .6 ? PALETTE.red : PALETTE.amber} /></div>
      <div className="col-6 col-lg-3"><Kpi icon={<FaRegGem />} label="Predicted 12-month value" value={inr(c.predicted_clv)} color={PALETTE.violet} /></div>
    </div>
    <div className="row g-3">
      <div className="col-lg-7"><div className="panel"><h6>Purchase history</h6>
        {d.purchases.length ? <div className="table-responsive" style={{ maxHeight: 420 }}><table className="table">
          <thead><tr><th>Date</th><th>Product</th><th>Qty</th><th>Amount</th></tr></thead>
          <tbody>{d.purchases.map((p) => <tr key={p.id}><td>{fmtDate(p.sale_date)}</td><td>{p.product}</td><td>{p.quantity}</td><td>{inr(p.amount)}</td></tr>)}</tbody></table></div>
          : <Empty text="No purchases yet." />}</div></div>
      <div className="col-lg-5"><div className="panel"><h6>Interaction history</h6>
        <div className="d-flex gap-2 mb-3">
          <select className="form-select w-auto" value={it.type} onChange={(e) => setIt({ ...it, type: e.target.value })}>
            {["call", "email", "meeting", "whatsapp", "visit"].map((t) => <option key={t}>{t}</option>)}</select>
          <input className="form-control" placeholder="What was discussed?" value={it.notes} onChange={(e) => setIt({ ...it, notes: e.target.value })} />
          <button className="btn btn-primary" onClick={addInteraction}>Add</button></div>
        <div className="timeline" style={{ maxHeight: 340, overflowY: "auto" }}>
          {d.interactions.length ? d.interactions.map((i) => <div key={i.id}><strong className="text-capitalize">{i.type}</strong>
            <span className="small text-muted ms-2">{fmtDate(i.interaction_date)}</span><div className="small">{i.notes}</div></div>) : <Empty text="No interactions logged." />}
        </div></div></div>
      <div className="col-12"><div className="panel"><h6>Feedback</h6>
        {d.feedback.length ? d.feedback.map((f) => <div key={f.id} className="d-flex justify-content-between border-bottom py-2">
          <span>{f.message} <span className="text-muted small">({f.rating}/5)</span></span><span className="d-flex gap-2"><Badge v={f.sentiment} /><Badge v={f.status} /></span></div>)
          : <Empty text="No feedback from this customer." />}</div></div>
    </div>
  </>;
}
