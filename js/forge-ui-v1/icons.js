const strokes = {
  home: 'm3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z',
  compass: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0z M16 8l-2 6-6 2 2-6z',
  library: 'M4 4h4v16H4z M10 4h4v16h-4z M16 5l3-1 4 15-3 1z',
  user: 'M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2 M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0z',
  bell: 'M18 8a6 6 0 0 0-12 0c0 7-3 8-3 9h18c0-1-3-2-3-9 M10 21h4',
  menu: 'M3 5h18v14H3z M9 5v14',
  search: 'M16 10a6 6 0 1 1-12 0 6 6 0 0 1 12 0z m-1.5 4.5L21 21',
  download: 'M12 3v12 m-5-5 5 5 5-5 M4 16v5h16v-5',
  chevron: 'm6 9 6 6 6-6',
  'arrow-left': 'M20 12H5 m6-6-6 6 6 6',
  send: 'M22 2 9 15 M22 2l-7 20-4-9-9-4z',
  repeat: 'm17 2 4 4-4 4 M3 11V9a3 3 0 0 1 3-3h15 M7 22l-4-4 4-4 M21 13v2a3 3 0 0 1-3 3H3',
  quote: 'M21 11a9 8 0 0 1-8.9 8H8l-5 2 1-5a9 8 0 1 1 17-5z M8 9h2v3H8z M14 9h2v3h-2z',

  arrow: 'M4 12h15 m-6-6 6 6-6 6',
  ext: 'M7 17 17 7 M7 7h10v10',
  plus: 'M12 5v14 M5 12h14',
  pen: 'm4 20 4-1L20 7l-3-3L5 16z M14 7l3 3',
  link: 'M10 13a4 4 0 0 0 6 0l4-4a4 4 0 0 0-6-6l-2 2 M14 11a4 4 0 0 0-6 0l-4 4a4 4 0 0 0 6 6l2-2',
  globe: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0z M2 12h20 M12 2c5 5 5 15 0 20-5-5-5-15 0-20z',
  film: 'M3 8h18v12H3z M3 8l-1-4 17-3 1 4z M7 3l3 4 m4-5 3 4 M3 12h18',
  book: 'M3 4h7a2 2 0 0 1 2 2v14c-1-2-4-2-9-2z M21 4h-7a2 2 0 0 0-2 2v14c1-2 4-2 9-2z',
  board: 'M3 4h18v16H3z M9 4v16 m6-16v16 M5 8h2 m4 3h2 m4-4h2',
  coffee: 'M4 8h13v7a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5z M17 9h2a2 2 0 1 1 0 4h-2 M8 2v3 m4-3v3',
  heart: 'M20 5a5 5 0 0 0-8 1 5 5 0 0 0-8-1c-4 4 1 10 8 15 7-5 12-11 8-15z',
  lock: 'M5 11h14v10H5z M8 11V7a4 4 0 0 1 8 0v4 M12 15v2',
  chat: 'M21 11a9 8 0 0 1-9 8H8l-5 2 1-5a9 8 0 1 1 17-5z',
  pin: 'M16 3l5 5-4 2-3 5-5-5 5-3z M9 15l-5 5 M8 11l5 5',
  'badge-check': 'M3.85 8.62a4 4 0 0 1 4.78-4.76 4 4 0 0 1 6.74 0 4 4 0 0 1 4.78 4.77 4 4 0 0 1 0 6.74 4 4 0 0 1-4.78 4.77 4 4 0 0 1-6.74 0 4 4 0 0 1-4.78-4.77 4 4 0 0 1 0-6.75z M9 12l2 2 4-4',
  'code-xml': 'm18 16 4-4-4-4 M6 8l-4 4 4 4 M14.5 4l-5 16',
  'shield-check': 'M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.68 0C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.2 1.2 0 0 1 1.52 0C14.5 3.8 17 5 19 5a1 1 0 0 1 1 1z m-11-1 2 2 4-4',
  award: 'M18 8a6 6 0 1 1-12 0 6 6 0 0 1 12 0z M8.2 12.6 6 22l6-3 6 3-2.2-9.4',
  'chart-no-axes-column': 'M8 20v-9 M16 20V4 M12 20v-5',
  'file-stack': 'M16 2H8a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V6z M16 2v4h4 M4 6v14a2 2 0 0 0 2 2h10',
  'eye-off': 'm3 3 18 18 M10.6 10.7a2 2 0 0 0 2.7 2.7 M9 5.5c1-.4 2-.5 3-.5 5 0 9 4 10 7a10 10 0 0 1-2 3 M6 6C4 7 2 10 2 12c1 3 5 7 10 7 1.6 0 3-.3 4.4-1',
  'trash-2': 'M3 6h18 M8 6V4h8v2 M5 6l1 14a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2l1-14 M10 10v7 M14 10v7',
  minus: 'M5 12h14',
  'rotate-ccw': 'M3 12a9 9 0 1 1 3 6.7 M3 8v4h4',
  bookmark: 'M6 3h12v18l-6-4-6 4z',
  share: 'M12 15V3 M8 7l4-4 4 4 M6 10H4v11h16V10h-2',
  more: 'M5 12h.1 m6.9 0h.1 m6.9 0h.1',
  close: 'm6 6 12 12 M6 18 18 6',
  star: 'm12 2 3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1z',
  flag: 'M4 22V4c5-5 10 5 16 0v11c-6 5-11-5-16 0',
  focus: 'M9 3H3v6 m12-6h6v6 M3 15v6h6 m12-6v6h-6',
  settings: 'M5 4v16 M12 4v16 M19 4v16 M3 9h4 m3 6h4 m3-7h4',
  inbox: 'm3 14 3-9h12l3 9v6H3z m0 0h5l2 2h4l2-2h5',
  moon: 'M20 15a9 9 0 0 1-11-11 9 9 0 1 0 11 11z',
  clock: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0z M12 6v6l4 2',
};

export function icon(name, size = 20) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  const path = document.createElementNS(ns, 'path');
  for (const [key, value] of Object.entries({
    viewBox: '0 0 24 24', width: size, height: size, fill: 'none', stroke: 'currentColor',
    'stroke-width': name === 'more' ? 3 : 1.65, 'stroke-linecap': 'round', 'stroke-linejoin': 'round',
    'aria-hidden': 'true',
  })) svg.setAttribute(key, value);
  path.setAttribute('d', strokes[name] ?? strokes.book);
  svg.append(path);
  return svg;
}
export const badgeInfo = {
  official: ['Official', '#005F63', 'badge-check', 'Official ForgeStudios account.'],
  verified: ['Verified', '#3B82F6', 'badge-check', 'Verified identity.'],
  developer: ['Developer', '#8B5CF6', 'code-xml', 'ForgeStudios developer.'],
  moderator: ['Moderator', '#22A06B', 'shield-check', 'Community moderator.'],
  earlySupporter: ['Early Supporter', '#D4A017', 'star', 'Recognized early supporter.'],
  featuredCreator: ['Featured Creator', '#E87932', 'award', 'Recognized or featured creator.'],
  supporter: ['Supporter', '#EC4899', 'heart', 'Financial supporter of ForgeStudios.'],
};

