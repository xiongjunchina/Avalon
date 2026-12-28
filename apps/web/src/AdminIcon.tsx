const icons = {
  dash: 'M3 3h7v9H3zM14 3h7v5h-7zM3 16h7v5H3zM14 12h7v9h-7z',
  analytic: 'M3 3v18h18M7 16v-5M12 16V6M17 16V9M7 7l5-5 5 3 4-3',
  gear: 'M12 2 15 5 19 5 19 9 22 12 19 15 19 19 15 19 12 22 9 19 5 19 5 15 2 12 5 9 5 5 9 5Z M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0',
  people: 'M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0M2 20v-2a5 5 0 0 1 5-5h4a5 5 0 0 1 5 5v2M17 4a4 4 0 0 1 0 7M19 14q3 1 3 5',
  room: 'M2 9 12 3 22 9ZM5 12v7M10 12v7M15 12v7M20 12v7M2 21h20',
  ticket: 'M3 5h18v5a2 2 0 0 0 0 4v5H3v-5a2 2 0 0 0 0-4zM15 5v3m0 3v2m0 3v3',
  star: 'M12 2l3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1Z',
  shield: 'M12 2 3.5 6v5q0 7 8.5 11 8.5-4 8.5-11V6ZM8 12l3 3 5-6',
  trophy: 'M6 3h12v4q0 8-6 8T6 7ZM6 5H2q0 7 5 7M18 5h4q0 7-5 7M12 15v5M7 21h10',
  duel: 'M3 3l4 1 12 13-2 2L4 7ZM15 20l5-5M19 19l3 3M14 8l4-4 3-1-1 4-4 4M4 15l5 5M3 21l7-7',
  scroll: 'M5 4h12a3 3 0 0 1 3 3v11a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3V6a2 2 0 0 1 4 0v11H4M10 9h7M10 13h5',
  up: 'M3 17 9 11l4 4 8-10M14 5h7v7',
  again: 'M3 11a9 9 0 1 1 2 7M3 5v6h6M12 7v6l4 2',
  loop: 'M5 4v12h13M14 12l4 4-4 4M19 9V4H10',
  arrow: 'M9 5l7 7-7 7',
  cal: 'M4 5h16v16H4zM8 3v4m8-4v4M4 10h16',
  book: 'M3 6l9-3 9 3v12l-9 3-9-3zM3 6l9 3 9-3M12 9v12',
};

export type AdminIconName = keyof typeof icons;
export function AdminIcon({ name, size = 16 }: { name: AdminIconName; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="1.7"
      aria-hidden="true"
    >
      <path d={icons[name]} />
    </svg>
  );
}
export function AdminMark({ size = 26 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      aria-hidden="true"
      viewBox="0 0 32 32"
      stroke="#f6c56e"
      strokeWidth="1.6"
      strokeLinejoin="round"
      fill="none"
    >
      <path d="M3 4Q16 9 29 4L27 8Q16 12 5 8Z M2 14H30 M8 9L6 29H9L11 10 M24 9L26 29H23L21 10 M16 10V14 M5 25H10 M22 25H27" />
    </svg>
  );
}
