import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Line, Doughnut } from "react-chartjs-2";
import { FiUsers, FiCalendar, FiShield, FiClock, FiMessageSquare, FiUserPlus, FiBarChart2, FiArrowUpRight } from "react-icons/fi";
import { FaRupeeSign, FaRobot } from "react-icons/fa";
import api from "../api";
import { useAuth } from "../AuthContext";
import { Kpi, Loader, Badge, Empty } from "../components/ui";
import { inr, inrShort, fmtDate, PALETTE, SEG_COLORS, SENT_COLORS, monthLabel } from "../utils";

const donut = (obj, colors) => ({ labels: Object.keys(obj), datasets: [{ data: Object.values(obj), backgroundColor: Object.keys(obj).map((k) => colors[k] || PALETTE.slate), borderWidth: 0 }] });
const donutOpts = { cutout: "68%", plugins: { legend: { position: "right" } } };

export default function Dashboard() {
  const { user } = useAuth(); const nav = useNavigate();
  const [d, setD] = useState(null); const [months, setMonths] = useState(6); const [failed, setFailed] = useState(false);
  const load = () => { setFailed(false); api.get("/dashboard", { params: { months } }).then((r) => setD(r.data)).catch(() => setFailed(true)); };
  useEffect(load, [months]);
  if (failed) return <Empty text="Could not load dashboard. Check that the backend is running." action={<button className="btn btn-primary btn-sm" onClick={load}>Retry</button>} />;
  if (!d) return <Loader />;
  const k = d.kpis;
  const line = {
    labels: d.revenue_chart.map((m) => monthLabel(m.month)),
    datasets: [
      { label: "Revenue", data: d.revenue_chart.map((m) => m.revenue), borderColor: PALETTE.gold, backgroundColor: "rgba(255,107,43,.14)", fill: true, tension: .35 },
      { label: "Previous period", data: d.previous_period.map((m) => m.revenue), borderColor: "#1C1C21", borderDash: [5, 5], tension: .35 },
    ],
  };
  const lineOpts = { plugins: { legend: { position: "top" } }, scales: { y: { ticks: { callback: (v) => inrShort(v) } } } };
  return <>
    <div className="welcome">
      <div><h2>Welcome back, {user?.name}!</h2><div className="text-muted">Here’s how your business is doing today.</div></div>
    </div>
    <div className="row g-3 mb-3">
      {[[<FiUsers />, "Total customers", k.total_customers.toLocaleString("en-IN"), null, PALETTE.blue],
        [<FaRupeeSign />, "Total revenue", inrShort(k.total_revenue), null, PALETTE.green],
        [<FiCalendar />, "This month", inrShort(k.monthly_revenue), k.revenue_growth, PALETTE.violet],
        [<FiShield />, "Retention rate", `${k.retention_rate}%`, null, PALETTE.lavender],
        [<FiClock />, "Pending payments", inr(k.pending_payments), null, PALETTE.amber],
        [<FiMessageSquare />, "Open complaints", k.pending_complaints, null, PALETTE.red]].map(([i, l, v, c, col]) =>
        <div className="col-6 col-lg-4 col-xxl-2" key={l}><Kpi icon={i} label={l} value={v} change={c} color={col} /></div>)}
    </div>
    <div className="row g-3 mb-3">
      <div className="col-lg-6"><div className="panel">
        <div className="d-flex justify-content-between"><h6>Revenue overview</h6>
          <select className="form-select form-select-sm w-auto" value={months} onChange={(e) => setMonths(+e.target.value)}>
            <option value={6}>Last 6 months</option><option value={12}>Last 12 months</option></select></div>
        <Line data={line} options={lineOpts} /></div></div>
      <div className="col-md-6 col-lg-3"><div className="panel"><h6>Customer segments</h6><Doughnut data={donut(k.segments, SEG_COLORS)} options={donutOpts} /></div></div>
      <div className="col-md-6 col-lg-3"><div className="panel"><h6>Feedback sentiment</h6><Doughnut data={donut(k.sentiment_pct, SENT_COLORS)} options={donutOpts} /></div></div>
    </div>
    <div className="row g-3">
      <div className="col-lg-5"><div className="panel">
        <div className="d-flex justify-content-between align-items-center mb-2"><h6 className="mb-0">Recent transactions</h6><Link to="/revenue" className="corner-pill" title="View all" aria-label="View all"><FiArrowUpRight size={15} /></Link></div>
        <table className="table align-middle mb-0"><thead><tr><th>Customer</th><th>Amount</th><th>Status</th><th>Date</th></tr></thead>
          <tbody>{d.recent_transactions.map((t) => <tr key={t.id}><td>{t.customer}</td><td>{inr(t.amount)}</td><td><Badge v={t.status} /></td><td>{fmtDate(t.sale_date)}</td></tr>)}</tbody></table>
      </div></div>
      <div className="col-lg-4"><div className="panel panel-accent">
        <div className="d-flex justify-content-between align-items-center mb-2"><h6 className="mb-0">AI business insights</h6><Link to="/bi" className="corner-pill" title="Full report" aria-label="Full report"><FiArrowUpRight size={15} /></Link></div>
        <div className="insight mb-3"><strong>{k.revenue_growth >= 0 ? "Revenue is growing" : "Revenue dipped this month"}</strong>
          <div className="small">This month is {k.revenue_growth >= 0 ? "up" : "down"} {Math.abs(k.revenue_growth)}% on last month. {k.high_risk_customers} customers are at high risk of leaving.</div></div>
        <div className="small fw-bold mb-1">Top recommendations</div>
        <ul className="small ps-3 mb-3">{d.recommendations.map((r) => <li key={r}>{r}</li>)}</ul>
        <div className="small fw-bold mb-1">Follow-ups due</div>
        {d.followups.length ? d.followups.map((f) => <div key={f.id} className="small d-flex justify-content-between border-bottom py-1">
          <span>{f.customer}: {f.reason}</span><span className="text-muted">{fmtDate(f.due_date)}</span></div>) : <Empty text="No follow-ups due" />}
      </div></div>
      <div className="col-lg-3"><div className="panel"><h6>Quick actions</h6><div className="row g-2">
        {[[<FiUserPlus size={22} />, "Add customer", "/customers?new=1"], [<FiBarChart2 size={22} />, "View reports", "/bi"],
          [<FiMessageSquare size={22} />, "Analyse feedback", "/feedback"], [<FaRobot size={22} />, "Ask AI assistant", "/ask"]].map(([i, l, to]) =>
          <div className="col-6" key={l}><button className="qa" onClick={() => nav(to)}>{i}<span className="small">{l}</span></button></div>)}
      </div></div></div>
    </div>
  </>;
}
