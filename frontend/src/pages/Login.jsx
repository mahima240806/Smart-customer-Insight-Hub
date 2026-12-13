import { useState } from "react";
import { useNavigate, Navigate } from "react-router-dom";
import { FaChartBar } from "react-icons/fa";
import { useAuth } from "../AuthContext";
export default function Login() {
  const { login, user } = useAuth(); const nav = useNavigate();
  const [f, setF] = useState({ email: "", password: "" }); const [busy, setBusy] = useState(false); const [err, setErr] = useState("");
  if (user) return <Navigate to="/" />;
  const submit = async (e) => {
    e.preventDefault(); setErr("");
    if (!f.email || !f.password) return setErr("Enter your email and password.");
    setBusy(true);
    try { await login(f.email, f.password); nav("/"); } catch { setErr("Email or password is incorrect."); } finally { setBusy(false); }
  };
  return <div className="login-wrap">
    <div className="login-art"><span className="brand-mark" style={{ width: 64, height: 64, borderRadius: 18 }}><FaChartBar size={32} /></span>
      <h1 className="fw-bold mt-3">Smart Customer Insight Hub</h1>
      <p className="fs-5 text-muted" style={{ maxWidth: 440 }}>Customers, revenue and feedback in one place, with AI that explains what the numbers mean.</p></div>
    <div className="d-flex align-items-center justify-content-center p-4">
      <form onSubmit={submit} className="panel" style={{ maxWidth: 400, width: "100%", height: "auto" }} noValidate>
        <h3 className="fw-bold">Sign in</h3><p className="text-muted">Use your CRM account.</p>
        {err && <div className="alert alert-danger py-2">{err}</div>}
        <label className="form-label">Email</label>
        <input type="email" className="form-control mb-3" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} />
        <label className="form-label">Password</label>
        <input type="password" className="form-control mb-4" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} />
        <button className="btn btn-primary w-100" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
        <p className="small text-muted mt-3 mb-0">Demo: admin@crm.com / Admin@123</p>
      </form></div></div>;
}
