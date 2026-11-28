export const CAP_COLOR = '#090A0F'
export const LOGO_INDIGO = '#4f46e5'
export const LOGO_VIOLET = '#7c5cf6'
export const LOGO_ORANGE = '#f0814a'
export const BOY_CAP_COLORS: Record<string, string> = { K: CAP_COLOR, I: LOGO_INDIGO, V: LOGO_VIOLET, O: LOGO_ORANGE }

export const BOY_CAP_ROWS = {
  front: [
    '....KKKKKK....',
    '..KKKKKKKKKK..',
    '.KKKKKKKKKKKK.',
    'KKKKIVKKVOKKKK',
    'KKKIKKVVKKOKKK',
    'KKKKIVKKVOKKKK',
    '.KKKKKKKKKKKK.',
  ],
  side: [
    '...KKKKKK...',
    '.KKKKKKKKK..',
    'KKKKKKKKKKK.',
    'KKKIVVOKKKKK',
    'KKIKVVKOKKKK',
    'KKKIVVOKKKKK',
    'KKKKKKKKKKKK',
  ],
} as const

export type CapView = 'front' | 'side'
export function boyCapPixels(view: CapView): { x: number; y: number; color: string }[] {
  const out: { x: number; y: number; color: string }[] = []
  BOY_CAP_ROWS[view].forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const color = BOY_CAP_COLORS[row[x]]
      if (color) out.push({ x, y, color })
    }
  })
  return out
}
