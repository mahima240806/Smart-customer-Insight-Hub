import { useEffect, useState } from "react";
import { Line } from "react-chartjs-2";
import api from "../api";
import { Loader, Empty, PageHead } from "../components/ui";
import { inr, inrShort, fmtDate, PALETTE } from "../utils";

export default function Anomalies() {
  const [d, setD] = useState(null); const [failed, setFailed] = useState(false);
  const load = () => { setFailed(false); api.get("/anomalies").then((r) => setD(r.data)).catch(() => setFailed(true)); };
  useEffect(load, []);
  if (failed) return <Empty text="Could not load anomaly detection." action={<button className="btn btn-primary btn-sm" onClick={load}>Retry</button>} />;
  if (!d) return <Loader />;
  const flagged = new Set(d.anomalies.map((a) => a.date));
  const chart = { labels: d.series.map((s) => s.date),
    datasets: [{ label: "Daily revenue", data: d.series.map((s) => s.revenue), borderColor: PALETTE.lavender, borderWidth: 1.5, tension: .2,
      pointRadius: d.series.map((s) => (flagged.has(s.date) ? 6 : 0)), pointBackgroundColor: "#1C1C21" }] };
  return <>
    <PageHead title="Business anomaly detection" sub="Isolation Forest on daily revenue and order count over the last 12 months" />
    <div className="panel mb-3" style={{ height: "auto" }}><h6>Daily revenue (charcoal points are unusual days)</h6>
      <Line data={chart} height={80} options={{ plugins: { legend: { display: false } }, scales: { x: { ticks: { maxTicksLimit: 12 } }, y: { ticks: { callback: (v) => inrShort(v) } } } }} /></div>
    <div className="panel"><h6>{d.anomalies.length} unusual days found</h6>
      {d.anomalies.length ? <div className="table-responsive"><table className="table"><thead><tr><th>Date</th><th>Type</th><th>Actual</th><th>Expected (30-day avg)</th><th>Orders</th><th>Explanation</th></tr></thead>
        <tbody>{[...d.anomalies].reverse().map((a) => <tr key={a.date}><td>{fmtDate(a.date)}</td>
          <td><span className={`badge-soft b-${a.type === "spike" ? "paid" : "overdue"}`}>{a.type === "spike" ? "Spike" : "Drop"}</span></td>
          <td>{inr(a.revenue)}</td><td>{inr(a.expected)}</td><td>{a.orders}</td><td className="small">{a.description}</td></tr>)}</tbody></table></div>
        : <Empty text="No unusual activity found." />}</div>
  </>;
}
