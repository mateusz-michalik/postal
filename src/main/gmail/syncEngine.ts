import type { EmailMessage, SyncStatus } from '@shared/types'
import type { LocalStore } from '../store'
import {
  type GmailAuthManager,
  isAuthExpiredError,
  isMissingScopeError,
  MISSING_GMAIL_PERMISSION_MESSAGE
} from './auth'
import { GmailClient } from './client'

const KV_HISTORY_ID = 'gmail_history_id'
const KV_FULL_SYNC_COMPLETE = 'gmail_full_sync_complete'
const KV_LAST_SYNCED_AT = 'gmail_last_synced_at'

export interface SyncCallbacks {
  onStatusChange: (status: SyncStatus) => void
  onDataUpdated: () => void
}

export class GmailSyncEngine {
  private client: GmailClient
  private isSyncing = false
  private isFlushingQueue = false
  private phase: SyncStatus['phase'] = 'idle'
  private isIncremental = false
  private totalInbox = 0
  private syncedCount = 0
  private newTotal = 0
  private newFetched = 0
  private emailsPerSec = 0
  private lastSyncedAt: number | undefined
  private lastError: string | undefined
  private needsReauth = false

  constructor(
    private store: LocalStore,
    private auth: GmailAuthManager,
    private callbacks: SyncCallbacks
  ) {
    this.client = new GmailClient(auth)
    const savedLastSync = this.store.getKv(KV_LAST_SYNCED_AT)
    if (savedLastSync) {
      this.lastSyncedAt = Number(savedLastSync) || undefined
    }
  }

  getClient(): GmailClient {
    return this.client
  }

  clearAuthError(): void {
    this.needsReauth = false
    this.lastError = undefined
    this.emitStatus()
  }

  getStatus(): SyncStatus {
    const cachedCount = this.store.getAllInboxEmails().length
    return {
      mode: 'gmail',
      connected: this.auth.isSignedIn(),
      accountEmail: this.auth.getAccountEmail(),
      state: this.isSyncing ? 'syncing' : this.lastError || this.needsReauth ? 'error' : 'idle',
      phase: this.isSyncing
        ? this.phase
        : this.isFlushingQueue || this.store.countPendingMutations() > 0
          ? 'flushing'
          : 'idle',
      isIncremental: this.isIncremental,
      totalInbox: this.totalInbox || cachedCount,
      syncedCount: this.syncedCount || cachedCount,
      newTotal: this.newTotal,
      newFetched: this.newFetched,
      emailsPerSec: this.emailsPerSec,
      pendingMutations: this.store.countPendingMutations(),
      lastSyncedAt: this.lastSyncedAt,
      errorMessage: this.lastError,
      needsReauth: this.needsReauth
    }
  }

  private emitStatus(): void {
    this.callbacks.onStatusChange(this.getStatus())
  }

