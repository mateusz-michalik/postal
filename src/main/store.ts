import fs from 'fs'
import path from 'path'
import initSqlJs, { type Database } from 'sql.js'
import { computeClusterKey } from '@shared/clustering'
import { FOLDER_COLOR_PALETTE } from '@shared/demoData'
import type { EmailAttachment, EmailMessage, FolderLabel } from '@shared/types'
import { CacheDecryptError, isEncryptedCache, isPlainSqlite, type CacheCodec } from './cacheCrypto'

/** Max ids per `IN (...)` list; well under SQLite's 32,766 bound-variable limit. */
const SQL_IN_CHUNK = 10_000

export interface PendingMutation {
  id: number
  action: 'move' | 'trash' | 'untrash' | 'archive' | 'restore_labels'
  emailIds: string[]
  addLabelIds: string[]
  removeLabelIds: string[]
  createdAt: number
  attempts: number
  lastError?: string
}

export class LocalStore {
  private db!: Database
  private dbPath: string
  private flushTimer: NodeJS.Timeout | null = null
  private dirty = false

  /**
   * @param codec When given, the cache file is encrypted at rest (see cacheCrypto.ts).
   *   An existing plaintext cache is migrated on the first flush.
   */
  constructor(
    userDataDir: string,
    private codec: CacheCodec | null = null
  ) {
    this.dbPath = path.join(userDataDir, 'postal-cache.sqlite')
  }

  get path(): string {
    return this.dbPath
  }

  async init(): Promise<void> {
    const resolvedWasm = require.resolve('sql.js/dist/sql-wasm.wasm')
    const unpackedWasm = resolvedWasm.replace('app.asar', 'app.asar.unpacked')
    const wasmPath = fs.existsSync(unpackedWasm) ? unpackedWasm : resolvedWasm
    const SQL = await initSqlJs({
      locateFile: () => wasmPath
    })

    if (fs.existsSync(this.dbPath)) {
      const fileBuffer = fs.readFileSync(this.dbPath)
      if (isEncryptedCache(fileBuffer)) {
        if (!this.codec) throw new CacheDecryptError('Cache is encrypted but no key is available')
        this.db = new SQL.Database(this.codec.decrypt(fileBuffer))
      } else if (isPlainSqlite(fileBuffer) || fileBuffer.length === 0) {
        // Plaintext cache from an older build (or no encryption available): migrated to
        // ciphertext by the flush at the end of init when a codec is present.
        this.db = fileBuffer.length ? new SQL.Database(fileBuffer) : new SQL.Database()
      } else {
        throw new CacheDecryptError('Cache file is not a recognized format')
      }
    } else {
      this.db = new SQL.Database()
    }

    // Zero out deleted content instead of leaving it in free pages of the file.
    this.db.run('PRAGMA secure_delete = ON')
    this.migrate()
    this.purgePersistedBodies()
    this.flushSync()
  }

  /**
   * Email bodies are no longer written to disk (they are fetched on demand and kept in
   * memory only). Remove any bodies persisted by older builds and compact the file.
   */
  private purgePersistedBodies(): void {
    this.db.run('UPDATE emails SET body_preview = NULL WHERE body_preview IS NOT NULL')
    if (this.db.getRowsModified() > 0) {
      this.db.run('VACUUM')
    }
  }

  private migrate(): void {
    this.db.run(`
      CREATE TABLE IF NOT EXISTS emails (
        id TEXT PRIMARY KEY,
        thread_id TEXT NOT NULL,
        from_name TEXT NOT NULL,
        from_email TEXT NOT NULL,
        subject TEXT NOT NULL,
        snippet TEXT NOT NULL,
        body_preview TEXT,
        date_iso TEXT NOT NULL,
        timestamp INTEGER NOT NULL,
        label_ids TEXT NOT NULL,
        is_unread INTEGER NOT NULL DEFAULT 0,
        has_attachments INTEGER NOT NULL DEFAULT 0,
        attachments TEXT,
        cluster_key TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_emails_ts ON emails(timestamp DESC);
      CREATE INDEX IF NOT EXISTS idx_emails_cluster ON emails(cluster_key);

      CREATE TABLE IF NOT EXISTS labels (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        color TEXT NOT NULL,
        type TEXT NOT NULL,
        side TEXT,
        message_count INTEGER NOT NULL DEFAULT 0
      );

      CREATE TABLE IF NOT EXISTS mutation_queue (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        action TEXT NOT NULL,
        email_ids TEXT NOT NULL,
        add_label_ids TEXT NOT NULL,
        remove_label_ids TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        attempts INTEGER NOT NULL DEFAULT 0,
        last_error TEXT
      );

      CREATE TABLE IF NOT EXISTS kv (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );
    `)

    // Idempotent schema migration for existing caches created prior to attachment metadata
    try {
      this.db.run('ALTER TABLE emails ADD COLUMN attachments TEXT')
    } catch {
      // Column already exists
    }
  }

