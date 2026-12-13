export const inr = (v) => "₹" + Math.round(Number(v || 0)).toLocaleString("en-IN");
export const inrShort = (v) => {
  v = Number(v || 0);
  if (v >= 1e7) return `₹${(v / 1e7).toFixed(2)}Cr`;
  if (v >= 1e5) return `₹${(v / 1e5).toFixed(1)}L`;
  return inr(v);
};
export const fmtDate = (d) => (d ? new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "-");
export const PALETTE = {
  blue: "#FF6B2B",
  lavender: "#FF6B2B",
  gold: "#FF6B2B",
  green: "#FF6B2B",
  violet: "#FBBF24",
  amber: "#1C1C21",
  red: "#1C1C21",
  slate: "#D4D4D8",
};
export const SEG_COLORS = { "High Value": "#FF6B2B", Regular: "#FBBF24", New: "#1C1C21", "At Risk": "#FB7185" };
export const SENT_COLORS = { positive: "#FF6B2B", neutral: "#FBBF24", negative: "#1C1C21" };
export const monthLabel = (ym) => {
  if (!ym || !ym.includes("-")) return "-";
  const [y, m] = ym.split("-").map(Number);
  return new Date(y, m - 1, 1).toLocaleString("en-IN", { month: "short", year: "2-digit" });
};