  async syncInbox(forceFull = false): Promise<void> {
    if (this.isSyncing || !this.auth.isSignedIn()) return
    this.isSyncing = true
    this.lastError = undefined
    this.needsReauth = false
    this.phase = 'listing'
    this.totalInbox = 0
    this.newTotal = 0
    this.newFetched = 0
    this.emailsPerSec = 0
    this.emitStatus()

    try {
      // 0a. Push any pending local mutations first so Gmail reflects local actions before we reconcile
      if (this.store.countPendingMutations() > 0) {
        this.phase = 'flushing'
        this.emitStatus()
        await this.flushMutationQueue()
        this.phase = 'listing'
        this.emitStatus()
      }

      // 0b. Always reconcile user labels (single tiny call — also prunes labels deleted in Gmail)
      const remoteLabels = await this.client.listLabels()
      this.store.replaceLabels(remoteLabels)

      const fullSyncComplete = this.store.getKv(KV_FULL_SYNC_COMPLETE) === '1'
      const savedHistoryId = this.store.getKv(KV_HISTORY_ID)

      // Fast path: Incremental Gmail History API sync (~300ms when baseline is already cached!)
      if (!forceFull && fullSyncComplete && savedHistoryId) {
        this.isIncremental = true
        this.emitStatus()

        const delta = await this.client.listInboxHistory(savedHistoryId)
        if (!delta.expired) {
          if (delta.removedIds.length > 0) {
            this.store.deleteEmailsByIds(delta.removedIds)
          }

          const cachedIds = this.store.getExistingEmailIds()
          const toFetch = delta.addedIds.filter((id) => !cachedIds.has(id))

          if (toFetch.length > 0) {
            this.phase = 'downloading'
            this.newTotal = toFetch.length
            this.newFetched = 0
            this.emitStatus()

            // For small incremental batches, fetch with full attachment metadata directly
            const chunks = this.chunkArray(toFetch, 25)
            for (const chunk of chunks) {
              const { emails } = await this.client.fetchMetadataBatch(chunk)
              if (emails.length > 0) {
                this.store.upsertEmails(emails)
              }
              this.newFetched += chunk.length
              this.emitStatus()
            }
          }

          if (delta.latestHistoryId) {
            this.store.setKv(KV_HISTORY_ID, delta.latestHistoryId)
          }
          const now = Date.now()
          this.lastSyncedAt = now
          this.store.setKv(KV_LAST_SYNCED_AT, String(now))
          this.store.flushSync()

          const finalCount = this.store.getAllInboxEmails().length
          this.totalInbox = finalCount
          this.syncedCount = finalCount
          this.isSyncing = false
          this.phase = 'idle'
          this.emitStatus()
          this.callbacks.onDataUpdated()
          void this.flushMutationQueue()
          return
        }
        // History expired (404) — seamlessly fall through to full baseline reconciliation below
      }

      // Full baseline sync (only runs until 100% of Inbox is cached locally, or on explicit Full Re-sync)
      this.isIncremental = false
      this.emitStatus()

      // Capture profile & starting historyId BEFORE listing so nothing arriving mid-sync is ever missed
      const profile = await this.client.getProfile()
      if (profile.emailAddress) {
        this.store.setKv('gmail_account_email', profile.emailAddress)
      }
      const baselineHistoryId = profile.historyId

      // 1. Discover all current INBOX message IDs
      const remoteIds = await this.client.listAllInboxMessageIds((found) => {
        this.totalInbox = found
        this.emitStatus()
      })

      this.totalInbox = remoteIds.length
      if (!this.store.getKv('gmail_initial_inbox_count') && remoteIds.length > 0) {
        this.store.setKv('gmail_initial_inbox_count', String(remoteIds.length))
      }

      const remoteIdSet = new Set(remoteIds)
      const cachedIds = this.store.getExistingEmailIds()

      // Prune cached inbox messages that were deleted or moved elsewhere
      const staleIds: string[] = []
      for (const cachedId of cachedIds) {
        if (!remoteIdSet.has(cachedId)) {
          staleIds.push(cachedId)
        }
      }
      if (staleIds.length > 0) {
        this.store.deleteEmailsByIds(staleIds)
      }

      const missingIds = remoteIds.filter((id) => !cachedIds.has(id))
      this.syncedCount = remoteIds.length - missingIds.length
      this.newTotal = missingIds.length
      this.newFetched = 0
      this.phase = missingIds.length > 0 ? 'downloading' : 'idle'
      this.emitStatus()

      let remainingIds = [...missingIds]

      if (remainingIds.length > 0) {
        // Pre-query which inbox messages have attachments (~2s) so ~85% of emails can use
        // ultra-fast format=metadata inside 25-message HTTP batches!
        const attachmentIdSet =
          remainingIds.length > 40 ? await this.client.listInboxAttachmentMessageIds() : undefined

        const startedAt = Date.now()
        const pendingSave: EmailMessage[] = []

        // Up to 4 passes: initial 2-pipeline pass + up to 3 gentler cooldown sweeps for any 429 stragglers
        for (let pass = 0; pass < 4 && remainingIds.length > 0; pass++) {
          if (pass > 0) {
            await new Promise((r) => setTimeout(r, 3000 * pass))
          }

          const chunks = this.chunkArray(remainingIds, pass === 0 ? 25 : 15)
          const concurrency = pass === 0 ? 2 : 1
          const nextRemaining: string[] = []

          await this.client.runWithConcurrency(chunks, concurrency, async (chunk) => {
            const { emails, failedIds } = await this.client.fetchMetadataBatch(chunk, attachmentIdSet)
            if (failedIds.length > 0) {
              nextRemaining.push(...failedIds)
            }
            if (emails.length > 0) {
              pendingSave.push(...emails)
              this.syncedCount += emails.length
              this.newFetched += emails.length
            }

            const elapsedSec = Math.max(0.5, (Date.now() - startedAt) / 1000)
            this.emailsPerSec = Math.round(this.newFetched / elapsedSec)

            if (pendingSave.length >= 100) {
              const toSave = pendingSave.splice(0, pendingSave.length)
              this.store.upsertEmails(toSave)
            }
            this.emitStatus()
          })

          remainingIds = nextRemaining
        }

        if (pendingSave.length > 0) {
          this.store.upsertEmails(pendingSave)
        }
      }

      // Mark baseline complete once all missing messages downloaded cleanly, enabling instant historyId sync!
      if (remainingIds.length === 0 && baselineHistoryId) {
        this.store.setKv(KV_HISTORY_ID, baselineHistoryId)
        this.store.setKv(KV_FULL_SYNC_COMPLETE, '1')
      }

      const now = Date.now()
      this.lastSyncedAt = now
      this.store.setKv(KV_LAST_SYNCED_AT, String(now))
      // Flush SQLite immediately so Ctrl+C right after sync never loses cached mail or historyId
      this.store.flushSync()

      this.isSyncing = false
      this.phase = 'idle'
      this.emailsPerSec = 0
      this.emitStatus()
      this.callbacks.onDataUpdated()

      void this.flushMutationQueue()
    } catch (err) {
      this.isSyncing = false
      this.phase = 'idle'
      this.emailsPerSec = 0
      const missingScope = isMissingScopeError(err)
      this.needsReauth = isAuthExpiredError(err) || missingScope
      this.lastError = missingScope
        ? MISSING_GMAIL_PERMISSION_MESSAGE
        : err instanceof Error
          ? err.message
          : String(err)
      this.emitStatus()
    }
  }

