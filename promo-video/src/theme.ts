export const COLORS = {
  bg: '#0E0E10',
  desk: '#141416',
  surface: '#1C1C20',
  surfaceElevated: '#232328',
  border: 'rgba(255, 255, 255, 0.09)',
  borderStrong: 'rgba(255, 255, 255, 0.16)',
  text: '#F5F5F4',
  textMuted: '#A1A1AA',
  textDim: '#71717A',
  terracotta: '#D95D39',
  terracottaSoft: 'rgba(217, 93, 57, 0.16)',
  sage: '#2E7D6B',
  emerald: '#10B981',
  emeraldSoft: 'rgba(16, 185, 129, 0.16)',
  cobalt: '#3B6EA5',
  violet: '#8B5CF6',
  ochre: '#C48B28',
  amber: '#F59E0B',
  amberSoft: 'rgba(245, 158, 11, 0.16)',
  rose: '#E11D48',
  teal: '#0F766E'
} as const

export const FONT_SANS =
  '-apple-system, BlinkMacSystemFont, "SF Pro Display", "Inter", "Segoe UI", Roboto, sans-serif'

export const FONT_MONO =
  '"SF Mono", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace'

export interface DemoFolder {
  id: string
  name: string
  color: string
  hotkey?: number
  side: 'left' | 'right'
}

export const LEFT_FOLDERS: DemoFolder[] = [
  { id: 'shopping', name: 'Shopping', color: COLORS.terracotta, hotkey: 1, side: 'left' },
  { id: 'finances', name: 'Finances', color: COLORS.sage, hotkey: 2, side: 'left' },
  { id: 'utilities', name: 'Utilities', color: COLORS.ochre, hotkey: 3, side: 'left' },
  { id: 'kids', name: 'Kids', color: COLORS.violet, hotkey: 4, side: 'left' },
  { id: 'travel', name: 'Travel', color: COLORS.cobalt, hotkey: 5, side: 'left' }
]

export const RIGHT_FOLDERS: DemoFolder[] = [
  { id: 'receipts', name: 'Receipts', color: COLORS.teal, hotkey: 6, side: 'right' },
  { id: 'work', name: 'Work', color: COLORS.cobalt, side: 'right' },
  { id: 'house', name: 'House', color: COLORS.ochre, side: 'right' },
  { id: 'events', name: 'Events', color: COLORS.sage, side: 'right' },
  { id: 'personal', name: 'Personal', color: '#BE4B7B', side: 'right' }
]
