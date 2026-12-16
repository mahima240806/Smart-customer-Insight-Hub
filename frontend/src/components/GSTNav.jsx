import { NavLink } from "react-router-dom";
import { FiFileText, FiShield } from "react-icons/fi";
import { FaCalculator } from "react-icons/fa";

export const inrExact = (v) =>
  "₹" + Number(v || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const TABS = [
  { to: "/gst/calculator", label: "GST Calculator", icon: FaCalculator },
  { to: "/gst/sales", label: "Sales GST", icon: FiFileText },
  { to: "/gst/purchases", label: "Purchase GST & ITC", icon: FiShield },
];

export default function GSTNav() {
  return (
    <div className="panel py-2 px-3 d-flex align-items-center justify-content-between flex-wrap gap-2 mb-3">
      <div className="d-flex align-items-center gap-2 flex-wrap">
        {TABS.map(({ to, label, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            className={({ isActive }) =>
              `btn btn-sm d-inline-flex align-items-center gap-2 ${isActive ? "btn-primary" : "btn-light"}`
            }
            style={{ borderRadius: 999, padding: "7px 14px", fontWeight: 600 }}
          >
            <Icon size={15} />
            <span>{label}</span>
          </NavLink>
        ))}
      </div>
      <span className="small text-muted fw-medium">Business State: Tamil Nadu (33) · Auto CGST / SGST / IGST</span>
    </div>
  );
}
