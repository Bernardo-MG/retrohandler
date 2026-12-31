const paths = {
  overview: 'M12 11v6M12 7h.01M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0',
  files: 'M14 2H6v20h12V6zM14 2v5h5',
  identification: 'M3 6a9 3 0 1 0 18 0 9 3 0 1 0-18 0M3 6v12a9 3 0 0 0 18 0V6M3 12a9 3 0 0 0 18 0',
  artwork: 'M3 3h18v18H3zM3 17l6-6 4 4 3-3 5 5M8 7h.01',
  boxart: 'M5 3h14v18H5zM8 3v18M11 7h5v6h-5z',
  screenshot: 'M3 3h18v14H3zM12 17v4M8 21h8',
  title_screen: 'M5 7h14l3 9-3 2-4-4H9l-4 4-3-2zM7 9v4M5 11h4M16 10h.01M19 12h.01',
  logo: 'M4 5h16M12 5v15M8 20h8',
  fanart: 'M3 3h18v18H3zM3 17l6-6 4 4 3-3 5 5',
  mix: 'M7 3h14v14M3 7h14v14H3zM3 17l5-5 5 5 4-4',
  close: 'M6 6l12 12M18 6 6 18',
  edit: 'M4 20l4-1L20 7l-4-4L4 15zM14 5l4 4',
  search: 'M18 11a7 7 0 1 1-14 0 7 7 0 0 1 14 0M16 16l5 5',
  download: 'M12 3v12M7 10l5 5 5-5M4 16v5h16v-5',
  archive: 'M4 3h16v18H4zM10 3v3h4v3h-4v3h4v3h-4'
};

export function InspectorIcon({ name, size = 16 }: { name: keyof typeof paths; size?: number }) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={paths[name]} />
    </svg>
  );
}
