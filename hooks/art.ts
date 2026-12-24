import type { Mood } from './activity'

export type Picture = Mood | 'app'

// Drawn on a 64 by 64 grid: a color, then lines and dots in it.
const PICTURES: Record<Picture, { tint: string; lines: string; dots?: string }> = {
  app: {
    tint: '#a5b4fc',
    lines: '<circle cx="30" cy="30" r="15"/>',
    dots: '<circle cx="44" cy="44" r="11.5" fill="#1b1d25"/><circle cx="44" cy="44" r="7.5" fill="#4ade80"/>',
  },
  thinking: {
    tint: '#a78bfa',
    lines: '',
    dots: '<circle cx="15" cy="36" r="6" opacity=".5"/><circle cx="32" cy="28" r="6" opacity=".78"/><circle cx="49" cy="36" r="6"/>',
  },
  reading: {
    tint: '#60a5fa',
    lines: '<path d="M32 21c-5-4-12-5-18-3v27c6-2 13-1 18 3 5-4 12-5 18-3V18c-6-2-13-1-18 3z"/><path d="M32 21v27"/>',
  },
  editing: {
    tint: '#fb923c',
    lines: '<path d="M40 15l9 9-25 25-12 3 3-12z"/><path d="M34 21l9 9"/>',
  },
  running: {
    tint: '#4ade80',
    lines: '<path d="M15 20l12 12-12 12"/><path d="M34 45h15"/>',
  },
  browsing: {
    tint: '#22d3ee',
    lines: '<circle cx="28" cy="28" r="13"/><path d="M38 38l12 12"/>',
  },
  delegating: {
    tint: '#f472b6',
    lines: '<path d="M32 21v22M32 32H16v9M32 32h16v9"/>',
    dots: '<circle cx="32" cy="17" r="6"/><circle cx="16" cy="46" r="5.5"/><circle cx="32" cy="46" r="5.5"/><circle cx="48" cy="46" r="5.5"/>',
  },
  connected: {
    tint: '#2dd4bf',
    lines: '<path d="M27 37l10-10"/><path d="M30 21l5-5a9.2 9.2 0 0113 13l-5 5"/><path d="M34 43l-5 5a9.2 9.2 0 01-13-13l5-5"/>',
  },
  waiting: {
    tint: '#facc15',
    lines: '<rect x="14" y="14" width="36" height="36" rx="10"/><path d="M24 33l6 6 11-13"/>',
  },
  resting: {
    tint: '#94a3b8',
    lines: '<path d="M49 37A18.5 18.5 0 1127 15a14.5 14.5 0 0022 22z"/>',
  },
}

/** A picture as an SVG document: rounded in the pane, square for Discord, which rounds it. */
export function drawing(picture: Picture, isSquare = false): string {
  const { tint, lines, dots = '' } = PICTURES[picture]

  return (
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">' +
    '<defs><radialGradient id="glow" cx="22%" cy="14%" r="105%">' +
    `<stop offset="0" stop-color="${tint}" stop-opacity=".42"/>` +
    `<stop offset="1" stop-color="${tint}" stop-opacity=".05"/></radialGradient></defs>` +
    `<rect width="64" height="64" rx="${isSquare ? 0 : 14}" fill="#15161c"/>` +
    `<rect width="64" height="64" rx="${isSquare ? 0 : 14}" fill="url(#glow)"/>` +
    `<g fill="none" stroke="${tint}" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round">${lines}</g>` +
    `<g fill="${tint}">${dots}</g></svg>`
  )
}
