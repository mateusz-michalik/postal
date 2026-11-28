import { AnimatePresence, motion } from 'framer-motion'
import { CheckCircle2, Undo2 } from 'lucide-react'

export interface ToastItem {
  id: string
  message: string
  accentColor?: string
  canUndo?: boolean
}

interface ToastOverlayProps {
  toast: ToastItem | null
  onUndo: () => void
}

export function ToastOverlay({ toast, onUndo }: ToastOverlayProps) {
  return (
    <div className="pointer-events-none fixed bottom-24 left-1/2 z-40 -translate-x-1/2">
      <AnimatePresence mode="wait">
        {toast && (
          <motion.div
            key={toast.id}
            initial={{ opacity: 0, y: 14, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.96 }}
            transition={{ duration: 0.18 }}
            className="pointer-events-auto flex items-center gap-3 rounded-full border border-stone-900/12 bg-stone-900/95 px-4 py-2 text-xs font-medium text-white shadow-xl backdrop-blur-md dark:border-white/15 dark:bg-stone-100/95 dark:text-stone-900"
          >
            <CheckCircle2
              className="h-4 w-4 shrink-0"
              style={{ color: toast.accentColor || '#34D399' }}
            />
            <span>{toast.message}</span>
            {toast.canUndo && (
              <button
                type="button"
                onClick={onUndo}
                className="ml-1 inline-flex items-center gap-1 rounded-full bg-white/15 px-2.5 py-0.5 text-[11px] font-semibold transition hover:bg-white/25 dark:bg-black/10 dark:hover:bg-black/20"
              >
                <Undo2 className="h-3 w-3" />
                Undo
              </button>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
