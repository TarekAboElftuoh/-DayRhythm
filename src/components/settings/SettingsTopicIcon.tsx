import React from 'react';

/** Soft aqua fill behind the linework; the token already differs per theme. */
const tint = { fill: 'var(--dr-aqua)', fillOpacity: 0.24, stroke: 'none' } as const;

const GLYPHS = {
  sun: (
    <>
      <circle cx="12" cy="12" r="4" {...tint} />
      <circle cx="12" cy="12" r="4" />
      <path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4" />
    </>
  ),
  account: (
    <>
      <circle cx="12" cy="8" r="4" {...tint} />
      <circle cx="12" cy="8" r="4" />
      <path d="M4.5 20.5c.8-3.8 3.8-5.8 7.5-5.8s6.7 2 7.5 5.8" />
    </>
  ),
  alerts: (
    <>
      <path d="M6 16.5V11a6 6 0 0 1 12 0v5.5Z" {...tint} />
      <path d="M4 17h16M6 17v-6a6 6 0 0 1 12 0v6M10 20.5h4M12 3v2" />
    </>
  ),
  appearance: (
    <>
      <path d="M12 3.5a8.5 8.5 0 0 1 0 17Z" {...tint} />
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 3.5v17" />
    </>
  ),
  days: (
    <>
      <rect x="13" y="13" width="4.5" height="4.5" rx="1.2" {...tint} fillOpacity={0.55} />
      <rect x="3.5" y="5" width="17" height="15.5" rx="3" />
      <path d="M3.5 10h17M8 3v4M16 3v4" />
    </>
  ),
  memory: (
    <>
      <path d="M12 7c2-1.8 5-2.2 8.5-1.5V18c-3.5-.7-6.5-.3-8.5 1.5Z" {...tint} />
      <path d="M12 7C10 5.2 7 4.8 3.5 5.5V18c3.5-.7 6.5-.3 8.5 1.5 2-1.8 5-2.2 8.5-1.5V5.5C17 4.8 14 5.2 12 7ZM12 7v12.5" />
    </>
  ),
  location: (
    <>
      <circle cx="12" cy="10" r="2.5" {...tint} fillOpacity={0.55} />
      <circle cx="12" cy="10" r="2.5" />
      <path d="M12 21c-4.2-4-6.5-7.4-6.5-11a6.5 6.5 0 0 1 13 0c0 3.6-2.3 7-6.5 11Z" />
    </>
  ),
  prayer: (
    <>
      <path d="M6.5 12.5C6.5 9 9.5 8.2 12 5.8c2.5 2.4 5.5 3.2 5.5 6.7Z" {...tint} />
      <path d="M6.5 12.5C6.5 9 9.5 8.2 12 5.8c2.5 2.4 5.5 3.2 5.5 6.7ZM12 3v2.8M6.5 12.5v8M17.5 12.5v8M3.5 20.5h17M10 20.5v-2.8a2 2 0 0 1 4 0v2.8" />
    </>
  ),
  shield: (
    <>
      <path d="M12 3 19.5 6v5.5c0 4.7-3.1 8-7.5 9.5-4.4-1.5-7.5-4.8-7.5-9.5V6Z" />
      <path d="M13.2 8a4 4 0 1 0 2.8 5.8 3.4 3.4 0 0 1-2.8-5.8Z" {...tint} fillOpacity={0.55} />
      <path d="M13.2 8a4 4 0 1 0 2.8 5.8 3.4 3.4 0 0 1-2.8-5.8Z" />
    </>
  ),
  sleep: (
    <>
      <path d="M11 11h6.5a3.5 3.5 0 0 1 3.5 3.5V16H11Z" {...tint} />
      <path d="M3 5.5v14M3 16h18M21 19.5v-5a3.5 3.5 0 0 0-3.5-3.5H11v5" />
      <circle cx="7" cy="12" r="1.8" />
    </>
  ),
  water: (
    <>
      <path d="M5.8 14h12.4a6.2 6.2 0 0 1-12.4 0Z" {...tint} fillOpacity={0.4} />
      <path d="M12 3.5c3.4 3.8 6.2 7.1 6.2 10.5a6.2 6.2 0 0 1-12.4 0c0-3.4 2.8-6.7 6.2-10.5Z" />
    </>
  ),
  charging: (
    <>
      <rect x="3" y="7" width="16" height="10" rx="3" {...tint} />
      <rect x="3" y="7" width="16" height="10" rx="3" />
      <path d="M21.5 10.5v3M12 9.5 9 12.5h4l-3 3" />
    </>
  ),
  system: (
    <>
      <circle cx="12" cy="12" r="3" {...tint} fillOpacity={0.55} />
      <path d="M4.5 11a7.5 7.5 0 0 1 13-4.2L19.5 9M19.5 4.5V9H15M19.5 13a7.5 7.5 0 0 1-13 4.2L4.5 15M4.5 19.5V15H9" />
    </>
  ),
  widgets: (
    <>
      <rect x="13.5" y="3.5" width="7" height="7" rx="2" {...tint} fillOpacity={0.45} />
      <rect x="3.5" y="3.5" width="7" height="7" rx="2" />
      <rect x="13.5" y="3.5" width="7" height="7" rx="2" />
      <rect x="3.5" y="13.5" width="17" height="7" rx="2" />
    </>
  ),
  localAi: (
    <>
      <rect x="6" y="6" width="12" height="12" rx="3" {...tint} />
      <rect x="6" y="6" width="12" height="12" rx="3" />
      <path d="M9.5 3v3M14.5 3v3M9.5 18v3M14.5 18v3M3 9.5h3M3 14.5h3M18 9.5h3M18 14.5h3M12 9.5v5M9.5 12h5" />
    </>
  ),
  voice: (
    <>
      <rect x="9" y="3.5" width="6" height="10" rx="3" {...tint} />
      <rect x="9" y="3.5" width="6" height="10" rx="3" />
      <path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3M9 21h6" />
    </>
  ),
} satisfies Record<string, React.ReactNode>;

export type SettingsTopic = keyof typeof GLYPHS;

/** Decorative 20px topic mark in a fixed slot, so section titles line up. */
export const SettingsTopicIcon: React.FC<{ topic: SettingsTopic }> = ({ topic }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={1.65}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    data-settings-topic={topic}
    className="h-5 w-5 shrink-0"
  >
    {GLYPHS[topic]}
  </svg>
);
