import { useEffect, useState } from "react";
import { Outlet, useLocation, useNavigate } from "react-router-dom";
import { Dropdown } from "react-bootstrap";
import { FiHome, FiUsers, FiCreditCard, FiTrendingUp, FiMessageSquare, FiAlertTriangle, FiSettings, FiLogOut, FiSearch, FiBell, FiCalendar, FiPlusCircle, FiFileText, FiPercent, FiShield } from "react-icons/fi";
import { FaRegLightbulb, FaRegGem, FaRobot, FaChartBar, FaCalculator } from "react-icons/fa";
import { Boxes } from "lucide-react";
import api from "../api";
import { useAuth } from "../AuthContext";
import Dock from "./Dock";
import { IntegrationsSymbol } from "./IntegrationBrand";

const NAV = [
  ["/", FiHome, "Dashboard"],
  ["/customers", FiUsers, "Customers"],
  ["/revenue", FiCreditCard, "Revenue Management"],
  ["/inventory", Boxes, "Inventory"],
  ["/gst", FiPercent, "GST Management"],
  ["/ai-customers", FiTrendingUp, "AI Customer Analysis"],
  ["/feedback", FiMessageSquare, "Feedback Analysis"],
  ["/bi", FaRegLightbulb, "AI Business Intelligence"],
  ["/anomalies", FiAlertTriangle, "Anomaly Detection"],
  ["/clv", FaRegGem, "Customer Lifetime Value"],
  ["/ask", FaRobot, "Ask Your Business Data"],
  ["/integrations", IntegrationsSymbol, "Integrations"],
];

