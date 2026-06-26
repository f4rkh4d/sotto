// Minimal line-icon set. Single source for all glyphs so stroke weight and
// sizing stay consistent. No emojis anywhere in the product.
type P = { size?: number; className?: string };
const base = (size: number, className?: string) => ({
  width: size, height: size, viewBox: "0 0 24 24", fill: "none",
  stroke: "currentColor", strokeWidth: 1.75, strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const, className
});

export const IconLock = ({ size = 18, className }: P) => (
  <svg {...base(size, className)}><rect x="4.5" y="10.5" width="15" height="10" rx="2" /><path d="M8 10.5V7a4 4 0 0 1 8 0v3.5" /></svg>
);
export const IconLockOpen = ({ size = 18, className }: P) => (
  <svg {...base(size, className)}><rect x="4.5" y="10.5" width="15" height="10" rx="2" /><path d="M8 10.5V7a4 4 0 0 1 7.5-2" /></svg>
);
export const IconTimer = ({ size = 18, className }: P) => (
  <svg {...base(size, className)}><circle cx="12" cy="13" r="7.5" /><path d="M12 9.5V13l2.5 1.5M9.5 3h5" /></svg>
);
export const IconSend = ({ size = 18, className }: P) => (
  <svg {...base(size, className)}><path d="M5 12h13M12 5l7 7-7 7" /></svg>
);
export const IconShield = ({ size = 18, className }: P) => (
  <svg {...base(size, className)}><path d="M12 3l7 3v5c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6l7-3Z" /><path d="M9 12l2 2 4-4" /></svg>
);
export const IconLogout = ({ size = 18, className }: P) => (
  <svg {...base(size, className)}><path d="M14 5H6a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h8M16 12H9m7 0-3-3m3 3-3 3" /></svg>
);
export const IconPlus = ({ size = 18, className }: P) => (
  <svg {...base(size, className)}><path d="M12 5v14M5 12h14" /></svg>
);
export const IconClose = ({ size = 18, className }: P) => (
  <svg {...base(size, className)}><path d="M6 6l12 12M18 6 6 18" /></svg>
);
export const IconCheck = ({ size = 18, className }: P) => (
  <svg {...base(size, className)}><path d="M5 12.5l4.5 4.5L19 7" /></svg>
);
export const IconChecks = ({ size = 18, className }: P) => (
  <svg {...base(size, className)}><path d="M2 12.5l4.5 4.5M11 12.5l4.5 4.5M9 13l8.5-8.5M22 6l-6 6" /></svg>
);
export const IconSearch = ({ size = 18, className }: P) => (
  <svg {...base(size, className)}><circle cx="11" cy="11" r="7" /><path d="M21 21l-4.3-4.3" /></svg>
);
export const IconBell = ({ size = 18, className }: P) => (
  <svg {...base(size, className)}><path d="M6 9a6 6 0 0 1 12 0c0 5 2 6 2 6H4s2-1 2-6" /><path d="M10 20a2 2 0 0 0 4 0" /></svg>
);
export const IconSettings = ({ size = 18, className }: P) => (
  <svg {...base(size, className)}><circle cx="12" cy="12" r="3" /><path d="M12 3v2.5M12 18.5V21M5.6 5.6l1.8 1.8M16.6 16.6l1.8 1.8M3 12h2.5M18.5 12H21M5.6 18.4l1.8-1.8M16.6 7.4l1.8-1.8" /></svg>
);
export const IconCopy = ({ size = 18, className }: P) => (
  <svg {...base(size, className)}><rect x="9" y="9" width="11" height="11" rx="2" /><path d="M5 15V6a2 2 0 0 1 2-2h9" /></svg>
);
export const IconImage = ({ size = 18, className }: P) => (
  <svg {...base(size, className)}><rect x="3.5" y="4.5" width="17" height="15" rx="2.5" /><circle cx="9" cy="10" r="1.6" /><path d="M5 18l5-5 3.5 3.5L16 14l3 4" /></svg>
);
export const IconUsers = ({ size = 18, className }: P) => (
  <svg {...base(size, className)}><circle cx="9" cy="9" r="3" /><path d="M3.5 19a5.5 5.5 0 0 1 11 0M16 6.2a3 3 0 0 1 0 5.6M17.5 19a5.5 5.5 0 0 0-2.2-4.4" /></svg>
);
export const IconBack = ({ size = 18, className }: P) => (
  <svg {...base(size, className)}><path d="M15 5l-7 7 7 7" /></svg>
);
export const IconReply = ({ size = 18, className }: P) => (
  <svg {...base(size, className)}><path d="M9 7L4 12l5 5M4 12h11a5 5 0 0 1 5 5v1" /></svg>
);
export const IconPencil = ({ size = 18, className }: P) => (
  <svg {...base(size, className)}><path d="M12 20h9" /><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" /></svg>
);
export const IconPaperclip = ({ size = 18, className }: P) => (
  <svg {...base(size, className)}><path d="M21 11.5l-8.5 8.5a5 5 0 0 1-7-7l8.5-8.5a3.5 3.5 0 0 1 5 5l-8.5 8.5a2 2 0 0 1-3-3l7.8-7.8" /></svg>
);
export const IconFile = ({ size = 18, className }: P) => (
  <svg {...base(size, className)}><path d="M14 3v5h5" /><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8Z" /></svg>
);
export const IconDownload = ({ size = 18, className }: P) => (
  <svg {...base(size, className)}><path d="M12 4v11m0 0l-4-4m4 4l4-4M5 19h14" /></svg>
);
export const IconSmile = ({ size = 18, className }: P) => (
  <svg {...base(size, className)}><circle cx="12" cy="12" r="9" /><path d="M8.5 14.5a4.5 4.5 0 0 0 7 0" /><path d="M9 9.5h.01M15 9.5h.01" /></svg>
);
export const IconMic = ({ size = 18, className }: P) => (
  <svg {...base(size, className)}><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" /></svg>
);
export const IconPlay = ({ size = 18, className }: P) => (
  <svg {...base(size, className)} fill="currentColor" stroke="none"><path d="M8 5.5v13l11-6.5z" /></svg>
);
export const IconPause = ({ size = 18, className }: P) => (
  <svg {...base(size, className)} fill="currentColor" stroke="none"><rect x="6.5" y="5" width="3.5" height="14" rx="1" /><rect x="14" y="5" width="3.5" height="14" rx="1" /></svg>
);
export const IconTrash = ({ size = 18, className }: P) => (
  <svg {...base(size, className)}><path d="M4 7h16M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2M6 7l1 13h10l1-13" /></svg>
);
export const IconPhone = ({ size = 18, className }: P) => (
  <svg {...base(size, className)}><path d="M5 4h3l2 5-2.5 1.5a11 11 0 0 0 5 5L19 13l2 5v3a1 1 0 0 1-1 1A16 16 0 0 1 4 6a1 1 0 0 1 1-1z" /></svg>
);
export const IconPhoneOff = ({ size = 18, className }: P) => (
  <svg {...base(size, className)}><path d="M3 3l18 18M10.7 5.3 8 4H5a1 1 0 0 0-1 1 16 16 0 0 0 3.5 9M15 15l4-2 2 5v3a1 1 0 0 1-1 1A16 16 0 0 1 9 18" /></svg>
);
export const IconMicOff = ({ size = 18, className }: P) => (
  <svg {...base(size, className)}><path d="M3 3l18 18M9 9v2a3 3 0 0 0 4.5 2.6M15 11V6a3 3 0 0 0-5.7-1.3M5 11a7 7 0 0 0 10.5 6M12 18v3" /></svg>
);
export const IconPin = ({ size = 18, className }: P) => (
  <svg {...base(size, className)}><path d="M12 17v5M9 3h6l-1 6 3 3H7l3-3-1-6Z" /></svg>
);
export const IconChevUp = ({ size = 18, className }: P) => (
  <svg {...base(size, className)}><path d="M6 15l6-6 6 6" /></svg>
);
export const IconChevDown = ({ size = 18, className }: P) => (
  <svg {...base(size, className)}><path d="M6 9l6 6 6-6" /></svg>
);
