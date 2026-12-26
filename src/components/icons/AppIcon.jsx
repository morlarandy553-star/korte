const ICON_ELEMENTS = {
  home: (
    <>
      <path d="M3 10.5 12 3l9 7.5" />
      <path d="M5 9.5V20h5v-5.5h4V20h5V9.5" />
    </>
  ),
  appointments: (
    <>
      <rect x="5" y="4" width="14" height="16" rx="2" />
      <path d="M9 4V2.5h6V4" />
      <path d="M9 10h6" />
      <path d="M9 14h4" />
    </>
  ),
  calendar: (
    <>
      <rect x="3" y="4" width="18" height="17" rx="2" />
      <path d="M8 2v4M16 2v4M3 9h18" />
      <path d="M8 13h2M14 13h2M8 17h2" />
    </>
  ),
  bookings: (
    <>
      <path d="M8 4H6a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2h-2" />
      <rect x="8" y="2" width="8" height="4" rx="1.5" />
      <path d="M8 11h.01M11.5 11H16M8 16h.01M11.5 16H16" />
    </>
  ),
  chevronRight: <path d="m9 6 6 6-6 6" />,
  clients: (
    <>
      <circle cx="9" cy="8" r="3.25" />
      <path d="M3 19.5c0-2.9 2.7-4.75 6-4.75s6 1.85 6 4.75" />
      <path d="M16 7.75a2.5 2.5 0 0 1 0 4.5" />
      <path d="M17.5 15c2 .6 3.5 2 3.5 4.5" />
    </>
  ),
  services: (
    <>
      <circle cx="6.5" cy="7" r="2.5" />
      <circle cx="6.5" cy="17" r="2.5" />
      <path d="M19.5 5 8.3 15.2" />
      <path d="M14.5 14.5 19.5 19" />
      <path d="M8.3 8.8 12 12.2" />
    </>
  ),
  schedule: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3.5 2" />
    </>
  ),
  stats: (
    <>
      <path d="M5 19v-5" />
      <path d="M10 19V5" />
      <path d="M15 19v-9" />
      <path d="M20 19v-3" />
    </>
  ),
  settings: (
    <>
      <path d="M4 6h3M11 6h9" />
      <circle cx="9" cy="6" r="2" />
      <path d="M4 12h9M17 12h3" />
      <circle cx="15" cy="12" r="2" />
      <path d="M4 18h4M12 18h8" />
      <circle cx="10" cy="18" r="2" />
    </>
  ),
  more: (
    <>
      <circle cx="5" cy="12" r="1" />
      <circle cx="12" cy="12" r="1" />
      <circle cx="19" cy="12" r="1" />
    </>
  ),
  appearance: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 3v18a9 9 0 0 0 0-18Z" fill="currentColor" />
    </>
  ),
  panel: (
    <>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M9 4v16m7-11-3 3 3 3" />
    </>
  ),
  menu: (
    <>
      <path d="M4 7h16" />
      <path d="M4 12h16" />
      <path d="M4 17h16" />
    </>
  ),
  close: (
    <>
      <path d="M6 6 18 18" />
      <path d="M18 6 6 18" />
    </>
  ),
  arrowRight: (
    <>
      <path d="M5 12h14" />
      <path d="m13 6 6 6-6 6" />
    </>
  ),
  alert: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 8v4.5" />
      <path d="M12 16h.01" />
    </>
  ),
  lock: (
    <>
      <rect x="5" y="10" width="14" height="11" rx="2" />
      <path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3" />
    </>
  ),
  pause: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M10 8v8M14 8v8" />
    </>
  ),
  check: <path d="m5 12.5 4.5 4.5L19 7" />,
};

export function AppIcon({ name, size = 20, label, className = '' }) {
  const iconContent = name ? ICON_ELEMENTS[name] : null;
  if (!iconContent) {
    return null;
  }

  const isLabeled = Boolean(label);

  return (
    <svg
      className={className || undefined}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      focusable="false"
      role={isLabeled ? 'img' : undefined}
      aria-label={isLabeled ? label : undefined}
      aria-hidden={isLabeled ? undefined : 'true'}
    >
      {iconContent}
    </svg>
  );
}