  private scheduleFlush(): void {
    this.dirty = true
    if (this.flushTimer) return
    this.flushTimer = setTimeout(() => {
      this.flushTimer = null
      this.flushSync()
    }, 350)
  }

  flushSync(): void {
    if (!this.db) return
    if (this.flushTimer) {
      clearTimeout(this.flushTimer)
      this.flushTimer = null
    }
    const dir = path.dirname(this.dbPath)
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true })
    }
    const raw = this.db.export()
    const data = this.codec ? this.codec.encrypt(raw) : Buffer.from(raw)
    const tmpPath = `${this.dbPath}.tmp`
    fs.writeFileSync(tmpPath, data, { mode: 0o600 })
    fs.renameSync(tmpPath, this.dbPath)
    this.dirty = false
  }

  close(): void {
    if (this.dirty) {
      this.flushSync()
    }
    if (this.db) {
      this.db.close()
    }
  }

  // ---- KV Storage ----

  getKv(key: string): string | null {
    const stmt = this.db.prepare('SELECT value FROM kv WHERE key = ?')
    stmt.bind([key])
    try {
      if (stmt.step()) {
        const row = stmt.getAsObject()
        return String(row.value)
      }
      return null
    } finally {
      stmt.free()
    }
  }

  setKv(key: string, value: string): void {
    this.db.run('INSERT OR REPLACE INTO kv (key, value) VALUES (?, ?)', [key, value])
    this.scheduleFlush()
  }

  deleteKv(key: string): void {
    this.db.run('DELETE FROM kv WHERE key = ?', [key])
    this.scheduleFlush()
  }

  // ---- Emails ----

  upsertEmails(messages: EmailMessage[]): void {
    if (messages.length === 0) return
    this.db.run('BEGIN TRANSACTION')
    try {
      const stmt = this.db.prepare(`
        INSERT OR REPLACE INTO emails (
          id, thread_id, from_name, from_email, subject, snippet, body_preview,
          date_iso, timestamp, label_ids, is_unread, has_attachments, attachments, cluster_key
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      for (const m of messages) {
        const clusterKey = m.clusterKey || computeClusterKey(m)
        stmt.run([
          m.id,
          m.threadId,
          m.fromName,
          m.fromEmail,
          m.subject,
          m.snippet,
          null, // body_preview: never persisted (kept in memory only)
          m.dateIso,
          m.timestamp,
          JSON.stringify(m.labelIds),
          m.isUnread ? 1 : 0,
          m.hasAttachments ? 1 : 0,
          m.attachments !== undefined ? JSON.stringify(m.attachments) : null,
          clusterKey
        ])
      }
      stmt.free()
      this.db.run('COMMIT')
    } catch (err) {
      this.db.run('ROLLBACK')
      throw err
    }
    this.scheduleFlush()
  }

  private rowToEmail(row: Record<string, unknown>, parsedLabelIds?: string[]): EmailMessage {
    let attachments: EmailAttachment[] | undefined
    if (typeof row.attachments === 'string' && row.attachments.length > 0) {
      try {
        attachments = JSON.parse(row.attachments) as EmailAttachment[]
      } catch {
        attachments = undefined
      }
    }
    return {
      id: String(row.id),
      threadId: String(row.thread_id),
      fromName: String(row.from_name),
      fromEmail: String(row.from_email),
      subject: String(row.subject),
      snippet: String(row.snippet),
      bodyPreview: row.body_preview ? String(row.body_preview) : undefined,
      dateIso: String(row.date_iso),
      timestamp: Number(row.timestamp),
      labelIds: parsedLabelIds ?? JSON.parse(String(row.label_ids)),
      isUnread: Number(row.is_unread) === 1,
      hasAttachments: Number(row.has_attachments) === 1,
      attachments,
      clusterKey: String(row.cluster_key)
    }
  }

  getAllInboxEmails(): EmailMessage[] {
    const result: EmailMessage[] = []
    const stmt = this.db.prepare('SELECT * FROM emails ORDER BY timestamp DESC')
    try {
      while (stmt.step()) {
        const row = stmt.getAsObject()
        const labelIds: string[] = JSON.parse(String(row.label_ids))
        if (!labelIds.includes('INBOX')) continue
        result.push(this.rowToEmail(row, labelIds))
      }
    } finally {
      stmt.free()
    }
    return result
  }

  getEmailsByIds(ids: string[]): EmailMessage[] {
    const out: EmailMessage[] = []
    // SQLite allows at most 32,766 bound variables per statement; large custom-stack
    // sweeps can exceed that, so query in chunks.
    for (let i = 0; i < ids.length; i += SQL_IN_CHUNK) {
      const chunk = ids.slice(i, i + SQL_IN_CHUNK)
      const placeholders = chunk.map(() => '?').join(',')
      const stmt = this.db.prepare(`SELECT * FROM emails WHERE id IN (${placeholders})`)
      stmt.bind(chunk)
      try {
        while (stmt.step()) {
          const row = stmt.getAsObject()
          out.push(this.rowToEmail(row))
        }
      } finally {
        stmt.free()
      }
    }
    return out
  }

  getExistingEmailIds(): Set<string> {
    const ids = new Set<string>()
    const stmt = this.db.prepare('SELECT id FROM emails')
    try {
      while (stmt.step()) {
        const row = stmt.getAsObject()
        ids.add(String(row.id))
      }
    } finally {
      stmt.free()
    }
    return ids
  }

  updateEmailLabels(emailId: string, labelIds: string[]): void {
    this.db.run('UPDATE emails SET label_ids = ? WHERE id = ?', [JSON.stringify(labelIds), emailId])
    this.scheduleFlush()
  }

  updateEmailAttachments(emailId: string, attachments: EmailAttachment[]): void {
    this.db.run('UPDATE emails SET has_attachments = ?, attachments = ? WHERE id = ?', [
      attachments.length > 0 ? 1 : 0,
      JSON.stringify(attachments),
      emailId
    ])
    this.scheduleFlush()
  }

  deleteEmailsByIds(ids: string[]): void {
    if (ids.length === 0) return
    for (let i = 0; i < ids.length; i += SQL_IN_CHUNK) {
      const chunk = ids.slice(i, i + SQL_IN_CHUNK)
      const placeholders = chunk.map(() => '?').join(',')
      this.db.run(`DELETE FROM emails WHERE id IN (${placeholders})`, chunk)
    }
    this.scheduleFlush()
  }

  clearMailData(): void {
    this.db.run('DELETE FROM emails')
    this.db.run('DELETE FROM labels')
    this.db.run('DELETE FROM mutation_queue')
    // Rebuild the file so no deleted mail metadata lingers in free pages.
    this.db.run('VACUUM')
    this.flushSync()
  }

  // ---- Labels / Folders ----

  upsertLabels(labels: FolderLabel[]): void {
    if (labels.length === 0) return
    this.db.run('BEGIN TRANSACTION')
    try {
      const stmt = this.db.prepare(`
        INSERT OR REPLACE INTO labels (id, name, color, type, side, message_count)
        VALUES (?, ?, ?, ?, ?, ?)
      `)
      labels.forEach((lbl, idx) => {
        const color = lbl.color || FOLDER_COLOR_PALETTE[idx % FOLDER_COLOR_PALETTE.length]
        const side = lbl.side || (idx % 2 === 0 ? 'left' : 'right')
        stmt.run([lbl.id, lbl.name, color, lbl.type, side, lbl.messageCount ?? 0])
      })
      stmt.free()
      this.db.run('COMMIT')
    } catch (err) {
      this.db.run('ROLLBACK')
      throw err
    }
    this.scheduleFlush()
  }

  /**
   * Replaces the full cached label set with the latest list from Gmail so deleted
   * or renamed labels never linger in the sidebar rails.
   */
  replaceLabels(labels: FolderLabel[]): void {
    this.db.run('BEGIN TRANSACTION')
    try {
      this.db.run('DELETE FROM labels')
      if (labels.length > 0) {
        const stmt = this.db.prepare(`
          INSERT INTO labels (id, name, color, type, side, message_count)
          VALUES (?, ?, ?, ?, ?, ?)
        `)
        labels.forEach((lbl, idx) => {
          const color = lbl.color || FOLDER_COLOR_PALETTE[idx % FOLDER_COLOR_PALETTE.length]
          const side = lbl.side || (idx % 2 === 0 ? 'left' : 'right')
          stmt.run([lbl.id, lbl.name, color, lbl.type, side, lbl.messageCount ?? 0])
        })
        stmt.free()
      }
      this.db.run('COMMIT')
    } catch (err) {
      this.db.run('ROLLBACK')
      throw err
    }
    this.scheduleFlush()
  }

  getLabels(): FolderLabel[] {
    const out: FolderLabel[] = []
    const stmt = this.db.prepare('SELECT * FROM labels ORDER BY name COLLATE NOCASE ASC')
    try {
      while (stmt.step()) {
        const row = stmt.getAsObject()
        out.push({
          id: String(row.id),
          name: String(row.name),
          color: String(row.color),
          type: String(row.type) === 'system' ? 'system' : 'user',
          side: row.side === 'right' ? 'right' : 'left',
          messageCount: Number(row.message_count)
        })
      }
    } finally {
      stmt.free()
    }
    return out
  }

  incrementLabelCount(labelId: string, delta: number): void {
    this.db.run('UPDATE labels SET message_count = MAX(0, message_count + ?) WHERE id = ?', [delta, labelId])
    this.scheduleFlush()
  }

  // ---- Persistent Mutation Queue ----

  enqueueMutation(mutation: Omit<PendingMutation, 'id' | 'createdAt' | 'attempts'>): number {
    this.db.run(
      `INSERT INTO mutation_queue (action, email_ids, add_label_ids, remove_label_ids, created_at, attempts)
       VALUES (?, ?, ?, ?, ?, 0)`,
      [
        mutation.action,
        JSON.stringify(mutation.emailIds),
        JSON.stringify(mutation.addLabelIds),
        JSON.stringify(mutation.removeLabelIds),
        Date.now()
      ]
    )
    const stmt = this.db.prepare('SELECT last_insert_rowid() as id')
    let insertedId = 0
    try {
      if (stmt.step()) {
        insertedId = Number(stmt.getAsObject().id)
      }
    } finally {
      stmt.free()
    }
    this.scheduleFlush()
    return insertedId
  }

  getPendingMutations(): PendingMutation[] {
    const out: PendingMutation[] = []
    const stmt = this.db.prepare('SELECT * FROM mutation_queue ORDER BY id ASC')
    try {
      while (stmt.step()) {
        const row = stmt.getAsObject()
        out.push({
          id: Number(row.id),
          action: String(row.action) as PendingMutation['action'],
          emailIds: JSON.parse(String(row.email_ids)),
          addLabelIds: JSON.parse(String(row.add_label_ids)),
          removeLabelIds: JSON.parse(String(row.remove_label_ids)),
          createdAt: Number(row.created_at),
          attempts: Number(row.attempts),
          lastError: row.last_error ? String(row.last_error) : undefined
        })
      }
    } finally {
      stmt.free()
    }
    return out
  }

  countPendingMutations(): number {
    const stmt = this.db.prepare('SELECT COUNT(*) as c FROM mutation_queue')
    try {
      if (stmt.step()) {
        return Number(stmt.getAsObject().c)
      }
      return 0
    } finally {
      stmt.free()
    }
  }

  completeMutation(id: number): void {
    this.db.run('DELETE FROM mutation_queue WHERE id = ?', [id])
    this.scheduleFlush()
  }

  failMutation(id: number, errorMessage: string): void {
    this.db.run('UPDATE mutation_queue SET attempts = attempts + 1, last_error = ? WHERE id = ?', [
      errorMessage,
      id
    ])
    this.scheduleFlush()
  }
}
