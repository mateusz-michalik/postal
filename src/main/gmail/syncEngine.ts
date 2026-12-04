import type { EmailMessage, SyncStatus } from '@shared/types'
import type { LocalStore } from '../store'
import type { GmailAuthManager } from './auth'
import { GmailClient } from './client'

export interface SyncCallbacks {
  onStatusChange: (status: SyncStatus) => void
  onDataUpdated: () => void
}

export class GmailSyncEngine {
  private client: GmailClient
  private isSyncing = false
  private isFlushingQueue = false
  private totalInbox = 0
  private syncedCount = 0
  private lastSyncedAt: number | undefined
  private lastError: string | undefined

  constructor(
    private store: LocalStore,
    private auth: GmailAuthManager,
    private callbacks: SyncCallbacks
  ) {
    this.client = new GmailClient(auth)
  }

  getClient(): GmailClient {
    return this.client
  }

  getStatus(): SyncStatus {
    return {
      mode: 'gmail',
      connected: this.auth.isSignedIn(),
      accountEmail: this.auth.getAccountEmail(),
      state: this.isSyncing ? 'syncing' : this.lastError ? 'error' : 'idle',
      totalInbox: this.totalInbox || this.store.getAllInboxEmails().length,
      syncedCount: this.syncedCount || this.store.getAllInboxEmails().length,
      pendingMutations: this.store.countPendingMutations(),
      lastSyncedAt: this.lastSyncedAt,
      errorMessage: this.lastError
    }
  }

  private emitStatus(): void {
    this.callbacks.onStatusChange(this.getStatus())
  }

  async syncInbox(): Promise<void> {
    if (this.isSyncing || !this.auth.isSignedIn()) return
    this.isSyncing = true
    this.lastError = undefined
    this.emitStatus()

    try {
      // 0. Refresh profile email if sign-in occurred before Gmail API was enabled
      if (!this.auth.getAccountEmail() || this.auth.getAccountEmail() === 'Connected Gmail') {
        const profile = await this.client.getProfile()
        if (profile.emailAddress) {
          this.store.setKv('gmail_account_email', profile.emailAddress)
          this.emitStatus()
        }
      }

      // 1. Sync user labels first
      const remoteLabels = await this.client.listLabels()
      this.store.upsertLabels(remoteLabels)
      this.callbacks.onDataUpdated()

      // 2. Discover all current INBOX message IDs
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

      // Remove cached inbox messages that are no longer in Gmail's INBOX (unless pending mutation)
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
      this.emitStatus()

      // 3. Fetch missing message metadata in parallel chunks and stream updates to UI
      const batchBuffer: EmailMessage[] = []
      await this.client.runWithConcurrency(missingIds, 18, async (id) => {
        const msg = await this.client.fetchMessageMetadata(id)
        if (msg) {
          batchBuffer.push(msg)
        }
        this.syncedCount++

        if (batchBuffer.length >= 60) {
          const toSave = batchBuffer.splice(0, batchBuffer.length)
          this.store.upsertEmails(toSave)
          this.emitStatus()
          this.callbacks.onDataUpdated()
        }
      })

      if (batchBuffer.length > 0) {
        this.store.upsertEmails(batchBuffer)
      }

      this.lastSyncedAt = Date.now()
      this.isSyncing = false
      this.emitStatus()
      this.callbacks.onDataUpdated()

      // Also flush any pending queued mutations
      void this.flushMutationQueue()
    } catch (err) {
      this.isSyncing = false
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
          // Pause briefly before letting next trigger retry
          break
        }
      }
    } finally {
      this.isFlushingQueue = false
      this.emitStatus()
    }
  }
}
