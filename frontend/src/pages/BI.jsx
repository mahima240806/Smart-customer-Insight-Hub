import { useEffect, useState } from "react";
import { Line } from "react-chartjs-2";
import { Button, Spinner } from "react-bootstrap";
import { jsPDF } from "jspdf";
import { FiDownload, FiRefreshCw } from "react-icons/fi";
import api from "../api";
import { Loader, Empty, PageHead } from "../components/ui";
import Markdown from "../components/Markdown";
import { inr, inrShort, fmtDate, PALETTE } from "../utils";

export default function BI() {
  const [d, setD] = useState(null); const [busy, setBusy] = useState(false); const [hist, setHist] = useState([]); const [failed, setFailed] = useState(false);
  const load = () => {
    setBusy(true); setFailed(false);
    api.get("/bi/report").then((r) => setD(r.data)).catch(() => setFailed(true)).finally(() => setBusy(false));
    api.get("/bi/history").then((r) => setHist(r.data)).catch(() => {});
  };
  useEffect(load, []);
  const pdf = () => {
    const doc = new jsPDF(); const clean = d.report.replace(/₹/g, "Rs. ").replace(/\*\*/g, "").replace(/^#+\s*/gm, "");
    doc.setFontSize(16); doc.text("Smart Customer Insight Hub - AI Business Report", 14, 18);
    doc.setFontSize(10); doc.text(new Date().toLocaleString("en-IN"), 14, 25);
    let y = 34; doc.splitTextToSize(clean, 180).forEach((line) => { if (y > 280) { doc.addPage(); y = 18; } doc.text(line, 14, y); y += 5.5; });
    doc.save("ai-business-report.pdf");
  };
  if (failed && !d) return <Empty text="Could not load BI report." action={<Button size="sm" onClick={load}>Retry</Button>} />;
  if (!d) return <Loader />;
  const t = d.trend; const n = t.history.length;
  const chart = { labels: [...t.history.map((h) => h.month), ...t.forecast.map((f) => f.month)],
    datasets: [{ label: "Actual", data: t.history.map((h) => h.revenue), borderColor: PALETTE.lavender, tension: .3 },
      { label: "Forecast", data: n ? [...Array(n - 1).fill(null), t.history[n - 1].revenue, ...t.forecast.map((f) => f.revenue)] : [], borderColor: "#1C1C21", borderDash: [6, 6], tension: .3 }] };
  return <>
    <PageHead title="AI business intelligence" sub={`Summary written by ${d.source === "llm" ? "the AI model" : "rule-based analysis (add an API key in .env for AI-written reports)"}`}>
      <Button variant="light" onClick={load} disabled={busy}>{busy ? <Spinner size="sm" /> : <FiRefreshCw />} Regenerate</Button>
      <Button onClick={pdf}><FiDownload /> Download PDF</Button>
    </PageHead>
    <div className="row g-3">
      <div className="col-lg-7"><div className="panel"><h6>Business summary</h6><Markdown text={d.report} /></div></div>
      <div className="col-lg-5">
        <div className="panel mb-3" style={{ height: "auto" }}><h6>Revenue trend and 3-month forecast</h6>
          <Line data={chart} options={{ scales: { y: { ticks: { callback: (v) => inrShort(v) } } } }} />
          <div className="small text-muted mt-2">Trend: {t.trend_per_month >= 0 ? "rising" : "falling"} by about {inr(Math.abs(t.trend_per_month))} per month (linear regression).</div></div>
        <div className="panel mb-3" style={{ height: "auto" }}><h6>Recommended actions</h6><ul className="mb-0">{d.recommendations.map((r) => <li key={r}>{r}</li>)}</ul></div>
        <div className="panel" style={{ height: "auto" }}><h6>Earlier reports</h6>
          {hist.map((h) => <div key={h.id} className="small border-bottom py-1">{fmtDate(h.created_at)} · {h.content.slice(0, 80).replace(/\*/g, "")}…</div>)}</div>
      </div>
    </div>
  </>;
}
