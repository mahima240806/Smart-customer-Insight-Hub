import { useEffect, useRef, useState } from "react";
import { Spinner } from "react-bootstrap";
import { FaRobot } from "react-icons/fa";
import { FiSend } from "react-icons/fi";
import api from "../api";
import { PageHead } from "../components/ui";
import { inr } from "../utils";

const SUGGEST = ["What was revenue last month?", "Who are my top 5 customers?", "Which customers may churn?", "Show pending payments", "What are the top products?", "What are customers complaining about?"];
const fmt = (k, v) => (typeof v === "number" && /revenue|due|amount/.test(k) ? inr(v) : typeof v === "number" && k === "risk" ? `${Math.round(v * 100)}%` : String(v));

function DataView({ data }) {
  if (Array.isArray(data) && data.length) {
    const cols = Object.keys(data[0]);
    return <table className="table table-sm mt-2 mb-0"><thead><tr>{cols.map((c) => <th key={c} className="text-capitalize">{c}</th>)}</tr></thead>
      <tbody>{data.map((r, i) => <tr key={i}>{cols.map((c) => <td key={c}>{fmt(c, r[c])}</td>)}</tr>)}</tbody></table>;
  }
  if (data && typeof data === "object" && !("month" in data)) {
    const rows = Object.entries(data).filter(([, v]) => typeof v !== "object");
    return <table className="table table-sm mt-2 mb-0"><tbody>{rows.map(([k, v]) => <tr key={k}><td className="text-capitalize">{k.replace(/_/g, " ")}</td><td>{fmt(k, v)}</td></tr>)}</tbody></table>;
  }
  return null;
}

export default function Ask() {
  const [msgs, setMsgs] = useState([]); const [q, setQ] = useState(""); const [busy, setBusy] = useState(false); const end = useRef();
  useEffect(() => { api.get("/ask/history").then((r) => setMsgs(r.data.reverse().flatMap((h) => [{ me: true, text: h.question }, { text: h.answer }]))).catch(() => {}); }, []);
  useEffect(() => { end.current?.scrollIntoView({ behavior: "smooth" }); }, [msgs]);
  const send = async (text) => {
    const question = (text ?? q).trim(); if (!question || busy) return;
    setMsgs((m) => [...m, { me: true, text: question }]); setQ(""); setBusy(true);
    try { const r = await api.post("/ask", { question }); setMsgs((m) => [...m, { text: r.data.answer, data: r.data.data }]); }
    catch { setMsgs((m) => [...m, { text: "I couldn’t answer that. Try one of the suggested questions." }]); }
    finally { setBusy(false); }
  };
  return <>
    <PageHead title="Ask your business data" sub="Ask in plain English. Answers come from your live CRM data." />
    <div className="panel d-flex flex-column" style={{ height: "calc(100vh - 245px)" }}>
      <div className="flex-grow-1 overflow-auto mb-3">
        {!msgs.length && <div className="text-center text-muted py-5"><FaRobot size={40} className="mb-2" /><div>Pick a question below or type your own.</div></div>}
        {msgs.map((m, i) => <div key={i} className={`d-flex mb-2 ${m.me ? "justify-content-end" : ""}`}>
          <div className="p-3 rounded-4" style={{ maxWidth: "75%", background: m.me ? "var(--accent-grad)" : "var(--ask-bot-bg)", border: m.me ? "1px solid var(--accent-border)" : "1px solid var(--ask-bot-border)", color: m.me ? "var(--accent-ink)" : "var(--ink)", backdropFilter: "blur(12px)", boxShadow: "var(--btn-pop-shadow)" }}>
            <div style={{ whiteSpace: "pre-wrap" }}>{m.text}</div>{m.data && <DataView data={m.data} />}</div></div>)}
        {busy && <div className="text-muted small"><Spinner size="sm" /> Looking at your data…</div>}
        <div ref={end} />
      </div>
      <div className="d-flex flex-wrap gap-2 mb-2">{SUGGEST.map((s) => <button key={s} className="btn btn-sm btn-outline-primary rounded-pill" onClick={() => send(s)}>{s}</button>)}</div>
      <form className="d-flex gap-2" onSubmit={(e) => { e.preventDefault(); send(); }}>
        <input className="form-control" placeholder="Ask a question about revenue, customers or feedback" value={q} onChange={(e) => setQ(e.target.value)} />
        <button className="btn btn-primary" disabled={busy} aria-label="Send"><FiSend /></button></form>
    </div>
  </>;
}
