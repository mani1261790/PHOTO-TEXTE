import type { SVGProps } from 'react';

const paths = {
  entries: <><rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" /><rect x="3" y="14" width="7" height="7" rx="1" /><rect x="14" y="14" width="7" height="7" rx="1" /></>,
  settings: <><path d="M12 3 14 5l3-.3.8 3L20 10v4l-2.2 2.3-.8 3-3-.3-2 2-2-2-3 .3-.8-3L4 14v-4l2.2-2.3.8-3 3 .3Z" /><circle cx="12" cy="12" r="3" /></>,
  'log-out': <><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M9 12h12m-5-5 5 5-5 5" /></>,
  'log-in': <><path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4M3 12h12m-5-5 5 5-5 5" /></>,
  'user-plus': <><circle cx="9" cy="7" r="4" /><path d="M2 21v-2a7 7 0 0 1 14 0v2m1-13h6m-3-3v6" /></>,
  plus: <path d="M12 5v14M5 12h14" />,
  close: <path d="M6 6l12 12M18 6 6 18" />,
  search: <><circle cx="10.5" cy="10.5" r="7.5" /><path d="m16 16 5 5" /></>,
  filter: <><path d="M4 7h16M4 17h16" /><circle cx="9" cy="7" r="2" fill="var(--theme-surface)" /><circle cx="15" cy="17" r="2" fill="var(--theme-surface)" /></>,
  'chevron-down': <path d="m6 9 6 6 6-6" />,
  'chevron-left': <path d="m15 6-6 6 6 6" />,
  'chevron-right': <path d="m9 6 6 6-6 6" />,
  'arrow-left': <path d="M19 12H5m7-7-7 7 7 7" />,
  'arrow-right': <path d="M5 12h14m-7-7 7 7-7 7" />,
  undo: <path d="m8 4-5 5 5 5M3 9h12a5.5 5.5 0 0 1 0 11h-5" />,
  image: <><rect x="3" y="3" width="18" height="18" rx="2" /><circle cx="8.5" cy="8.5" r="1.5" /><path d="m21 15-5-5L5 21" /></>,
  edit: <><path d="m16 3 5 5L8 21H3v-5ZM14 5l5 5" /></>,
  trash: <><path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7" /></>,
  columns: <><rect x="3" y="3" width="18" height="18" rx="2" /><path d="M12 3v18M6 8h3m-3 4h3m6-4h3m-3 4h3m-3 4h3" /></>,
  check: <path d="m5 12 4 4L19 6" />,
  download: <path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5" />,
  refresh: <path d="M20 7a9 9 0 0 0-15-2L2 8m0-5v5h5m-3 9a9 9 0 0 0 15 2l3-3m0 5v-5h-5" />,
  text: <path d="M4 5h16M4 10h16M4 15h10M4 20h10" />,
  highlighter: <><path d="m9 11 8-8 4 4-8 8Zm0 0-3 3 4 4 3-3M6 14l-3 7 7-3M3 21h7" /></>,
};

export type IconName = keyof typeof paths;

export function Icon({ name, className = '', ...props }: SVGProps<SVGSVGElement> & { name: IconName }) {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false" className={`ui-icon ${className}`} {...props}>
      {paths[name]}
    </svg>
  );
}