export default function Layout() {
  const { user, logout } = useAuth();
  const nav = useNavigate();
  const { pathname } = useLocation();
  const [alerts, setAlerts] = useState({ items: [], unread: 0 });
  const [q, setQ] = useState("");
  const [res, setRes] = useState([]);

  useEffect(() => { api.get("/alerts").then((r) => setAlerts(r.data)).catch(() => {}); }, []);
  useEffect(() => {
    if (q.length < 2) { setRes([]); return; }
    const t = setTimeout(() => api.get("/search", { params: { q } }).then((r) => setRes(r.data.customers)).catch(() => setRes([])), 300);
    return () => clearTimeout(t);
  }, [q]);

  const readAll = () => { if (alerts.unread > 0) api.put("/alerts/read").then(() => setAlerts((a) => ({ ...a, unread: 0 }))).catch(() => {}); };
  const out = () => { logout(); nav("/login"); };
  const go = (to) => nav(to);
  const isActive = (to) => (to === "/" ? pathname === "/" : pathname === to || pathname.startsWith(`${to}/`));
  const accent = "#FF6B2B";

  const dockItems = [
    ...NAV.map(([to, Icon, label]) => {
      const item = {
        icon: <Icon size="1em" />,
        label,
        active: isActive(to),
        onClick: () => go(to),
      };
      if (to === "/") {
        item.badge = alerts.unread > 0 ? alerts.unread : undefined;
        item.menu = [
          { label: "Dashboard", icon: <FiHome size={13} />, onClick: () => go("/") },
          { label: "AI BI Report", icon: <FiFileText size={13} />, onClick: () => go("/bi") },
        ];
      } else if (to === "/customers") {
        item.menu = [
          { label: "All Customers", icon: <FiUsers size={13} />, onClick: () => go("/customers") },
          { label: "Add Customer", icon: <FiPlusCircle size={13} />, onClick: () => go("/customers?new=1") },
        ];
      } else if (to === "/revenue") {
        item.menu = [
          { label: "Revenue Overview", icon: <FiCreditCard size={13} />, onClick: () => go("/revenue") },
          { label: "AI Forecast", icon: <FiTrendingUp size={13} />, onClick: () => go("/bi") },
        ];
      } else if (to === "/gst") {
        item.openMenuOnClick = true;
        item.onClick = () => go("/gst/calculator");
        item.menu = [
          { label: "GST Calculator", icon: <FaCalculator size={13} />, onClick: () => go("/gst/calculator") },
          { label: "Sales GST", icon: <FiFileText size={13} />, onClick: () => go("/gst/sales") },
          { label: "Purchase GST & ITC", icon: <FiShield size={13} />, onClick: () => go("/gst/purchases") },
        ];
      }
      return item;
    }),
    { separator: true },
    {
      icon: <FiSettings size="1em" />,
      label: "Settings",
      active: isActive("/settings"),
      onClick: () => go("/settings"),
      menu: [
        { label: "Preferences & AI", icon: <FiSettings size={13} />, onClick: () => go("/settings") },
        { separator: true },
        { label: "Log out", icon: <FiLogOut size={13} />, onClick: out },
      ],
    },
    {
      icon: <FiLogOut size="1em" />,
      label: "Log out",
      onClick: out,
    },
  ];

  return <div className="app">
    <div className="main">
      <header className="topbar">
        <div className="topbar-brand d-flex align-items-center gap-2 me-1" role="button" onClick={() => go("/")}>
          <span className="brand-mark" style={{ width: 34, height: 34, borderRadius: 11 }}><FaChartBar size={17} /></span>
          <span className="fw-bold d-none d-sm-inline" style={{ color: "var(--ink-strong)", fontSize: "0.96rem", whiteSpace: "nowrap" }}>Customer Insight Hub</span>
        </div>
        <div className="search">
          <div className="input-group"><span className="input-group-text border-0"><FiSearch /></span>
            <input className="form-control border-0" placeholder="Search customers by name or phone" value={q} onChange={(e) => setQ(e.target.value)} /></div>
          {res.length > 0 && <div className="search-results">{res.map((c) =>
            <div key={c.id} className="px-3 py-2" role="button" onClick={() => { setQ(""); nav(`/customers/${c.id}`); }}>{c.name} <small className="text-muted">{c.city}</small></div>)}</div>}
        </div>
        <Dropdown align="end" onToggle={(s) => s && readAll()}>
          <Dropdown.Toggle variant="light" className="glass-pill-btn position-relative"><FiBell />
            {alerts.unread > 0 && <span className="position-absolute top-0 start-100 translate-middle badge rounded-pill" style={{ background: "var(--gold)", color: "var(--accent-ink)" }}>{alerts.unread}</span>}</Dropdown.Toggle>
          <Dropdown.Menu style={{ width: 340, maxHeight: 400, overflowY: "auto" }}>
            {alerts.items.length ? alerts.items.map((a) => <Dropdown.ItemText key={a.id} className="small border-bottom">
              <span className={`badge-soft b-${a.severity === "high" ? "overdue" : "pending"} me-1`}>{a.type}</span>{a.message}</Dropdown.ItemText>)
              : <Dropdown.ItemText className="text-muted">No alerts yet</Dropdown.ItemText>}
          </Dropdown.Menu></Dropdown>
        <span className="d-none d-md-flex align-items-center gap-1 text-muted small px-2"><FiCalendar />{new Date().toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}</span>
        <Dropdown align="end"><Dropdown.Toggle variant="light" className="d-flex align-items-center gap-2 py-1 px-2">
          <span className="rounded-circle d-inline-flex justify-content-center align-items-center fw-bold" style={{ width: 30, height: 30, background: "var(--accent-grad)", color: "var(--accent-ink)" }}>{user?.name?.[0]}</span>
          <span className="d-none d-md-inline">{user?.name}</span></Dropdown.Toggle>
          <Dropdown.Menu><Dropdown.Item onClick={() => nav("/settings")}>Settings</Dropdown.Item><Dropdown.Item onClick={out}>Log out</Dropdown.Item></Dropdown.Menu></Dropdown>
      </header>
      <main className="content"><Outlet /></main>
    </div>
    <nav className="dock-rail" aria-label="Bottom dock menu">
      <Dock
        items={dockItems}
        position="bottom"
        theme="light"
        baseItemSize={46}
        magnification={58}
        panelHeight={56}
        distance={120}
        gap={13}
        roundness={0.65}
        accentColor={accent}
        badgeColor={accent}
      />
    </nav>
  </div>;
}
