import type { SVGProps } from 'react'

import { symbols } from './symbols'

const paths = {
  ...symbols,
  close: 'M6 6l12 12M18 6 6 18',
  next: 'm9 5 7 7-7 7',
  previous: 'm15 5-7 7 7 7',
  locate: 'M12 2v4m0 12v4M2 12h4m12 0h4M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0M14 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
  expand: 'M4 10V4h6m4 0h6v6m0 4v6h-6m-4 0H4v-6',
  compass: 'M3 11 21 3l-8 18-2-8z',
  photos: 'M7 3h12a2 2 0 012 2v12H7zM3 7v14h14M7 14l5-5 4 4 2-2 3 3M17 7h.1',
  map: 'M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3z M9 3v15 M15 6v15',
  book: 'M12 6v15 M3 4c5-1 7 0 9 2 2-2 4-3 9-2v15c-5-1-7 0-9 2-2-2-4-3-9-2z',
  calendar: 'M7 3v4 M17 3v4 M3 10h18 M5 5h14a2 2 0 012 2v12a2 2 0 01-2 2H5a2 2 0 01-2-2V7a2 2 0 012-2z',
  heart: 'M20.8 5.6a5.4 5.4 0 00-7.6 0L12 6.8l-1.2-1.2a5.4 5.4 0 00-7.6 7.6L12 22l8.8-8.8a5.4 5.4 0 000-7.6z',
  upload: 'M12 16V4 M7 9l5-5 5 5 M4 15v4a1 1 0 001 1h14a1 1 0 001-1v-4',
  lock: 'M7 10V7a5 5 0 0110 0v3 M6 10h12a2 2 0 012 2v7a2 2 0 01-2 2H6a2 2 0 01-2-2v-7a2 2 0 012-2z M12 14v3',
  arrow: 'M4 12h16 M14 6l6 6-6 6',
  back: 'M20 12H4 M10 6l-6 6 6 6',
  search: 'M21 21l-5-5 M18 11a7 7 0 11-14 0 7 7 0 0114 0z',
  list: 'M8 6h12 M8 12h12 M8 18h12 M4 6h.01 M4 12h.01 M4 18h.01',
  pin: 'M20 9c0 6-8 12-8 12S4 15 4 9a8 8 0 1116 0z M15 9a3 3 0 11-6 0 3 3 0 016 0z',
  plus: 'M5 12h14 M12 5v14',
  minus: 'M5 12h14',
  chevron: 'M6 9l6 6 6-6',
}
export type IconName = keyof typeof paths

export function Icon({ name, ...props }: SVGProps<SVGSVGElement> & { name: IconName }) {
  return <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor"
    strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
    <path d={paths[name]} />
  </svg>
}
