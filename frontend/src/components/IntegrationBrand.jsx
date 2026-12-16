export function IntegrationsSymbol({ size = "1em" }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M 4.5 3 H 8.5 A 1.8 1.8 0 0 1 10.3 4.8 V 7.2 A 1.8 1.8 0 0 1 8.5 9 H 5.6 L 3.4 10.9 V 8.8 A 1.7 1.7 0 0 1 2.7 7.4 V 4.8 A 1.8 1.8 0 0 1 4.5 3 Z" />
      <line x1="4.8" y1="5.2" x2="8.2" y2="5.2" />
      <line x1="4.8" y1="7" x2="7" y2="7" />
      <rect x="13.5" y="3" width="8" height="6.2" rx="1.6" />
      <path d="M 14.1 4.2 L 17.5 6.8 L 20.9 4.2" />
      <path d="M 6.5 11.4 V 13.7 H 17.5 V 11.4 M 12 13.7 V 16" />
      <rect x="8.2" y="16" width="7.6" height="5" rx="1.6" />
      <line x1="10.6" y1="18.5" x2="13.4" y2="18.5" />
    </svg>
  );
}

export function WhatsAppLogo({ size = 36 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-label="WhatsApp Business Logo" style={{ flexShrink: 0 }}>
      <circle cx="24" cy="24" r="22" fill="#25D366" />
      <path
        d="M24.02 10.5c-7.45 0-13.5 6.02-13.5 13.45 0 2.38.63 4.71 1.82 6.76L10.4 37.5l7.02-1.84a13.52 13.52 0 0 0 6.6 1.72h.01c7.45 0 13.49-6.03 13.49-13.45 0-3.6-1.4-6.98-3.95-9.52a13.44 13.44 0 0 0-9.55-3.91zm0 24.59h-.01c-2.1 0-4.16-.56-5.95-1.63l-.43-.25-4.17 1.09 1.11-4.05-.28-.44a11.15 11.15 0 0 1-1.71-5.95c0-6.17 5.04-11.2 11.24-11.2 3 0 5.82 1.17 7.94 3.29a11.12 11.12 0 0 1 3.28 7.92c0 6.18-5.04 11.22-11.22 11.22z"
        fill="#FFFFFF"
      />
      <path
        d="M30.18 26.71c-.34-.17-2-.98-2.31-1.1-.31-.11-.53-.17-.76.17-.22.34-.87 1.1-1.06 1.32-.2.22-.39.25-.73.08-.34-.17-1.42-.52-2.71-1.67-1-.89-1.68-1.99-1.88-2.33-.2-.34-.02-.52.15-.69.15-.15.34-.39.5-.59.17-.2.22-.34.34-.56.11-.23.06-.42-.03-.59-.08-.17-.76-1.82-1.04-2.49-.27-.65-.55-.56-.76-.57h-.64c-.23 0-.59.08-.9.42-.31.34-1.18 1.15-1.18 2.8s1.21 3.25 1.38 3.47c.17.22 2.38 3.63 5.77 5.09.81.35 1.44.56 1.93.71.81.26 1.55.22 2.13.13.65-.1 2-.82 2.28-1.6.28-.79.28-1.46.2-1.6-.09-.15-.31-.23-.65-.4z"
        fill="#FFFFFF"
      />
    </svg>
  );
}

export function GmailLogo({ size = 36 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-label="Gmail Logo" style={{ flexShrink: 0 }}>
      <rect x="2" y="2" width="44" height="44" rx="12" fill="#FFFFFF" stroke="rgba(24,24,27,0.08)" />
      <path d="M10.5 34.5h4.8V22.9l-6.8-5.1v14.7c0 1.1.9 2 2 2z" fill="#4285F4" />
      <path d="M32.7 34.5h4.8c1.1 0 2-.9 2-2V17.8l-6.8 5.1v11.6z" fill="#34A853" />
      <path d="M32.7 14.5v8.4l6.8-5.1v-2.2c0-2.5-2.8-3.9-4.8-2.4l-2 1.3z" fill="#FBBC05" />
      <path d="M15.3 22.9v-8.4l8.7 6.5 8.7-6.5v8.4L24 29.4l-8.7-6.5z" fill="#EA4335" />
      <path d="M8.5 15.6v2.2l6.8 5.1v-8.4l-2-1.3c-2-1.5-4.8-.1-4.8 2.4z" fill="#C5221F" />
    </svg>
  );
}

export function StatusPill({ connected }) {
  return (
    <span
      className="d-inline-flex align-items-center gap-1 fw-semibold"
      style={{
        fontSize: "0.75rem",
        padding: "4px 10px",
        borderRadius: 999,
        background: connected ? "rgba(16, 185, 129, 0.14)" : "rgba(24, 24, 27, 0.08)",
        color: connected ? "#047857" : "#52525B",
        border: `1px solid ${connected ? "rgba(16, 185, 129, 0.28)" : "rgba(24, 24, 27, 0.12)"}`,
      }}
    >
      <span
        style={{
          width: 7,
          height: 7,
          borderRadius: "50%",
          background: connected ? "#10B981" : "#71717A",
        }}
      />
      {connected ? "Connected" : "Not Connected"}
    </span>
  );
}

export function activityBadgeClass(status) {
  if (status === "delivered" || status === "sent") return "b-paid";
  return "b-overdue";
}

export function formatEventName(ev) {
  return (ev || "")
    .split("_")
    .filter(Boolean)
    .map((w) => w[0].toUpperCase() + w.slice(1))
    .join(" ");
}
