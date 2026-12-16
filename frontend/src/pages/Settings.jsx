import { useEffect, useState } from "react";
import { Button } from "react-bootstrap";
import { toast } from "react-toastify";
import api from "../api";
import { useAuth } from "../AuthContext";
import { PageHead, Badge } from "../components/ui";

export default function Settings() {
  const { user, isAdmin } = useAuth();
  const [pw, setPw] = useState({ old: "", new: "" }); const [ai, setAi] = useState(null);
  const [aiForm, setAiForm] = useState({ provider: "gemini", model: "gemini-3.5-flash-lite", api_key: "" });
  const [savingAi, setSavingAi] = useState(false); const [testingAi, setTestingAi] = useState(false);
  const [users, setUsers] = useState([]); const [nu, setNu] = useState({ name: "", email: "", password: "", role: "staff" });
  const loadAi = () => api.get("/settings/ai").then((r) => {
    setAi(r.data);
    setAiForm((f) => ({ ...f, provider: r.data.provider || "gemini", model: r.data.model || "gemini-3.5-flash-lite" }));
  }).catch(() => {});
  useEffect(() => {
    loadAi();
    if (isAdmin) api.get("/users").then((r) => setUsers(r.data)).catch(() => {});
  }, [isAdmin]);
  const saveAi = async () => {
    setSavingAi(true);
    try {
      const r = await api.put("/settings/ai", aiForm);
      setAi(r.data); setAiForm((f) => ({ ...f, api_key: "" }));
      toast.success("AI provider settings updated");
    } catch {} finally { setSavingAi(false); }
  };
  const testAi = async () => {
    setTestingAi(true);
    try {
      const r = await api.post("/settings/ai/test");
      toast.success(r.message || "Gemini connected");
    } catch {} finally { setTestingAi(false); }
  };
  const changePw = async () => {
    if (pw.new.length < 8) return toast.warn("New password must be at least 8 characters.");
    try { await api.put("/auth/password", pw); toast.success("Password changed"); setPw({ old: "", new: "" }); } catch {}
  };
  const addUser = async () => {
    if (!nu.name || !nu.email || nu.password.length < 8) return toast.warn("Enter name, email and a password of 8+ characters.");
    try {
      await api.post("/auth/register", nu); toast.success("User created"); setNu({ name: "", email: "", password: "", role: "staff" });
      api.get("/users").then((r) => setUsers(r.data)).catch(() => {});
    } catch {}
  };
  return <>
    <PageHead title="Settings" />
    <div className="row g-3">
      <div className="col-lg-4"><div className="panel"><h6>Profile</h6>
        <p className="mb-1"><strong>{user?.name}</strong></p><p className="text-muted mb-1">{user?.email}</p><Badge v={user?.role} />
        <h6 className="mt-4">Change password</h6>
        <input type="password" className="form-control mb-2" placeholder="Current password" value={pw.old} onChange={(e) => setPw({ ...pw, old: e.target.value })} />
        <input type="password" className="form-control mb-2" placeholder="New password" value={pw.new} onChange={(e) => setPw({ ...pw, new: e.target.value })} />
        <Button onClick={changePw}>Change password</Button></div></div>
      <div className="col-lg-4"><div className="panel"><h6>AI provider</h6>
        {ai && <><p className="mb-1">Provider: <strong className="text-capitalize">{ai.provider}</strong></p>
          <p>{ai.configured ? <span className="badge-soft b-paid">API key set ({ai.model})</span> : <span className="badge-soft b-pending">No API key, using rule-based summaries</span>}</p></>}
        {isAdmin ? <>
          <label className="small fw-semibold mb-1">Provider</label>
          <select className="form-select form-select-sm mb-2" value={aiForm.provider} onChange={(e) => setAiForm({ ...aiForm, provider: e.target.value })}>
            <option value="gemini">Gemini</option><option value="openai">OpenAI</option><option value="anthropic">Anthropic</option><option value="groq">Groq</option><option value="none">Rule-based only</option>
          </select>
          <label className="small fw-semibold mb-1">Model</label>
          <input className="form-control form-control-sm mb-2" value={aiForm.model} onChange={(e) => setAiForm({ ...aiForm, model: e.target.value })} placeholder="gemini-3.5-flash-lite" />
          <label className="small fw-semibold mb-1">API Key {ai?.configured && <small className="text-success">(Configured — enter new key to replace)</small>}</label>
          <input type="password" className="form-control form-control-sm mb-3" value={aiForm.api_key} onChange={(e) => setAiForm({ ...aiForm, api_key: e.target.value })} placeholder={ai?.configured ? "••••••••••••" : "Paste your Gemini API key"} />
          <div className="d-flex gap-2">
            <Button size="sm" onClick={saveAi} disabled={savingAi}>{savingAi ? "Saving..." : "Save API key"}</Button>
            <Button size="sm" variant="light" onClick={testAi} disabled={testingAi || !ai?.configured}>{testingAi ? "Testing..." : "Test AI"}</Button>
          </div>
        </> : <p className="small text-muted mb-0">Configured on the backend via .env.</p>}</div></div>
      {isAdmin && <div className="col-lg-4"><div className="panel"><h6>Team members</h6>
        <table className="table table-sm"><tbody>{users.map((u) => <tr key={u.id}><td>{u.name}<div className="small text-muted">{u.email}</div></td><td><Badge v={u.role} /></td></tr>)}</tbody></table>
        <h6 className="mt-3">Add a team member</h6>
        {["name", "email", "password"].map((k) => <input key={k} type={k === "password" ? "password" : "text"} className="form-control mb-2 text-capitalize" placeholder={k} value={nu[k]} onChange={(e) => setNu({ ...nu, [k]: e.target.value })} />)}
        <select className="form-select mb-2" value={nu.role} onChange={(e) => setNu({ ...nu, role: e.target.value })}><option value="staff">Staff</option><option value="admin">Admin</option></select>
        <Button onClick={addUser}>Add member</Button></div></div>}
    </div>
  </>;
}
