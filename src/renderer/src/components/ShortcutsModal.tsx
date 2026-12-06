import { Keyboard, Mic, X } from 'lucide-react'

interface ShortcutsModalProps {
  open: boolean
  onClose: () => void
}

const KEY_ROWS: Array<[string, string]> = [
  ['Space / M', 'Toggle always-listening offline Whisper'],
  ['1 – 9', 'Move stack to bound folder (click folder # badge or right-click to bind)'],
  ['/ or K', 'Quick folder picker (type to filter)'],
  ['← / →', 'Thumb through emails inside the current stack'],
  ['E', 'Pull out current email as a standalone outlier'],
  ['G', 'Group / split all emails from the same sender'],
  ['D / Backspace', 'Move card/stack to Gmail Trash'],
  ['A', 'Archive (remove from Inbox, keep existing labels)'],
  ['S', 'Skip stack for later'],
  ['⌘Z / Z', 'Undo last action'],
  ['F', 'Toggle Filter bar & Custom Stack builder'],
  ['N', 'Create new folder']
]

const VOICE_ROWS: Array<[string, string]> = [
  ['"<Folder name>"', 'Move entire stack to that folder (e.g. "shopping", "kids")'],
  ['"new folder <name>"', 'Create a new folder and immediately move this stack into it'],
  ['"delete" / "trash"', 'Move stack safely to Gmail Trash'],
  ['"archive" / "keep"', 'Remove from Inbox while keeping existing labels'],
  ['"skip" / "later"', 'Defer stack to the back of the queue'],
  ['"undo"', 'Reverse your last move or trash'],
  ['"next" / "previous"', 'Thumb through emails in the current stack'],
  ['"pull out" / "eject"', 'Pop current outlier out of the stack']
]

export function ShortcutsModal({ open, onClose }: ShortcutsModalProps) {
  if (!open) return null

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl rounded-3xl border border-stone-900/10 bg-white p-6 shadow-2xl dark:border-white/10 dark:bg-zinc-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h3 className="text-base font-semibold text-stone-900 dark:text-stone-100">
            Voice Commands &amp; Keyboard Shortcuts
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-stone-400 hover:bg-stone-100 hover:text-stone-700 dark:hover:bg-zinc-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-6 md:grid-cols-2">
          <div>
            <div className="mb-3 flex items-center gap-2 text-xs font-semibold tracking-wider text-stone-400 uppercase">
              <Mic className="h-3.5 w-3.5 text-[#D95D39]" />
              Offline Voice (Whisper)
            </div>
            <div className="space-y-2">
              {VOICE_ROWS.map(([cmd, desc]) => (
                <div key={cmd} className="rounded-xl bg-stone-50 px-3 py-2 dark:bg-zinc-800/60">
                  <div className="text-xs font-semibold text-stone-900 dark:text-stone-100">{cmd}</div>
                  <div className="mt-0.5 text-[11px] text-stone-500 dark:text-stone-400">{desc}</div>
                </div>
              ))}
            </div>
          </div>

          <div>
            <div className="mb-3 flex items-center gap-2 text-xs font-semibold tracking-wider text-stone-400 uppercase">
              <Keyboard className="h-3.5 w-3.5 text-[#D95D39]" />
              Keyboard Shortcuts
            </div>
            <div className="space-y-1.5">
              {KEY_ROWS.map(([keys, desc]) => (
                <div
                  key={keys}
                  className="flex items-center justify-between gap-3 rounded-xl px-2 py-1.5 text-xs"
                >
                  <span className="text-stone-600 dark:text-stone-300">{desc}</span>
                  <kbd className="shrink-0 rounded-md border border-stone-900/12 bg-stone-100 px-2 py-0.5 font-mono text-[10px] font-medium text-stone-700 dark:border-white/10 dark:bg-zinc-800 dark:text-stone-300">
                    {keys}
                  </kbd>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
