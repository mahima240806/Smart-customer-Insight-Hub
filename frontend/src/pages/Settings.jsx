import { useEffect, useState } from "react";
import { Button } from "react-bootstrap";
import { toast } from "react-toastify";
import api from "../api";
import { useAuth } from "../AuthContext";
import { PageHead, Badge } from "../components/ui";

export default function Settings() {
  const { user, isAdmin } = useAuth();
  const [pw, setPw] = useState({ old: "", new: "" }); const [ai, setAi] = useState(null);
  const [users, setUsers] = useState([]); const [nu, setNu] = useState({ name: "", email: "", password: "", role: "staff" });
  useEffect(() => {
    api.get("/settings/ai").then((r) => setAi(r.data)).catch(() => {});
    if (isAdmin) api.get("/users").then((r) => setUsers(r.data)).catch(() => {});
  }, [isAdmin]);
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
          <p>{ai.configured ? <span className="badge-soft b-paid">API key set</span> : <span className="badge-soft b-pending">No API key, using rule-based summaries</span>}</p></>}
        <p className="small text-muted mb-0">Change LLM_PROVIDER and the matching API key in backend/.env, then restart the backend.</p></div></div>
      {isAdmin && <div className="col-lg-4"><div className="panel"><h6>Team members</h6>
        <table className="table table-sm"><tbody>{users.map((u) => <tr key={u.id}><td>{u.name}<div className="small text-muted">{u.email}</div></td><td><Badge v={u.role} /></td></tr>)}</tbody></table>
        <h6 className="mt-3">Add a team member</h6>
        {["name", "email", "password"].map((k) => <input key={k} type={k === "password" ? "password" : "text"} className="form-control mb-2 text-capitalize" placeholder={k} value={nu[k]} onChange={(e) => setNu({ ...nu, [k]: e.target.value })} />)}
        <select className="form-select mb-2" value={nu.role} onChange={(e) => setNu({ ...nu, role: e.target.value })}><option value="staff">Staff</option><option value="admin">Admin</option></select>
        <Button onClick={addUser}>Add member</Button></div></div>}
    </div>
  </>;
}
