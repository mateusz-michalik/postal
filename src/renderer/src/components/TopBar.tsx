import {
  ArrowDownWideNarrow,
  AtSign,
  Building2,
  CalendarArrowDown,
  CalendarArrowUp,
  HelpCircle,
  Layers,
  Moon,
  RefreshCw,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Sun
} from 'lucide-react'
import type { AppMode, ClusterMode, SortOrder, SyncStatus } from '@shared/types'
import postalIcon from '../assets/postal-icon.png'

interface TopBarProps {
  mode: AppMode
  remainingCount: number
  stackCount: number
  processedCount: number
  initialTotal: number
  sortOrder: SortOrder
  clusterMode: ClusterMode
  filterOpen: boolean
  activeFilterCount: number
  syncStatus: SyncStatus
  darkMode: boolean
  onChangeSort: (sort: SortOrder) => void
  onChangeClusterMode: (mode: ClusterMode) => void
  onToggleFilter: () => void
  onOpenGmailModal: () => void
  onSwitchMode: (mode: AppMode) => void
  onResetDemo: () => void
  onTriggerSync: () => void
  onToggleTheme: () => void
  onOpenShortcuts: () => void
}

export function TopBar({
  mode,
  remainingCount,
  stackCount,
  processedCount,
  initialTotal,
  sortOrder,
  clusterMode,
  filterOpen,
  activeFilterCount,
  syncStatus,
  darkMode,
  onChangeSort,
  onChangeClusterMode,
  onToggleFilter,
  onOpenGmailModal,
  onSwitchMode,
  onResetDemo,
  onTriggerSync,
  onToggleTheme,
  onOpenShortcuts
}: TopBarProps) {
  const denom = Math.max(1, initialTotal)
  const pct = Math.min(100, Math.round((processedCount / denom) * 100))

  return (
    <header className="titlebar-drag relative z-20 flex h-14 shrink-0 items-center justify-between border-b border-stone-900/8 bg-white/75 px-5 backdrop-blur-md dark:border-white/8 dark:bg-zinc-900/75">
      {/* Left: Brand (with left offset for macOS traffic lights) */}
      <div
        className="titlebar-no-drag flex items-center gap-3 pl-16"
        title="Postal — Stop going postal over your inbox"
      >
        <img
          src={postalIcon}
          alt="Postal"
          className="h-8 w-8 rounded-lg shadow-xs ring-1 ring-black/10 dark:ring-white/10"
        />
        <div className="flex items-baseline gap-2">
          <span className="text-[15px] font-semibold tracking-tight text-stone-900 dark:text-stone-100">
            Postal
          </span>
          <span className="hidden text-xs text-stone-500 sm:inline dark:text-stone-400">
            {remainingCount.toLocaleString()} left · {stackCount.toLocaleString()}{' '}
            {stackCount === 1 ? 'stack' : 'stacks'}
          </span>
        </div>

        {/* Compact progress bar */}
        <div className="ml-2 hidden items-center gap-2 md:flex">
          <div className="h-1.5 w-24 overflow-hidden rounded-full bg-stone-200/80 dark:bg-zinc-800">
            <div
              className="h-full rounded-full bg-[#D95D39] transition-all duration-500"
              style={{ width: `${pct}%` }}
            />
          </div>
          {processedCount > 0 && (
            <span className="text-[11px] font-medium text-stone-500 dark:text-stone-400">
              {processedCount.toLocaleString()} sorted
            </span>
          )}
        </div>
      </div>

      {/* Center: Clustering mode & Sort order pills */}
      <div className="titlebar-no-drag flex items-center gap-2">
        <div
          className="flex items-center rounded-full border border-stone-900/8 bg-stone-100/90 p-0.5 text-xs dark:border-white/10 dark:bg-zinc-800/80"
          role="group"
          aria-label="Grouping mode"
        >
          <button
            type="button"
            onClick={() => onChangeClusterMode('strict')}
            className={`flex items-center gap-1 rounded-full px-2.5 py-1 font-medium transition-all ${
              clusterMode === 'strict'
                ? 'bg-white text-stone-900 shadow-xs dark:bg-zinc-700 dark:text-white'
                : 'text-stone-500 hover:text-stone-800 dark:text-stone-400 dark:hover:text-stone-200'
            }`}
            title="Strict: exact sender + subject template (highest precision, fewest outliers)"
          >
            <Layers className="h-3.5 w-3.5" />
            Strict
          </button>
          <button
            type="button"
            onClick={() => onChangeClusterMode('sender')}
            className={`flex items-center gap-1 rounded-full px-2.5 py-1 font-medium transition-all ${
              clusterMode === 'sender'
                ? 'bg-white text-stone-900 shadow-xs dark:bg-zinc-700 dark:text-white'
                : 'text-stone-500 hover:text-stone-800 dark:text-stone-400 dark:hover:text-stone-200'
            }`}
            title="From: group all emails from the exact same email address regardless of subject"
          >
            <AtSign className="h-3.5 w-3.5" />
            From
          </button>
          <button
            type="button"
            onClick={() => onChangeClusterMode('brand')}
            className={`flex items-center gap-1 rounded-full px-2.5 py-1 font-medium transition-all ${
              clusterMode === 'brand'
                ? 'bg-white text-stone-900 shadow-xs dark:bg-zinc-700 dark:text-white'
                : 'text-stone-500 hover:text-stone-800 dark:text-stone-400 dark:hover:text-stone-200'
            }`}
            title="Brand: group by root domain (e.g. all Amazon updates together, keeping promos separate)"
          >
            <Building2 className="h-3.5 w-3.5" />
            Brand
          </button>
          <button
            type="button"
            onClick={() => onChangeClusterMode('smart')}
            className={`flex items-center gap-1 rounded-full px-2.5 py-1 font-medium transition-all ${
              clusterMode === 'smart'
                ? 'bg-[#D95D39] text-white shadow-xs'
                : 'text-stone-500 hover:text-stone-800 dark:text-stone-400 dark:hover:text-stone-200'
            }`}
            title="Smart: cross-vendor intent buckets (Shipping, OTPs, Receipts, Bills, Promos, Social) with Outlier Shields"
          >
            <Sparkles className="h-3.5 w-3.5" />
            Smart
          </button>
        </div>

        <div className="flex items-center rounded-full border border-stone-900/8 bg-stone-100/90 p-0.5 text-xs dark:border-white/10 dark:bg-zinc-800/80">
          <button
            type="button"
            onClick={() => onChangeSort('largest')}
            className={`flex items-center gap-1 rounded-full px-2.5 py-1 font-medium transition-all ${
              sortOrder === 'largest'
                ? 'bg-white text-stone-900 shadow-xs dark:bg-zinc-700 dark:text-white'
                : 'text-stone-500 hover:text-stone-800 dark:text-stone-400 dark:hover:text-stone-200'
            }`}
            title="Biggest stacks first — fastest way to clear thousands of emails"
          >
            <ArrowDownWideNarrow className="h-3.5 w-3.5" />
            Largest
          </button>
          <button
            type="button"
            onClick={() => onChangeSort('newest')}
            className={`flex items-center gap-1 rounded-full px-2.5 py-1 font-medium transition-all ${
              sortOrder === 'newest'
                ? 'bg-white text-stone-900 shadow-xs dark:bg-zinc-700 dark:text-white'
                : 'text-stone-500 hover:text-stone-800 dark:text-stone-400 dark:hover:text-stone-200'
            }`}
          >
            <CalendarArrowDown className="h-3.5 w-3.5" />
            Newest
          </button>
          <button
            type="button"
            onClick={() => onChangeSort('oldest')}
            className={`flex items-center gap-1 rounded-full px-2.5 py-1 font-medium transition-all ${
              sortOrder === 'oldest'
                ? 'bg-white text-stone-900 shadow-xs dark:bg-zinc-700 dark:text-white'
                : 'text-stone-500 hover:text-stone-800 dark:text-stone-400 dark:hover:text-stone-200'
            }`}
          >
            <CalendarArrowUp className="h-3.5 w-3.5" />
            Oldest
          </button>
        </div>

        <button
          type="button"
          onClick={onToggleFilter}
          className={`flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-all ${
            activeFilterCount > 0
              ? 'border-[#D95D39] bg-[#D95D39] text-white shadow-xs'
              : filterOpen
                ? 'border-stone-900/20 bg-white text-stone-900 shadow-xs dark:border-white/20 dark:bg-zinc-700 dark:text-white'
                : 'border-stone-900/8 bg-stone-100/90 text-stone-600 hover:text-stone-900 dark:border-white/10 dark:bg-zinc-800/80 dark:text-stone-300 dark:hover:text-white'
          }`}
          title="Filter emails & build a Custom Stack (F)"
        >
          <SlidersHorizontal className="h-3.5 w-3.5" />
          <span>Filter</span>
          {activeFilterCount > 0 && (
            <span className="rounded-full bg-white/25 px-1.5 py-0.2 font-mono text-[10px] font-semibold">
              {activeFilterCount}
            </span>
          )}
        </button>
      </div>

      {/* Right: Account / Mode + Sync + Theme + Help */}
      <div className="titlebar-no-drag flex items-center gap-2">
        {mode === 'demo' ? (
          <>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100/90 px-2.5 py-1 text-xs font-medium text-amber-900 dark:bg-amber-950/60 dark:text-amber-300">
              <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
              Demo Inbox
            </span>
            <button
              type="button"
              onClick={onResetDemo}
              className="rounded-lg p-1.5 text-stone-500 transition hover:bg-stone-200/70 hover:text-stone-800 dark:text-stone-400 dark:hover:bg-zinc-800 dark:hover:text-stone-100"
              title="Reset demo inbox"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
            {syncStatus.gmailConnected ? (
              <button
                type="button"
                onClick={() => onSwitchMode('gmail')}
                className="rounded-full bg-stone-900 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-stone-700 dark:bg-stone-100 dark:text-stone-900 dark:hover:bg-stone-300"
                title="Switch back to your connected Gmail inbox"
              >
                Back to Gmail
              </button>
            ) : (
              <button
                type="button"
                onClick={onOpenGmailModal}
                className="rounded-full bg-stone-900 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-stone-700 dark:bg-stone-100 dark:text-stone-900 dark:hover:bg-stone-300"
              >
                Connect Gmail
              </button>
            )}
          </>
        ) : (
          <>
            {(() => {
              const needsReauth = Boolean(
                syncStatus.needsReauth ||
                  (syncStatus.errorMessage &&
                    /invalid_grant|token has been expired or revoked|gmail api 401\b/i.test(
                      syncStatus.errorMessage
                    ))
              )
              return (
                <>
                  <button
                    type="button"
                    onClick={onOpenGmailModal}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition ${
                      needsReauth
                        ? 'border-amber-500/40 bg-amber-50 text-amber-800 hover:bg-amber-100 dark:border-amber-500/40 dark:bg-amber-950/60 dark:text-amber-300 dark:hover:bg-amber-950'
                        : 'border-stone-900/10 bg-white text-stone-700 hover:bg-stone-50 dark:border-white/10 dark:bg-zinc-800 dark:text-stone-200 dark:hover:bg-zinc-700'
                    }`}
                    title={
                      needsReauth
                        ? 'Google session expired — click to sign in again without losing your local cache'
                        : syncStatus.errorMessage || 'Gmail connection settings'
                    }
                  >
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${
                        needsReauth
                          ? 'animate-pulse bg-amber-500'
                          : syncStatus.state === 'error'
                            ? 'bg-red-500'
                            : syncStatus.state === 'syncing' || syncStatus.pendingMutations > 0
                              ? 'animate-pulse bg-amber-500'
                              : 'bg-emerald-500'
                      }`}
                    />
                    <span className="max-w-[185px] truncate">
                      {needsReauth
                        ? 'Sign in again'
                        : syncStatus.state === 'syncing'
                          ? syncStatus.phase === 'flushing'
                            ? `Saving to Gmail (${syncStatus.pendingMutations})...`
                            : syncStatus.phase === 'downloading' && (syncStatus.newTotal ?? 0) > 0
                              ? `Fetching ${(syncStatus.newFetched ?? 0).toLocaleString()}/${(syncStatus.newTotal ?? 0).toLocaleString()} new`
                              : syncStatus.totalInbox > 0
                                ? `Checking Gmail (${syncStatus.totalInbox.toLocaleString()})...`
                                : 'Checking Gmail...'
                          : syncStatus.pendingMutations > 0
                            ? `Saving to Gmail (${syncStatus.pendingMutations})...`
                            : syncStatus.accountEmail || 'Gmail'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={needsReauth ? onOpenGmailModal : onTriggerSync}
                    className="rounded-lg p-1.5 text-stone-500 transition hover:bg-stone-200/70 hover:text-stone-800 dark:text-stone-400 dark:hover:bg-zinc-800 dark:hover:text-stone-100"
                    title={needsReauth ? 'Sign in again to resume syncing' : 'Sync inbox with Gmail'}
                  >
                    <RefreshCw
                      className={`h-3.5 w-3.5 ${syncStatus.state === 'syncing' ? 'animate-spin' : ''}`}
                    />
                  </button>
                </>
              )
            })()}
            <button
              type="button"
              onClick={() => onSwitchMode('demo')}
              className="rounded-full px-2.5 py-1 text-xs font-medium text-stone-500 transition hover:bg-stone-200/60 hover:text-stone-800 dark:text-stone-400 dark:hover:bg-zinc-800"
            >
              Demo
            </button>
          </>
        )}

        <div className="mx-0.5 h-4 w-px bg-stone-300/70 dark:bg-zinc-700" />

        <button
          type="button"
          onClick={onToggleTheme}
          className="rounded-lg p-1.5 text-stone-500 transition hover:bg-stone-200/70 hover:text-stone-900 dark:text-stone-400 dark:hover:bg-zinc-800 dark:hover:text-stone-100"
          title={darkMode ? 'Switch to Light Desk' : 'Switch to Night Desk'}
        >
          {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
        </button>

        <button
          type="button"
          onClick={onOpenShortcuts}
          className="rounded-lg p-1.5 text-stone-500 transition hover:bg-stone-200/70 hover:text-stone-900 dark:text-stone-400 dark:hover:bg-zinc-800 dark:hover:text-stone-100"
          title="Keyboard shortcuts & voice commands"
        >
          <HelpCircle className="h-4 w-4" />
        </button>
      </div>
    </header>
  )
}
