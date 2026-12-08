import type { ReactNode } from 'react';

type IconName = 'plus' | 'book' | 'notebooks' | 'layers' | 'note' | 'check' | 'arrow' | 'alert' | 'refresh' | 'trash'
  | 'download' | 'upload' | 'backup' | 'more' | 'pin' | 'archive' | 'copy' | 'template';

const paths: Record<IconName, ReactNode> = {
  plus: <path d="M12 5v14M5 12h14" />,
  book: <><path d="M12 5c-3-2-6-2-9-1v15c3-1 6-1 9 1 3-2 6-2 9-1V4c-3-1-6-1-9 1Z" /><path d="M12 5v15" /></>,
  notebooks: <><rect x="5" y="3" width="15" height="16" rx="3" /><path d="M5 15h12M5 8H3M5 12H3M5 16H3M8 19v2h12" /></>,
  layers: <><path d="m12 3 10 5-10 5L2 8l10-5ZM2 12l10 5 10-5M2 16l10 5 10-5" /></>,
  note: <><path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9l-6-6Z" /><path d="M14 3v6h6M8 13h8M8 17h5" /></>,
  check: <><circle cx="12" cy="12" r="9" /><path d="m8 12 3 3 5-6" /></>,
  arrow: <path d="M5 12h14m-5-5 5 5-5 5" />,
  alert: <><circle cx="12" cy="12" r="9" /><path d="M12 7v6M12 17h.01" /></>,
  refresh: <><path d="M20 7v5h-5M4 17v-5h5" /><path d="M6.1 7a7 7 0 0 1 11.5-1L20 9M4 15l2.4 3A7 7 0 0 0 18 17" /></>,
  trash: <path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 10v7m4-7v7" />,
  download: <path d="M12 3v12m-4-4 4 4 4-4M5 16v4h14v-4" />,
  upload: <path d="M12 16V4m-4 4 4-4 4 4M5 16v4h14v-4" />,
  backup: <><rect x="4" y="5" width="16" height="14" rx="2" /><path d="M4 13h16m-4 3h1" /></>,
  more: <path d="M5 12h.01m6.99 0h.01m6.99 0h.01" strokeWidth="3" />,
  pin: <path d="m16 3 5 5-4 1-3 5v4l-3-3-6 6m6-6-5-5h4l5-3 1-4Z" />,
  archive: <><rect x="3" y="3" width="18" height="5" rx="1" /><path d="M5 8v12h14V8M10 12h4" /></>,
  copy: <><rect x="8" y="8" width="12" height="13" rx="2" /><path d="M16 8V3H3v13h5" /></>,
  template: <><rect x="3" y="3" width="18" height="18" rx="2" /><path d="M3 9h18M9 9v12" /></>,
};

export function Icon({ name, size = 22 }: { name: IconName; size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>;
}

