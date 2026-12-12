import { useEffect, useState } from 'react'
import {
  AlertTriangle,
  CheckCircle2,
  FileJson,
  KeyRound,
  LogOut,
  RefreshCw,
  ShieldCheck,
  X
} from 'lucide-react'
import type { SyncStatus } from '@shared/types'
import postalIcon from '../assets/postal-icon.png'

interface GmailConnectModalProps {
  open: boolean
  syncStatus: SyncStatus
  onClose: () => void
  onConnected: () => Promise<void>
  onDisconnect: () => Promise<void>
}

export function GmailConnectModal({
  open,
  syncStatus,
  onClose,
  onConnected,
  onDisconnect
}: GmailConnectModalProps) {
  const [hasConfig, setHasConfig] = useState(false)
  const [clientId, setClientId] = useState('')
  const [clientSecret, setClientSecret] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [info, setInfo] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setError(null)
    setInfo(null)
    window.postal.getOAuthConfig().then((cfg) => {
      setHasConfig(cfg.hasConfig)
      if (cfg.clientId) setClientId(cfg.clientId)
    })
  }, [open])

  if (!open) return null

  const handleImportJson = async () => {
    setError(null)
    setInfo(null)
    const res = await window.postal.importOAuthJson()
    if (res.ok && res.clientId) {
      setClientId(res.clientId)
      setHasConfig(true)
      setInfo('Loaded Google OAuth credentials securely into local Keychain.')
    } else if (res.error) {
      setError(res.error)
    }
  }

  const handleSaveManual = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setInfo(null)
    if (!clientId.trim() || !clientSecret.trim()) {
      setError('Both Client ID and Client Secret are required.')
      return
    }
    await window.postal.saveOAuthConfig({ clientId, clientSecret })
    setHasConfig(true)
    setClientSecret('')
    setInfo('Saved credentials securely. You can now sign in with Google.')
  }

  const handleSignIn = async () => {
    setBusy(true)
    setError(null)
    setInfo('Opening Google sign-in in your browser...')
    try {
      const res = await window.postal.connectGmail()
      if (res.ok) {
        await onConnected()
        onClose()
      } else {
        setError(res.error || 'Could not complete Google sign-in.')
        setInfo(null)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
      setInfo(null)
    } finally {
      setBusy(false)
    }
  }

  const isGmailConnected = syncStatus.mode === 'gmail' && syncStatus.connected
  const missingGmailAccess = Boolean(
    syncStatus.errorMessage &&
      /not given access to Gmail|insufficient authentication scopes|insufficientPermissions/i.test(
        syncStatus.errorMessage
      )
  )
  const needsReauth = Boolean(
    syncStatus.needsReauth ||
      missingGmailAccess ||
      (syncStatus.errorMessage &&
        /invalid_grant|token has been expired or revoked|gmail api 401\b/i.test(
          syncStatus.errorMessage
        ))
  )

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-3xl border border-stone-900/10 bg-white p-6 shadow-2xl dark:border-white/10 dark:bg-zinc-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <img
              src={postalIcon}
              alt="Postal"
              className="h-10 w-10 rounded-xl shadow-xs ring-1 ring-black/10 dark:ring-white/10"
            />
            <div>
              <h3 className="text-base font-semibold text-stone-900 dark:text-stone-100">
                Connect your Gmail
              </h3>
              <p className="text-xs text-stone-500 dark:text-stone-400">
                Direct local OAuth — your emails &amp; tokens stay strictly on your computer.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-stone-400 hover:bg-stone-100 hover:text-stone-700 dark:hover:bg-zinc-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {isGmailConnected ? (
          <div className="mt-5 space-y-4">
            <div
              className={`rounded-2xl border p-4 ${
                needsReauth
                  ? 'border-amber-500/35 bg-amber-50/75 dark:bg-amber-950/30'
                  : 'border-emerald-500/25 bg-emerald-50/70 dark:bg-emerald-950/30'
              }`}
            >
              <div className="flex items-start gap-3">
                {needsReauth ? (
                  <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400" />
                ) : (
                  <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="truncate text-sm font-semibold text-stone-900 dark:text-stone-100">
                      {syncStatus.accountEmail}
                    </span>
                    {needsReauth && (
                      <span className="shrink-0 rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                        {missingGmailAccess ? 'Gmail access missing' : 'Session expired'}
                      </span>
                    )}
                  </div>
                  <div className="mt-0.5 text-xs text-stone-500 dark:text-stone-400">
                    {syncStatus.syncedCount.toLocaleString()} inbox emails cached locally ·{' '}
                    {syncStatus.pendingMutations} pending Gmail updates
                    {syncStatus.lastSyncedAt && (
                      <span className="mt-0.5 block opacity-75">
                        Last synced {new Date(syncStatus.lastSyncedAt).toLocaleString()}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <div className="mt-3.5 flex flex-wrap items-center gap-2 border-t border-black/6 pt-3 dark:border-white/8">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleSignIn()}
                  className={
                    needsReauth
                      ? 'inline-flex items-center gap-1.5 rounded-xl bg-[#D95D39] px-3.5 py-1.5 text-xs font-semibold text-white shadow-xs transition hover:bg-[#C24A27] disabled:opacity-50'
                      : 'inline-flex items-center gap-1.5 rounded-xl border border-stone-900/12 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 transition hover:bg-stone-100 disabled:opacity-40 dark:border-white/12 dark:bg-zinc-900 dark:text-stone-200 dark:hover:bg-zinc-800'
                  }
                  title="Re-authorize with Google without losing your local email cache or pending updates"
                >
                  <KeyRound className="h-3.5 w-3.5" />
                  {busy
                    ? 'Waiting for Google...'
                    : needsReauth
                      ? 'Sign in again with Google'
                      : 'Refresh sign-in'}
                </button>
                <button
                  type="button"
                  disabled={syncStatus.state === 'syncing' || needsReauth || busy}
                  onClick={() => {
                    void window.postal.triggerSync(true)
                    onClose()
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-stone-900/12 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 transition hover:bg-stone-100 disabled:opacity-40 dark:border-white/12 dark:bg-zinc-900 dark:text-stone-200 dark:hover:bg-zinc-800"
                  title="Reconcile entire Gmail inbox list (still skips already-cached messages)"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Full re-sync
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    await onDisconnect()
                    onClose()
                  }}
                  className="ml-auto inline-flex items-center gap-1.5 rounded-xl border border-rose-500/25 bg-white px-3 py-1.5 text-xs font-medium text-rose-600 transition hover:bg-rose-50 disabled:opacity-40 dark:bg-zinc-900 dark:text-rose-400 dark:hover:bg-rose-950/30"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Disconnect
                </button>
              </div>
            </div>

            {needsReauth && missingGmailAccess ? (
              <div className="rounded-2xl border border-amber-500/25 bg-amber-50/70 p-3.5 text-xs leading-relaxed text-amber-900 dark:bg-amber-950/35 dark:text-amber-200">
                <div className="font-semibold">Gmail access wasn&apos;t granted</div>
                <p className="mt-1 opacity-90">
                  You&apos;re signed in, but Google didn&apos;t give Postal permission to use Gmail.
                  Click <strong>Sign in again with Google</strong> above and, on Google&apos;s
                  consent screen, tick the Gmail checkbox (&ldquo;Read, compose, and send
                  emails&hellip;&rdquo;) or <strong>Select all</strong> before continuing.
                </p>
              </div>
            ) : needsReauth ? (
              <div className="rounded-2xl border border-amber-500/25 bg-amber-50/70 p-3.5 text-xs leading-relaxed text-amber-900 dark:bg-amber-950/35 dark:text-amber-200">
                <div className="font-semibold">Your Google sign-in token expired</div>
                <p className="mt-1 opacity-90">
                  Click <strong>Sign in again with Google</strong> above to mint a fresh token. Your{' '}
                  {syncStatus.syncedCount.toLocaleString()} cached emails and pending updates stay
                  intact — no re-download needed.
                </p>
                <p className="mt-2 text-[11px] opacity-75">
                  Google Cloud OAuth apps in <strong>Testing</strong> status expire tokens every 7
                  days. That&apos;s a useful safety limit: a copied token stops working within a
                  week.
                </p>
              </div>
            ) : (
              syncStatus.errorMessage && (
                <div className="rounded-2xl border border-rose-500/25 bg-rose-50/80 p-3.5 text-xs leading-relaxed break-words text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">
                  <div className="font-semibold">Last sync error</div>
                  <div className="mt-1">{syncStatus.errorMessage}</div>
                </div>
              )
            )}

            {info && (
              <p className="rounded-xl bg-emerald-50 px-3 py-2 text-xs text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300">
                {info}
              </p>
            )}
            {error && (
              <p className="rounded-xl bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">
                {error}
              </p>
            )}
          </div>
        ) : (
          <div className="mt-5 space-y-5">
            {/* Step 1: OAuth Desktop Credentials */}
            <div className="rounded-2xl border border-stone-900/8 bg-stone-50/80 p-4 dark:border-white/8 dark:bg-zinc-800/50">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-stone-800 dark:text-stone-200">
                  1. Google Cloud Desktop OAuth Credentials
                </span>
                {hasConfig && (
                  <span className="inline-flex items-center gap-2">
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                      <ShieldCheck className="h-3.5 w-3.5" />
                      Configured
                    </span>
                    <button
                      type="button"
                      disabled={busy}
                      title="Delete the saved Client ID and Client Secret from this computer"
                      onClick={async () => {
                        await window.postal.forgetCredentials()
                        setHasConfig(false)
                        setClientId('')
                        setClientSecret('')
                        setInfo('Saved OAuth credentials deleted from this computer.')
                      }}
                      className="text-[11px] font-medium text-rose-600 underline-offset-2 hover:underline disabled:opacity-40 dark:text-rose-400"
                    >
                      Forget credentials
                    </button>
                  </span>
                )}
              </div>
              <p className="mt-1 text-xs leading-relaxed text-stone-500 dark:text-stone-400">
                Because Postal is local &amp; open-source with no central server, bring your own free
                Google Cloud Desktop OAuth client (takes ~3 mins — see README).
              </p>

              <div className="mt-3 flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleImportJson}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-stone-900/15 bg-white px-3.5 py-2 text-xs font-semibold text-stone-800 transition hover:bg-stone-100 dark:border-white/15 dark:bg-zinc-900 dark:text-stone-100 dark:hover:bg-zinc-800"
                >
                  <FileJson className="h-3.5 w-3.5 text-[#D95D39]" />
                  Import credentials.json
                </button>
                <span className="text-[11px] text-stone-400">or paste below</span>
              </div>

              <form onSubmit={handleSaveManual} className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                <input
                  type="text"
                  value={clientId}
                  onChange={(e) => setClientId(e.target.value)}
                  placeholder="Client ID (...apps.googleusercontent.com)"
                  className="rounded-xl border border-stone-900/12 bg-white px-3 py-2 text-xs text-stone-900 outline-none focus:border-[#D95D39] dark:border-white/10 dark:bg-zinc-900 dark:text-stone-100"
                />
                <div className="flex gap-1.5">
                  <input
                    type="password"
                    value={clientSecret}
                    onChange={(e) => setClientSecret(e.target.value)}
                    placeholder={hasConfig ? 'Saved (paste to update)' : 'Client Secret'}
                    className="min-w-0 flex-1 rounded-xl border border-stone-900/12 bg-white px-3 py-2 text-xs text-stone-900 outline-none focus:border-[#D95D39] dark:border-white/10 dark:bg-zinc-900 dark:text-stone-100"
                  />
                  <button
                    type="submit"
                    className="rounded-xl bg-stone-800 px-3 py-2 text-xs font-medium text-white hover:bg-stone-700 dark:bg-stone-200 dark:text-stone-900"
                  >
                    Save
                  </button>
                </div>
              </form>
            </div>

            {/* Step 2: Sign in */}
            <div className="flex items-center justify-between gap-3">
              <div className="text-xs text-stone-500 dark:text-stone-400">
                Requests <code className="rounded bg-stone-100 px-1 py-0.5 text-[11px] dark:bg-zinc-800">gmail.modify</code> only
                (moves &amp; Trash — never permanent delete).
              </div>
              <button
                type="button"
                disabled={!hasConfig || busy}
                onClick={handleSignIn}
                className="shrink-0 rounded-full bg-[#D95D39] px-5 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:bg-[#C24A27] disabled:opacity-40"
              >
                {busy ? 'Waiting for Google...' : 'Sign in with Google'}
              </button>
            </div>

            {info && (
              <p className="rounded-xl bg-emerald-50 px-3 py-2 text-xs text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300">
                {info}
              </p>
            )}
            {error && (
              <p className="rounded-xl bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">
                {error}
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
