import type { JSX } from "hono/jsx/dom/jsx-runtime";
const cloudPath = "M7 18a4 4 0 0 1-.6-8 5.5 5.5 0 0 1 10.7 1.2A3.5 3.5 0 0 1 17 18z";

const glyphs = {
  search: () => (
    <>
      <circle cx="11" cy="11" r="6.5" />
      <path d="m20 20-4.2-4.2" />
    </>
  ),
  plus: () => <path d="M12 5v14M5 12h14" />,
  close: () => <path d="M6 6l12 12M18 6 6 18" />,
  grid: () => (
    <>
      <rect x="4" y="4" width="7" height="7" rx="1.5" />
      <rect x="13" y="4" width="7" height="7" rx="1.5" />
      <rect x="4" y="13" width="7" height="7" rx="1.5" />
      <rect x="13" y="13" width="7" height="7" rx="1.5" />
    </>
  ),
  list: () => (
    <>
      <path d="M9 6h11M9 12h11M9 18h11" />
      <circle cx="4.5" cy="6" r="1" />
      <circle cx="4.5" cy="12" r="1" />
      <circle cx="4.5" cy="18" r="1" />
    </>
  ),
  clock: () => (
    <>
      <circle cx="12" cy="12" r="8" />
      <path d="M12 8v4.5l3 1.8" />
    </>
  ),
  pin: () => (
    <>
      <path d="M9 4h6l-1 5 3 3v1.5H7V12l3-3z" />
      <path d="M12 13.5V20" />
    </>
  ),
  pen: () => (
    <>
      <path d="M5 19c1-4 4-7 8-9l6-3-3 6c-2 4-5 7-9 8" />
      <path d="m5 19 5.5-5.5" />
    </>
  ),
  share: () => (
    <>
      <path d="M8 12.5 16 8M8 11.5l8 4.5" />
      <circle cx="6" cy="12" r="2.2" />
      <circle cx="18" cy="7" r="2.2" />
      <circle cx="18" cy="17" r="2.2" />
    </>
  ),
  settings: () => (
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M12 3.5v2.5M12 18v2.5M3.5 12h2.5M18 12h2.5M6 6l1.8 1.8M16.2 16.2 18 18M6 18l1.8-1.8M16.2 7.8 18 6" />
    </>
  ),
  shield: () => (
    <>
      <path d="M12 3.5 19 6v5.5c0 4.2-2.9 7.6-7 9-4.1-1.4-7-4.8-7-9V6z" />
      <path d="m9 12 2.2 2.2L15.5 10" />
    </>
  ),
  signOut: () => <path d="M14 4h4a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-4M10 16l-4-4 4-4M6 12h10" />,
  trash: () => <path d="M5 7h14M10 7V5h4v2M7 7l1 12.5h8L17 7" />,
  link: () => (
    <>
      <path d="M10 14a4 4 0 0 0 5.7 0l2.8-2.8a4 4 0 0 0-5.7-5.7l-1.3 1.3" />
      <path d="M14 10a4 4 0 0 0-5.7 0l-2.8 2.8a4 4 0 0 0 5.7 5.7l1.3-1.3" />
    </>
  ),
  lock: () => (
    <>
      <rect x="5" y="10.5" width="14" height="9.5" rx="2" />
      <path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5" />
    </>
  ),
  globe: () => (
    <>
      <circle cx="12" cy="12" r="8" />
      <path d="M4 12h16M12 4c2.5 2.5 3.5 5 3.5 8s-1 5.5-3.5 8c-2.5-2.5-3.5-5-3.5-8s1-5.5 3.5-8z" />
    </>
  ),
  fingerprint: () => (
    <path d="M12 4a7 7 0 0 0-7 7v1.5M12 4a7 7 0 0 1 7 7v2M8.5 20c.7-1.6 1-3.2 1-5v-3.5a2.5 2.5 0 0 1 5 0V14c0 2 .5 3.7 1.5 5.2M12 12v3.5c0 1.5-.3 3-1 4.5M19 17.5c-.2.8-.5 1.6-.9 2.3" />
  ),
  phone: () => (
    <>
      <rect x="7" y="3" width="10" height="18" rx="2.5" />
      <path d="M10 8h4" />
    </>
  ),
  key: () => (
    <>
      <circle cx="8" cy="15" r="3.5" />
      <path d="m10.5 12.5 8-8M15.5 7.5l2.5 2.5" />
    </>
  ),
  download: () => <path d="M12 4v11M7 11l5 5 5-5M5 20h14" />,
  face: () => (
    <>
      <circle cx="12" cy="12" r="8" />
      <circle cx="9" cy="10.5" r="0.8" />
      <circle cx="15" cy="10.5" r="0.8" />
      <path d="M9 15c1.8 1.5 4.200 1.5 6 0" />
    </>
  ),
  chevronDown: () => <path d="m7 10 5 5 5-5" />,
  back: () => <path d="m15 5-7 7 7 7" />,
  arrowUp: () => <path d="M12 19V5M6 11l6-6 6 6" />,
  check: () => <path d="m5 12.5 4.5 4.5L19 7.5" />,
  copy: () => (
    <>
      <rect x="8" y="8" width="11" height="11" rx="2" />
      <path d="M5 15V6a1 1 0 0 1 1-1h9" />
    </>
  ),
  page: () => (
    <>
      <path d="M6 3.5h8l4 4V20a.5.5 0 0 1-.5.5h-11A.5.5 0 0 1 6 20z" />
      <path d="M14 3.5V8h4" />
    </>
  ),
  mail: () => (
    <>
      <rect x="4" y="6" width="16" height="12" rx="2" />
      <path d="m4.5 7 7.5 6 7.5-6" />
    </>
  ),
  cloudCheck: () => (
    <>
      <path d={cloudPath} />
      <path d="m9.5 13.5 2 2 3.5-3.5" />
    </>
  ),
  cloudOff: () => (
    <>
      <path d={cloudPath} />
      <path d="M4 4l16 16" />
    </>
  ),
  more: () => (
    <g fill="currentColor" stroke="none">
      <circle cx="6" cy="12" r="1.6" />
      <circle cx="12" cy="12" r="1.6" />
      <circle cx="18" cy="12" r="1.6" />
    </g>
  ),
  apps: () => (
    <g fill="currentColor" stroke="none">
      {[5.5, 12, 18.5].flatMap((y) =>
        [5.5, 12, 18.5].map((x) => <circle key={`${x}-${y}`} cx={x} cy={y} r="1.9" />),
      )}
    </g>
  ),
  edit: () => <path d="M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4" />,
  info: () => (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v6M12 7.5v.5" />
    </>
  ),
  indent: () => <path d="M11 6h9M11 12h9M11 18h9M4 9l3 3-3 3" />,
  outdent: () => <path d="M11 6h9M11 12h9M11 18h9M7 9l-3 3 3 3" />,
  upload: () => <path d="M12 15V4M7 8l5-5 5 5M5 20h14" />,
  swap: () => <path d="M5 8h13M14 4l4 4-4 4M19 16H6M10 12l-4 4 4 4" />,
  altText: () => (
    <>
      <rect x="3" y="6" width="18" height="12" rx="2.5" />
      <path d="M7 15l1.8-6 1.8 6M7.6 13h2.4M13 9v6h2.5M17 9h3M18.5 9v6" />
    </>
  ),
  summary: () => <path d="M5 7h14M5 12h10M5 17h6" />,
  draft: () => (
    <>
      <path d="M6 3.5h8l4 4V20a.5.5 0 0 1-.5.5h-11A.5.5 0 0 1 6 20z" />
      <path d="M14 3.5V8h4M9 13h6M9 16.5h4" />
    </>
  ),
  question: () => (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6v.3M12 17v.5" />
    </>
  ),
  offline: () => (
    <>
      <path d="M3 3l18 18M8.5 16.5a5 5 0 0 1 7 0M5 13a10 10 0 0 1 4.5-2.6M19 13a10 10 0 0 0-2-1.5M2 9.5a15 15 0 0 1 4.5-2.8M22 9.5A15 15 0 0 0 10.5 6" />
      <circle cx="12" cy="20" r=".6" fill="currentColor" />
    </>
  ),
  alert: () => (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7.5v5.5M12 16.2v.3" />
    </>
  ),
  retry: () => (
    <path d="M4 12a8 8 0 0 1 14-5.3L20 9M20 4v5h-5M20 12a8 8 0 0 1-14 5.3L4 15M4 20v-5h5" />
  ),
  stop: () => <rect x="7" y="7" width="10" height="10" rx="1.5" fill="currentColor" />,
  eye: () => (
    <>
      <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" />
      <circle cx="12" cy="12" r="2.8" />
    </>
  ),
  image: () => (
    <>
      <rect x="4" y="5" width="16" height="14" rx="2" />
      <circle cx="9" cy="10" r="1.5" />
      <path d="m20 16-4.5-4.5L7 19" />
    </>
  ),
};

export type IconName = keyof typeof glyphs;

export function Icon({ name, size = 18 }: { name: IconName; size?: number }): JSX.Element {
  return (
    <svg
      class="z-icon"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="1.8"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      {glyphs[name]()}
    </svg>
  );
}

export function BrandMark(): JSX.Element {
  return (
    <svg class="z-brand-mark" width="30" height="30" viewBox="0 0 28 28" aria-hidden="true">
      <rect width="28" height="28" rx="7" fill="var(--ink)" />
      <path
        d="M11.5 8H8.5v12h3M16.5 8h3v12h-3"
        fill="none"
        stroke="var(--on-ink)"
        stroke-width="2"
      />
    </svg>
  );
}
