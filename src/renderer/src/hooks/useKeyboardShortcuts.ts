import { useEffect } from 'react'

export interface KeyboardShortcutHandlers {
  disabled?: boolean
  onPrevInStack: () => void
  onNextInStack: () => void
  onEjectOutlier: () => void
  onToggleSenderExpand: () => void
  onTrash: () => void
  onArchive: () => void
  onSkip: () => void
  onUndo: () => void
  onToggleVoice: () => void
  onToggleFilter: () => void
  onOpenQuickMove: () => void
  onOpenNewFolder: () => void
  onMoveToFolderIndex: (index: number) => void
}

export function useKeyboardShortcuts(handlers: KeyboardShortcutHandlers) {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (handlers.disabled) return
      const target = e.target as HTMLElement | null
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return
      }

      // Cmd+Z / Ctrl+Z Undo
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        handlers.onUndo()
        return
      }

      // Cmd+K Quick folder picker
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        handlers.onOpenQuickMove()
        return
      }

      if (e.metaKey || e.ctrlKey || e.altKey) return

      const key = e.key
      if (key === 'ArrowLeft') {
        e.preventDefault()
        handlers.onPrevInStack()
      } else if (key === 'ArrowRight') {
        e.preventDefault()
        handlers.onNextInStack()
      } else if (key === 'e' || key === 'E') {
        e.preventDefault()
        handlers.onEjectOutlier()
      } else if (key === 'g' || key === 'G') {
        e.preventDefault()
        handlers.onToggleSenderExpand()
      } else if (key === 'd' || key === 'D' || key === 'Backspace') {
        e.preventDefault()
        handlers.onTrash()
      } else if (key === 'a' || key === 'A') {
        e.preventDefault()
        handlers.onArchive()
      } else if (key === 's' || key === 'S') {
        e.preventDefault()
        handlers.onSkip()
      } else if (key === 'z' || key === 'Z') {
        e.preventDefault()
        handlers.onUndo()
      } else if (key === 'm' || key === 'M' || key === ' ') {
        e.preventDefault()
        handlers.onToggleVoice()
      } else if (key === '/' || key === 'k' || key === 'K') {
        e.preventDefault()
        handlers.onOpenQuickMove()
      } else if (key === 'n' || key === 'N') {
        e.preventDefault()
        handlers.onOpenNewFolder()
      } else if (key === 'f' || key === 'F') {
        e.preventDefault()
        handlers.onToggleFilter()
      } else if (key >= '1' && key <= '9') {
        e.preventDefault()
        handlers.onMoveToFolderIndex(Number(key) - 1)
      }
    }

    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [handlers])
}
