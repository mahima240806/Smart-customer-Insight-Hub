import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Doughnut, Bar } from "react-chartjs-2";
import { Button, Spinner } from "react-bootstrap";
import { toast } from "react-toastify";
import api from "../api";
import { useAuth } from "../AuthContext";
import { Loader, Empty, PageHead } from "../components/ui";
import { inr, PALETTE, SEG_COLORS } from "../utils";

const pct = (v) => (v == null ? "-" : `${(v * 100).toFixed(1)}%`);
const barOf = (obj, color, money) => ({ data: { labels: Object.keys(obj), datasets: [{ data: Object.values(obj), backgroundColor: color, borderRadius: 6 }] },
  options: { plugins: { legend: { display: false } }, scales: money ? { y: { ticks: { callback: (v) => inr(v) } } } : {} } });

export default function AICustomers() {
  const { isAdmin } = useAuth();
  const [churn, setChurn] = useState(null); const [seg, setSeg] = useState([]); const [beh, setBeh] = useState(null);
  const [busy, setBusy] = useState(false); const [failed, setFailed] = useState(false);
  const load = () => {
    setFailed(false);
    Promise.all([
      api.get("/ai-customers/churn").then((r) => setChurn(r.data)),
      api.get("/ai-customers/segments").then((r) => setSeg(r.data)),
      api.get("/ai-customers/behaviour").then((r) => setBeh(r.data)),
    ]).catch(() => setFailed(true));
  };
  useEffect(load, []);
  const retrain = async () => { setBusy(true); try { await api.post("/ai-customers/retrain"); toast.success("Models retrained"); load(); } catch {} finally { setBusy(false); } };
  if (failed) return <Empty text="Could not load AI customer analysis." action={<Button size="sm" onClick={load}>Retry</Button>} />;
  if (!churn || !beh) return <Loader />;
  const m = churn.metrics || {};
  const days = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
  const wk = Object.fromEntries(days.map((d) => [d.slice(0, 3), beh.by_weekday[d] || 0]));
  const b1 = barOf(beh.top_products, PALETTE.blue), b2 = barOf(beh.by_category, PALETTE.violet, true), b3 = barOf(wk, PALETTE.amber);
  return <>
    <PageHead title="AI customer analysis" sub="Churn prediction, segmentation and purchase behaviour">
      {isAdmin && <Button onClick={retrain} disabled={busy}>{busy ? <><Spinner size="sm" /> Retraining…</> : "Retrain models"}</Button>}
    </PageHead>
    <div className="row g-3 mb-3">
      <div className="col-lg-4"><div className="panel"><h6>Churn model (Random Forest)</h6>
        {churn.metrics ? <table className="table mb-2"><tbody>{[["Accuracy", m.accuracy], ["Precision", m.precision], ["Recall", m.recall], ["F1 score", m.f1]].map(([k, v]) =>
          <tr key={k}><td>{k}</td><td className="text-end fw-bold">{pct(v)}</td></tr>)}</tbody></table> : <Empty text="Model not trained yet. Run seed.py or retrain." />}
        <div className="insight"><strong>{churn.high_risk_count}</strong> customers have a churn risk of 60% or more.</div>
      </div></div>
      <div className="col-lg-4"><div className="panel"><h6>Segments (K-Means on RFM)</h6>
        <Doughnut data={{ labels: seg.map((s) => s.segment), datasets: [{ data: seg.map((s) => s.count), backgroundColor: seg.map((s) => SEG_COLORS[s.segment] || PALETTE.slate), borderWidth: 0 }] }} options={{ cutout: "65%", plugins: { legend: { position: "bottom" } } }} />
      </div></div>
      <div className="col-lg-4"><div className="panel"><h6>Segment value</h6>
        <table className="table"><thead><tr><th>Segment</th><th>Customers</th><th>Avg CLV</th></tr></thead>
          <tbody>{seg.map((s) => <tr key={s.segment}><td>{s.segment}</td><td>{s.count}</td><td>{inr(s.avg_clv)}</td></tr>)}</tbody></table>
        <div className="small text-muted">Average basket {inr(beh.avg_basket)} · {beh.avg_purchases_per_customer} purchases per customer</div>
      </div></div>
    </div>
    <div className="row g-3 mb-3">
      <div className="col-lg-4"><div className="panel"><h6>Top products by orders</h6><Bar {...b1} /></div></div>
      <div className="col-lg-4"><div className="panel"><h6>Revenue by category</h6><Bar {...b2} /></div></div>
      <div className="col-lg-4"><div className="panel"><h6>Orders by weekday</h6><Bar {...b3} /></div></div>
    </div>
    <div className="panel"><h6>Customers most likely to leave</h6>
      <div className="table-responsive"><table className="table align-middle"><thead><tr><th>Customer</th><th>City</th><th>Segment</th><th>Churn risk</th><th>Predicted CLV</th></tr></thead>
        <tbody>{churn.at_risk.map((c) => <tr key={c.id}><td><Link to={`/customers/${c.id}`}>{c.name}</Link></td><td>{c.city}</td><td>{c.segment}</td>
          <td style={{ minWidth: 160 }}><div className="progress" style={{ height: 8 }}><div className="progress-bar bg-danger" style={{ width: `${c.churn_risk * 100}%` }} /></div><small>{pct(c.churn_risk)}</small></td>
          <td>{inr(c.predicted_clv)}</td></tr>)}</tbody></table></div></div>
  </>;
}
