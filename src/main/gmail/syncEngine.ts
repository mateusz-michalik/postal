import type { EmailMessage, SyncStatus } from '@shared/types'
import type { LocalStore } from '../store'
import type { GmailAuthManager } from './auth'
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

  getStatus(): SyncStatus {
    const cachedCount = this.store.getAllInboxEmails().length
    return {
      mode: 'gmail',
      connected: this.auth.isSignedIn(),
      accountEmail: this.auth.getAccountEmail(),
      state: this.isSyncing ? 'syncing' : this.lastError ? 'error' : 'idle',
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
      errorMessage: this.lastError
    }
  }

  private emitStatus(): void {
    this.callbacks.onStatusChange(this.getStatus())
  }

  async syncInbox(forceFull = false): Promise<void> {
    if (this.isSyncing || !this.auth.isSignedIn()) return
    this.isSyncing = true
    this.lastError = undefined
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

      // 0b. Always refresh user labels (single tiny call)
      const remoteLabels = await this.client.listLabels()
      this.store.upsertLabels(remoteLabels)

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

      let totalFailed = 0

      if (missingIds.length > 0) {
        // Pre-query which inbox messages have attachments (~2s) so ~85% of emails can use
        // ultra-fast format=metadata inside 25-message HTTP batches!
        const attachmentIdSet =
          missingIds.length > 40 ? await this.client.listInboxAttachmentMessageIds() : undefined

        const chunks = this.chunkArray(missingIds, 25)
        const startedAt = Date.now()
        const pendingSave: EmailMessage[] = []

        // 2 concurrent batch pipelines of 25 messages each = ~30–40 emails/sec cleanly under quota
        await this.client.runWithConcurrency(chunks, 2, async (chunk) => {
          const { emails, failedIds } = await this.client.fetchMetadataBatch(chunk, attachmentIdSet)
          totalFailed += failedIds.length
          if (emails.length > 0) {
            pendingSave.push(...emails)
            this.syncedCount += emails.length
          }
          this.newFetched += chunk.length

          const elapsedSec = Math.max(0.5, (Date.now() - startedAt) / 1000)
          this.emailsPerSec = Math.round(this.newFetched / elapsedSec)

          if (pendingSave.length >= 100) {
            const toSave = pendingSave.splice(0, pendingSave.length)
            this.store.upsertEmails(toSave)
          }
          this.emitStatus()
        })

        if (pendingSave.length > 0) {
          this.store.upsertEmails(pendingSave)
        }
      }

      // Mark baseline complete once all missing messages downloaded cleanly, enabling instant historyId sync!
      if (totalFailed === 0 && baselineHistoryId) {
        this.store.setKv(KV_HISTORY_ID, baselineHistoryId)
        this.store.setKv(KV_FULL_SYNC_COMPLETE, '1')
      }

      const now = Date.now()
      this.lastSyncedAt = now
      this.store.setKv(KV_LAST_SYNCED_AT, String(now))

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
      this.lastError = err instanceof Error ? err.message : String(err)
      this.emitStatus()
    }
  }

  async flushMutationQueue(): Promise<void> {
    if (this.isFlushingQueue || !this.auth.isSignedIn()) return
    this.isFlushingQueue = true
    this.emitStatus()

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
          this.lastError = undefined
          this.emitStatus()
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err)
          this.store.failMutation(job.id, message)
          this.lastError = `Sync retry queued: ${message}`
          this.emitStatus()
          break
        }
      }
    } finally {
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
