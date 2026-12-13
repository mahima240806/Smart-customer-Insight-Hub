import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Bar } from "react-chartjs-2";
import api from "../api";
import { Loader, Empty, Kpi, PageHead } from "../components/ui";
import { inr, PALETTE } from "../utils";
import { FaRegGem } from "react-icons/fa";
import { FiTarget, FiActivity } from "react-icons/fi";

export default function CLV() {
  const [d, setD] = useState(null); const [failed, setFailed] = useState(false);
  const load = () => { setFailed(false); api.get("/clv").then((r) => setD(r.data)).catch(() => setFailed(true)); };
  useEffect(load, []);
  if (failed) return <Empty text="Could not load CLV predictions." action={<button className="btn btn-primary btn-sm" onClick={load}>Retry</button>} />;
  if (!d) return <Loader />;
  const m = d.metrics || {};
  return <>
    <PageHead title="Customer lifetime value" sub="Gradient Boosting prediction of each customer’s spend over the next 12 months" />
    <div className="row g-3 mb-3">
      <div className="col-md-4"><Kpi icon={<FaRegGem />} label="Average predicted CLV" value={inr(d.average)} color={PALETTE.blue} /></div>
      <div className="col-md-4"><Kpi icon={<FiTarget />} label="Model R² score" value={m.r2 != null ? m.r2.toFixed(3) : "-"} color={PALETTE.violet} /></div>
      <div className="col-md-4"><Kpi icon={<FiActivity />} label="Mean absolute error" value={m.mae != null ? inr(m.mae) : "-"} color={PALETTE.amber} /></div>
    </div>
    <div className="row g-3">
      <div className="col-lg-6"><div className="panel"><h6>How predicted CLV is spread</h6>
        <Bar data={{ labels: d.distribution.map((x) => x.range), datasets: [{ data: d.distribution.map((x) => x.count), backgroundColor: PALETTE.blue, borderRadius: 8 }] }}
          options={{ plugins: { legend: { display: false } }, scales: { x: { ticks: { maxRotation: 45, font: { size: 10 } } } } }} /></div></div>
      <div className="col-lg-6"><div className="panel"><h6>Top 10 customers by predicted value</h6>
        <table className="table align-middle"><thead><tr><th>Customer</th><th>Segment</th><th>Predicted CLV</th></tr></thead>
          <tbody>{d.top.map((c) => <tr key={c.id}><td><Link to={`/customers/${c.id}`}>{c.name}</Link></td><td>{c.segment}</td><td className="fw-bold">{inr(c.predicted_clv)}</td></tr>)}</tbody></table></div></div>
    </div>
  </>;
}
