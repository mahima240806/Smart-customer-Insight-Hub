import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Modal, Button, Pagination } from "react-bootstrap";
import { toast } from "react-toastify";
import { FiPlus, FiEdit2, FiTrash2, FiDownload } from "react-icons/fi";
import api from "../api";
import { useAuth } from "../AuthContext";
import { Loader, Badge, Empty, Confirm, PageHead } from "../components/ui";
import { inr } from "../utils";

const BLANK = { name: "", email: "", phone: "", company: "", city: "", address: "", status: "active" };
const riskCls = (r) => (r >= 0.6 ? "overdue" : r >= 0.3 ? "pending" : "paid");

export default function Customers() {
  const { isAdmin } = useAuth(); const [sp, setSp] = useSearchParams();
  const [data, setData] = useState(null); const [page, setPage] = useState(1);
  const [filters, setFilters] = useState({ search: "", segment: "", status: "", risk: "" });
  const [form, setForm] = useState(null); const [del, setDel] = useState(null); const [errs, setErrs] = useState(""); const [busy, setBusy] = useState(false); const [failed, setFailed] = useState(false);
  const load = () => { setFailed(false); api.get("/customers", { params: { ...filters, page } }).then((r) => setData(r.data)).catch(() => setFailed(true)); };
  useEffect(() => { const t = setTimeout(load, 250); return () => clearTimeout(t); }, [filters, page]);
  useEffect(() => { if (sp.get("new")) { setErrs(""); setForm(BLANK); setSp({}); } }, []);
  const save = async () => {
    if (!form.name.trim()) return setErrs("Name is required.");
    if (form.phone && !/^\+?\d{10,13}$/.test(form.phone)) return setErrs("Phone must be 10–13 digits.");
    if (form.email && !/^[^@]+@[^@]+\.\w+$/.test(form.email)) return setErrs("Enter a valid email.");
    setBusy(true);
    try {
      const r = form.id ? await api.put(`/customers/${form.id}`, form) : await api.post("/customers", form);
      toast.success(r.message); setForm(null); setErrs(""); load();
    } catch (e) { setErrs(e.response?.data?.message || "Could not save customer."); }
    finally { setBusy(false); }
  };
  const remove = async () => { try { await api.delete(`/customers/${del.id}`); toast.success("Customer deleted"); setDel(null); load(); } catch {} };
  const exportCsv = async () => {
    try {
      const r = await api.get("/customers", { params: { ...filters, per_page: 1000 } });
      const cols = ["id", "name", "email", "phone", "company", "city", "segment", "status", "churn_risk", "predicted_clv"];
      const csv = [cols.join(","), ...r.data.items.map((c) => cols.map((k) => `"${c[k] ?? ""}"`).join(","))].join("\n");
      const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" })); a.download = "customers.csv"; a.click();
    } catch {}
  };
  const set = (k) => (e) => { setFilters({ ...filters, [k]: e.target.value }); setPage(1); };
  const startPage = data ? Math.max(1, Math.min(page - 4, Math.max(1, data.pages - 9))) : 1;
  const pageNums = data ? Array.from({ length: Math.min(data.pages, 10) }, (_, i) => startPage + i).filter((n) => n <= data.pages) : [];
  return <>
    <PageHead title="Customers" sub={data ? `${data.total} customers` : ""}>
      <Button variant="light" onClick={exportCsv}><FiDownload /> Export CSV</Button>
      <Button onClick={() => { setErrs(""); setForm(BLANK); }}><FiPlus /> Add customer</Button>
    </PageHead>
    <div className="panel">
      <div className="row g-2 mb-3">
        <div className="col-md-4"><input className="form-control" placeholder="Search name, email or phone" value={filters.search} onChange={set("search")} /></div>
        <div className="col-md-2"><select className="form-select" value={filters.segment} onChange={set("segment")}><option value="">All segments</option>{["High Value", "Regular", "New", "At Risk"].map((s) => <option key={s}>{s}</option>)}</select></div>
        <div className="col-md-2"><select className="form-select" value={filters.status} onChange={set("status")}><option value="">Any status</option><option value="active">Active</option><option value="inactive">Inactive</option></select></div>
        <div className="col-md-2"><select className="form-select" value={filters.risk} onChange={set("risk")}><option value="">Any churn risk</option><option value="high">High risk only</option></select></div>
      </div>
      {failed ? <Empty text="Could not load customers. Check that the backend is running." action={<Button size="sm" onClick={load}>Retry</Button>} />
        : !data ? <Loader /> : data.items.length === 0 ? <Empty text="No customers match these filters." /> : <div className="table-responsive">
        <table className="table align-middle"><thead><tr><th>Name</th><th>Contact</th><th>City</th><th>Segment</th><th>Churn risk</th><th>Predicted CLV</th><th>Status</th><th></th></tr></thead>
          <tbody>{data.items.map((c) => <tr key={c.id}>
            <td><Link to={`/customers/${c.id}`} className="fw-semibold">{c.name}</Link><div className="small text-muted">{c.company}</div></td>
            <td className="small">{c.email}<br />{c.phone}</td><td>{c.city}</td><td>{c.segment}</td>
            <td><span className={`badge-soft b-${riskCls(c.churn_risk)}`}>{Math.round(c.churn_risk * 100)}%</span></td>
            <td>{inr(c.predicted_clv)}</td><td><Badge v={c.status} /></td>
            <td className="text-nowrap"><Button size="sm" variant="light" aria-label="Edit" onClick={() => { setErrs(""); setForm(c); }}><FiEdit2 /></Button>{" "}
              {isAdmin && <Button size="sm" variant="light" className="text-danger" aria-label="Delete" onClick={() => setDel(c)}><FiTrash2 /></Button>}</td></tr>)}</tbody></table>
        {data.pages > 1 && <Pagination className="mb-0">
          <Pagination.Prev disabled={page <= 1} onClick={() => setPage(page - 1)} />
          {pageNums.map((n) => <Pagination.Item key={n} active={n === page} onClick={() => setPage(n)}>{n}</Pagination.Item>)}
          <Pagination.Next disabled={page >= data.pages} onClick={() => setPage(page + 1)} />
        </Pagination>}
      </div>}
    </div>
    <Modal show={!!form} onHide={() => { setForm(null); setErrs(""); }} centered>
      <Modal.Header closeButton><Modal.Title>{form?.id ? "Edit customer" : "Add customer"}</Modal.Title></Modal.Header>
      <Modal.Body>{errs && <div className="alert alert-danger py-2">{errs}</div>}
        {form && ["name", "email", "phone", "company", "city", "address"].map((k) => <div className="mb-2" key={k}>
          <label className="form-label text-capitalize small">{k}{k === "name" && " *"}</label>
          <input className="form-control" value={form[k] || ""} onChange={(e) => setForm({ ...form, [k]: e.target.value })} /></div>)}
        {form && <><label className="form-label small">Status</label><select className="form-select" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
          <option value="active">Active</option><option value="inactive">Inactive</option></select></>}
      </Modal.Body>
      <Modal.Footer><Button variant="light" onClick={() => { setForm(null); setErrs(""); }}>Cancel</Button><Button disabled={busy} onClick={save}>{busy ? "Saving…" : "Save customer"}</Button></Modal.Footer>
    </Modal>
    <Confirm show={!!del} title="Delete customer?" body={`${del?.name} and all their sales, payments and feedback will be removed.`} onYes={remove} onNo={() => setDel(null)} />
  </>;
}
