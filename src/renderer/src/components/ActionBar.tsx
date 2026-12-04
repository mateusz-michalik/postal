import { motion } from 'framer-motion'
import { Archive, Loader2, Mic, MicOff, SkipForward, Trash2, Undo2 } from 'lucide-react'
import type { VoiceMatchResult, WhisperState } from '@shared/types'

export const TRASH_TARGET_ID = '__TRASH__'
export const ARCHIVE_TARGET_ID = '__ARCHIVE__'

interface ActionBarProps {
  voiceEnabled: boolean
  whisperState: WhisperState
  micActive: boolean
  isSpeaking: boolean
  isTranscribing: boolean
  audioLevel: number
  lastVoiceResult: (VoiceMatchResult & { timestamp: number }) | null
  micError: string | null
  undoCount: number
  hoveredTargetId: string | null
  pulsedTargetId: string | null
  draggingCount: number
  disabled: boolean
  onToggleVoice: () => void
  onTrash: () => void
  onArchive: () => void
  onSkip: () => void
  onUndo: () => void
  registerDropTarget: (id: string, el: HTMLElement | null) => void
}

export function ActionBar({
  voiceEnabled,
  whisperState,
  micActive,
  isSpeaking,
  isTranscribing,
  audioLevel,
  lastVoiceResult,
  micError,
  undoCount,
  hoveredTargetId,
  pulsedTargetId,
  draggingCount,
  disabled,
  onToggleVoice,
  onTrash,
  onArchive,
  onSkip,
  onUndo,
  registerDropTarget
}: ActionBarProps) {
  const trashHovered = hoveredTargetId === TRASH_TARGET_ID
  const trashPulsed = pulsedTargetId === TRASH_TARGET_ID
  const archiveHovered = hoveredTargetId === ARCHIVE_TARGET_ID
  const archivePulsed = pulsedTargetId === ARCHIVE_TARGET_ID

  const isLoadingModel =
    voiceEnabled && (whisperState.status === 'downloading' || whisperState.status === 'loading')

  return (
    <footer className="relative z-20 flex shrink-0 items-center justify-between gap-4 border-t border-stone-900/8 bg-white/80 px-6 py-3.5 backdrop-blur-md dark:border-white/8 dark:bg-zinc-900/80">
      {/* Left: Trash Drop Zone */}
      <motion.button
        ref={(el) => registerDropTarget(TRASH_TARGET_ID, el)}
        type="button"
        disabled={disabled}
        onClick={onTrash}
        animate={
          trashPulsed
            ? { scale: [1, 1.09, 1] }
            : trashHovered
              ? { scale: 1.07, y: -4 }
              : { scale: 1, y: 0 }
        }
        className={`flex items-center gap-2.5 rounded-2xl border px-4 py-2.5 text-sm font-medium transition disabled:opacity-40 ${
          trashHovered || trashPulsed
            ? 'border-rose-500 bg-rose-500 text-white shadow-lg shadow-rose-500/25'
            : 'border-rose-500/20 bg-rose-50/80 text-rose-700 hover:border-rose-500/45 hover:bg-rose-100/80 dark:border-rose-500/25 dark:bg-rose-950/35 dark:text-rose-300 dark:hover:bg-rose-950/60'
        }`}
      >
        <Trash2 className="h-4 w-4" />
        <span>
          {trashHovered && draggingCount > 0 ? `Trash ${draggingCount}` : 'Trash'}
        </span>
        <kbd className="rounded bg-black/8 px-1.5 py-0.5 font-mono text-[10px] dark:bg-white/10">
          D
        </kbd>
      </motion.button>

      {/* Center: Offline Local Whisper Voice HUD */}
      <div className="flex flex-col items-center gap-1.5">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onToggleVoice}
            className={`relative flex items-center gap-2.5 rounded-full px-5 py-2.5 text-sm font-semibold shadow-sm transition-all ${
              voiceEnabled
                ? isSpeaking
                  ? 'bg-[#D95D39] text-white shadow-md shadow-[#D95D39]/35 ring-4 ring-[#D95D39]/25'
                  : 'bg-stone-900 text-white hover:bg-stone-800 dark:bg-stone-100 dark:text-stone-900 dark:hover:bg-stone-200'
                : 'border border-stone-900/12 bg-white text-stone-800 hover:border-stone-900/25 hover:bg-stone-50 dark:border-white/12 dark:bg-zinc-800 dark:text-stone-100 dark:hover:bg-zinc-700'
            }`}
          >
            {isLoadingModel ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : voiceEnabled ? (
              <Mic className="h-4 w-4" />
            ) : (
              <MicOff className="h-4 w-4 text-stone-400" />
            )}

            <span>
              {isLoadingModel
                ? whisperState.status === 'downloading'
                  ? `Downloading Whisper (${whisperState.progress}%)`
                  : 'Loading offline Whisper...'
                : voiceEnabled
                  ? isTranscribing
                    ? 'Matching...'
                    : isSpeaking
                      ? 'Hearing you...'
                      : 'Listening (Offline)'
                  : 'Start Voice'}
            </span>

            {/* Live animated voice bars */}
            {voiceEnabled && micActive && (
              <span className="ml-0.5 flex h-4 items-center gap-0.5" aria-hidden>
                {[0.55, 0.9, 1.0, 0.8, 0.5].map((mult, idx) => {
                  const h = Math.max(4, Math.min(16, 4 + audioLevel * 16 * mult))
                  return (
                    <span
                      key={idx}
                      className={`w-0.5 rounded-full transition-all duration-75 ${
                        isSpeaking
                          ? 'bg-white'
                          : 'bg-emerald-400 dark:bg-emerald-600'
                      }`}
                      style={{ height: `${h}px` }}
                    />
                  )
                })}
              </span>
            )}

            {!voiceEnabled && (
              <kbd className="ml-0.5 rounded bg-stone-100 px-1.5 py-0.5 font-mono text-[10px] font-normal text-stone-400 dark:bg-zinc-700 dark:text-stone-400">
                Space
              </kbd>
            )}
          </button>
        </div>

        {/* Status / Last transcript feedback line */}
        <div className="h-4 text-center text-[11px]">
          {micError ? (
            <span className="font-medium text-rose-600 dark:text-rose-400">{micError}</span>
          ) : lastVoiceResult && Date.now() - lastVoiceResult.timestamp < 8000 ? (
            lastVoiceResult.matched ? (
              <span className="font-medium text-emerald-700 dark:text-emerald-400">
                Heard &ldquo;{lastVoiceResult.normalizedTranscript}&rdquo; →{' '}
                {lastVoiceResult.kind === 'create_folder'
                  ? `+ ${lastVoiceResult.newFolderName}`
                  : lastVoiceResult.folderName || lastVoiceResult.kind}
              </span>
            ) : (
              <span className="text-stone-400 dark:text-stone-500">
                Ignored &ldquo;{lastVoiceResult.normalizedTranscript}&rdquo; (no matching folder)
              </span>
            )
          ) : voiceEnabled && micActive ? (
            <span className="text-stone-400 dark:text-stone-500">
              Say a folder name, &ldquo;new folder …&rdquo;, &ldquo;delete&rdquo;, &ldquo;archive&rdquo;, or &ldquo;undo&rdquo; · 100% local
            </span>
          ) : (
            <span className="text-stone-400 dark:text-stone-500">
              Offline Whisper voice · or drag card to any folder on the edges
            </span>
          )}
        </div>
      </div>

      {/* Right: Archive Drop Zone + Skip + Undo */}
      <div className="flex items-center gap-2">
        <button
          type="button"
          disabled={disabled}
          onClick={onSkip}
          className="flex items-center gap-1.5 rounded-2xl border border-stone-900/10 bg-white px-3 py-2.5 text-xs font-medium text-stone-600 transition hover:bg-stone-100 hover:text-stone-900 disabled:opacity-40 dark:border-white/10 dark:bg-zinc-800 dark:text-stone-300 dark:hover:bg-zinc-700"
          title="Skip for now (S)"
        >
          <SkipForward className="h-3.5 w-3.5" />
          <span className="hidden lg:inline">Skip</span>
          <kbd className="rounded bg-stone-100 px-1 py-0.5 font-mono text-[10px] text-stone-400 dark:bg-zinc-700">
            S
          </kbd>
        </button>

        <motion.button
          ref={(el) => registerDropTarget(ARCHIVE_TARGET_ID, el)}
          type="button"
          disabled={disabled}
          onClick={onArchive}
          animate={
            archivePulsed
              ? { scale: [1, 1.09, 1] }
              : archiveHovered
                ? { scale: 1.07, y: -4 }
                : { scale: 1, y: 0 }
          }
          className={`flex items-center gap-2 rounded-2xl border px-3.5 py-2.5 text-sm font-medium transition disabled:opacity-40 ${
            archiveHovered || archivePulsed
              ? 'border-emerald-600 bg-emerald-600 text-white shadow-lg shadow-emerald-600/25'
              : 'border-emerald-600/20 bg-emerald-50/80 text-emerald-800 hover:border-emerald-600/45 hover:bg-emerald-100/80 dark:border-emerald-500/25 dark:bg-emerald-950/35 dark:text-emerald-300 dark:hover:bg-emerald-950/60'
          }`}
          title="Remove from Inbox while keeping existing labels (A)"
        >
          <Archive className="h-4 w-4" />
          <span>{archiveHovered && draggingCount > 0 ? `Archive ${draggingCount}` : 'Archive'}</span>
          <kbd className="rounded bg-black/8 px-1.5 py-0.5 font-mono text-[10px] dark:bg-white/10">
            A
          </kbd>
        </motion.button>

        <button
          type="button"
          disabled={undoCount === 0}
          onClick={onUndo}
          className="flex items-center gap-1.5 rounded-2xl border border-stone-900/10 bg-white px-3.5 py-2.5 text-xs font-medium text-stone-700 transition hover:bg-stone-100 disabled:opacity-35 dark:border-white/10 dark:bg-zinc-800 dark:text-stone-200 dark:hover:bg-zinc-700"
          title="Undo last action (⌘Z)"
        >
          <Undo2 className="h-3.5 w-3.5" />
          <span>Undo</span>
          {undoCount > 0 && (
            <span className="rounded-full bg-stone-200 px-1.5 py-0.2 font-mono text-[10px] text-stone-700 dark:bg-zinc-700 dark:text-stone-200">
              {undoCount}
            </span>
          )}
        </button>
      </div>
    </footer>
  )
}