  private isPermanentClientError(message: string): boolean {
    return /Gmail API (400|404)\b/i.test(message)
  }

  async flushMutationQueue(): Promise<void> {
    if (this.isFlushingQueue || !this.auth.isSignedIn()) return
    this.isFlushingQueue = true
    this.emitStatus()

    let mutated = false
    try {
      while (true) {
        const pending = this.store.getPendingMutations()
        if (pending.length === 0) break

        const job = pending[0]
        try {
          if (job.action === 'trash') {
            await this.client.trashMessages(job.emailIds)
          } else if (job.action === 'untrash') {
            await this.client.untrashMessages(job.emailIds)
            if (job.addLabelIds.length > 0 || job.removeLabelIds.length > 0) {
              await this.client.batchModify(job.emailIds, job.addLabelIds, job.removeLabelIds)
            }
          } else {
            await this.client.batchModify(job.emailIds, job.addLabelIds, job.removeLabelIds)
          }

          this.store.completeMutation(job.id)
          mutated = true
          this.needsReauth = false
          this.lastError = undefined
          this.emitStatus()
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err)
          if (isAuthExpiredError(err) || isMissingScopeError(err)) {
            this.needsReauth = true
            this.lastError = isMissingScopeError(err) ? MISSING_GMAIL_PERMISSION_MESSAGE : message
            this.emitStatus()
            break
          }
          if (this.isPermanentClientError(message) && job.attempts >= 2) {
            // Avoid permanent head-of-line blocking from a deleted label or unrecoverable 400/404 job
            console.warn(`Dropping unrecoverable Gmail mutation #${job.id} after retries: ${message}`)
            this.store.completeMutation(job.id)
            mutated = true
            this.lastError = undefined
            this.emitStatus()
            continue
          }
          this.store.failMutation(job.id, message)
          mutated = true
          this.lastError = `Sync retry queued: ${message}`
          this.emitStatus()
          break
        }
      }
    } finally {
      if (mutated) {
        this.store.flushSync()
      }
      this.isFlushingQueue = false
      this.emitStatus()
    }
  }

  private chunkArray<T>(items: T[], size: number): T[][] {
    const out: T[][] = []
    for (let i = 0; i < items.length; i += size) {
      out.push(items.slice(i, i + size))
    }
    return out
  }
}
