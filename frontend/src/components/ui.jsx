import { Spinner, Modal, Button } from "react-bootstrap";
export const Loader = () => <div className="text-center py-5"><Spinner animation="border" variant="primary" /></div>;
export const Empty = ({ text, action }) => <div className="text-center text-muted py-4">{text}{action && <div className="mt-2">{action}</div>}</div>;
export const Badge = ({ v }) => <span className={`badge-soft b-${v}`}>{v ? v[0].toUpperCase() + v.slice(1) : "-"}</span>;
export const Change = ({ v }) => v == null ? null : <span className={v >= 0 ? "up" : "down"}>{v >= 0 ? "↑" : "↓"} {Math.abs(v)}%</span>;
export function Kpi({ icon, label, value, change, color }) {
  return <div className="panel kpi"><div className="d-flex align-items-center gap-2">
    <span style={{ background: color + "1A", color, borderRadius: 10, padding: 8, display: "inline-flex" }}>{icon}</span>
    <span className="lbl">{label}</span></div>
    <div className="d-flex align-items-baseline gap-2"><span className="val">{value}</span><Change v={change} /></div></div>;
}
export function Confirm({ show, title, body, onYes, onNo, yes = "Delete" }) {
  return <Modal show={show} onHide={onNo} centered><Modal.Header closeButton><Modal.Title>{title}</Modal.Title></Modal.Header>
    <Modal.Body>{body}</Modal.Body><Modal.Footer><Button variant="light" onClick={onNo}>Cancel</Button>
    <Button variant="danger" onClick={onYes}>{yes}</Button></Modal.Footer></Modal>;
}
export const PageHead = ({ title, sub, children }) => <div className="welcome"><div><h2>{title}</h2>{sub && <div className="text-muted">{sub}</div>}</div><div className="d-flex gap-2 flex-wrap">{children}</div></div>;
