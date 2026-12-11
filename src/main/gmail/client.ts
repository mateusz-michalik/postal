import { computeClusterKey } from '@shared/clustering'
import { FOLDER_COLOR_PALETTE } from '@shared/demoData'
import type { EmailAttachment, EmailMessage, FolderLabel } from '@shared/types'
import type { GmailAuthManager } from './auth'

const GMAIL_API_BASE = 'https://gmail.googleapis.com/gmail/v1/users/me'
const GMAIL_BATCH_URL = 'https://gmail.googleapis.com/batch/gmail/v1'

function decodeHtmlEntities(input: string): string {
  return (input || '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/g, "'")
    .replace(/&nbsp;/g, ' ')
}

function parseFromHeader(raw: string): { fromName: string; fromEmail: string } {
  const cleaned = (raw || '').trim()
  const angleMatch = cleaned.match(/^(.*?)\s*<([^>]+)>/)
  if (angleMatch) {
    const name = angleMatch[1].replace(/^["']|["']$/g, '').trim()
    const emailMatch = angleMatch[2].match(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i)
    const email = (emailMatch ? emailMatch[0] : angleMatch[2]).trim().toLowerCase()
    return { fromName: name || email, fromEmail: email }
  }
  // Handle RFC 822 comments like "paul@traffic.com (Paul Smith)" or quoted bare emails
  const bareMatch = cleaned.match(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i)
  if (bareMatch) {
    const email = bareMatch[0].toLowerCase()
    const commentMatch = cleaned.match(/\(([^)]+)\)/)
    const name = commentMatch ? commentMatch[1].trim() : email
    return { fromName: name || email, fromEmail: email }
  }
  const fallback = cleaned.replace(/^<|>$/g, '').trim().toLowerCase()
  return { fromName: fallback || 'Unknown Sender', fromEmail: fallback || 'unknown@sender' }
}

function decodeBase64Url(data: string): string {
  const normalized = data.replace(/-/g, '+').replace(/_/g, '/')
  return Buffer.from(normalized, 'base64').toString('utf-8')
}

interface GmailPayloadPart {
  mimeType?: string
  filename?: string
  body?: { data?: string; size?: number }
  parts?: GmailPayloadPart[]
  headers?: Array<{ name: string; value: string }>
}

function extractReadableBody(payload?: GmailPayloadPart): string {
  if (!payload) return ''

  const findPart = (part: GmailPayloadPart, mime: string): string | null => {
    if (part.mimeType === mime && part.body?.data) {
      return decodeBase64Url(part.body.data)
    }
    if (part.parts) {
      for (const child of part.parts) {
        const found = findPart(child, mime)
        if (found) return found
      }
    }
    return null
  }

  const plain = findPart(payload, 'text/plain')
  if (plain) return plain.trim()

  const html = findPart(payload, 'text/html')
  if (html) {
    return decodeHtmlEntities(
      html
        .replace(/<style[\s\S]*?<\/style>/gi, '')
        .replace(/<script[\s\S]*?<\/script>/gi, '')
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/<\/p>/gi, '\n\n')
        .replace(/<[^>]+>/g, ' ')
        .replace(/[ \t]+/g, ' ')
        .replace(/\n{3,}/g, '\n\n')
        .trim()
    )
  }

  return ''
}

const ATTACHMENT_PART_FIELDS =
  'filename,mimeType,body(size,attachmentId),parts(filename,mimeType,body(size,attachmentId),parts(filename,mimeType,body(size,attachmentId),parts(filename,mimeType,body(size,attachmentId))))'

const METADATA_WITH_ATTACHMENTS_FIELDS = `id,threadId,labelIds,snippet,internalDate,payload(headers(name,value),${ATTACHMENT_PART_FIELDS})`

export function extractAttachments(payload?: GmailPayloadPart): EmailAttachment[] {
  const out: EmailAttachment[] = []
  const walk = (part?: GmailPayloadPart) => {
    if (!part) return
    const filename = (part.filename || '').trim()
    if (filename.length > 0) {
      out.push({
        filename,
        mimeType: part.mimeType || 'application/octet-stream',
        sizeBytes: Math.max(0, Number(part.body?.size || 0))
      })
    }
    if (part.parts) {
      for (const child of part.parts) {
        walk(child)
      }
    }
  }
  walk(payload)
  return out
}

export interface GmailRawMessage {
  id: string
  threadId: string
  labelIds?: string[]
  snippet?: string
  internalDate?: string
  payload?: GmailPayloadPart
}

export function parseGmailMessageToEmail(
  msg: GmailRawMessage,
  knownNoAttachments = false
): EmailMessage {
  const headers = msg.payload?.headers || []
  const getHeader = (name: string) =>
    headers.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value || ''

  const { fromName, fromEmail } = parseFromHeader(getHeader('From'))
  const subject = getHeader('Subject') || '(no subject)'
  const timestamp = msg.internalDate ? Number(msg.internalDate) : Date.now()
  const labelIds = msg.labelIds || ['INBOX']
  const attachments = knownNoAttachments ? [] : extractAttachments(msg.payload)

  const email: EmailMessage = {
    id: msg.id,
    threadId: msg.threadId,
    fromName,
    fromEmail,
    subject,
    snippet: decodeHtmlEntities(msg.snippet || ''),
    dateIso: new Date(timestamp).toISOString(),
    timestamp,
    labelIds,
    isUnread: labelIds.includes('UNREAD'),
    hasAttachments: attachments.length > 0,
    attachments
  }
  email.clusterKey = computeClusterKey(email)
  return email
}

export interface BatchPartResult {
  contentId?: string
  status: number
  bodyText: string
  json?: unknown
}

/**
 * Parses a Gmail HTTP multipart/mixed batch response into individual sub-responses.
 */
export function parseGmailBatchResponse(contentType: string, rawBody: string): BatchPartResult[] {
  const boundaryMatch = contentType.match(/boundary=([^\s;]+)/i)
  if (!boundaryMatch) return []
  const boundary = boundaryMatch[1].replace(/^["']|["']$/g, '')
  const delimiter = `--${boundary}`

  const segments = rawBody.split(delimiter)
  const results: BatchPartResult[] = []

  for (const seg of segments) {
    const trimmed = seg.trim()
    if (!trimmed || trimmed === '--') continue

    // Normalize line endings for reliable header/body splitting
    const normalized = seg.replace(/\r\n/g, '\n')
    // Part headers come before the first blank line; inner HTTP response comes after
    const firstSplit = normalized.indexOf('\n\n')
    if (firstSplit < 0) continue

    const partHeaders = normalized.slice(0, firstSplit)
    const cidMatch = partHeaders.match(/^Content-ID:\s*<?([^>\r\n]+)>?/im)
    const contentId = cidMatch ? cidMatch[1].trim() : undefined

    const innerHttp = normalized.slice(firstSplit + 2).trimStart()
    const statusMatch = innerHttp.match(/^HTTP\/[0-9.]+\s+(\d{3})/i)
    if (!statusMatch) continue
    const status = Number(statusMatch[1])

    const httpBodySplit = innerHttp.indexOf('\n\n')
    const bodyText = httpBodySplit >= 0 ? innerHttp.slice(httpBodySplit + 2).trim() : ''

    let json: unknown
    if (bodyText.startsWith('{') || bodyText.startsWith('[')) {
      try {
        json = JSON.parse(bodyText)
      } catch {
        json = undefined
      }
    }

    results.push({ contentId, status, bodyText, json })
  }

  return results
}

export interface GmailHistoryRecord {
  messagesAdded?: Array<{ message?: { id?: string; labelIds?: string[] } }>
  messagesDeleted?: Array<{ message?: { id?: string } }>
  labelsAdded?: Array<{ message?: { id?: string; labelIds?: string[] }; labelIds?: string[] }>
  labelsRemoved?: Array<{ message?: { id?: string; labelIds?: string[] }; labelIds?: string[] }>
}

export interface GmailHistoryDelta {
  expired: boolean
  latestHistoryId?: string
  addedIds: string[]
  removedIds: string[]
}

/**
 * Computes net INBOX additions and removals from a sequence of Gmail History records.
 */
export function extractInboxHistoryDelta(records: GmailHistoryRecord[]): {
  addedIds: string[]
  removedIds: string[]
} {
  // Track the final state per messageId in chronological order
  const state = new Map<string, 'added' | 'removed'>()

  for (const rec of records) {
    if (rec.messagesAdded) {
      for (const item of rec.messagesAdded) {
        const id = item.message?.id
        const labels = item.message?.labelIds || []
        if (id && labels.includes('INBOX')) {
          state.set(id, 'added')
        }
      }
    }
    if (rec.labelsAdded) {
      for (const item of rec.labelsAdded) {
        const id = item.message?.id
        if (id && item.labelIds?.includes('INBOX')) {
          state.set(id, 'added')
        }
      }
    }
    if (rec.labelsRemoved) {
      for (const item of rec.labelsRemoved) {
        const id = item.message?.id
        if (id && item.labelIds?.includes('INBOX')) {
          state.set(id, 'removed')
        }
      }
    }
    if (rec.messagesDeleted) {
      for (const item of rec.messagesDeleted) {
        const id = item.message?.id
        if (id) {
          state.set(id, 'removed')
        }
      }
    }
  }

  const addedIds: string[] = []
  const removedIds: string[] = []
  for (const [id, st] of state.entries()) {
    if (st === 'added') addedIds.push(id)
    else removedIds.push(id)
  }
  return { addedIds, removedIds }
}

export class GmailClient {
  private nextSlotAt = 0

  constructor(private auth: GmailAuthManager) {}

  /** Smooth pacer (~38 req/s) to stay safely under Gmail's 250 quota-units/sec (50 gets/sec) limit */
  private async paceRequest(minSpacingMs = 26): Promise<void> {
    const now = Date.now()
    const waitUntil = Math.max(now, this.nextSlotAt)
    this.nextSlotAt = waitUntil + minSpacingMs
    const delay = waitUntil - now
    if (delay > 0) {
      await new Promise((r) => setTimeout(r, delay))
    }
  }

  private async request<T>(path: string, init?: RequestInit, attempt = 0): Promise<T> {
    await this.paceRequest()
    const token = await this.auth.getValidAccessToken()
    const res = await fetch(`${GMAIL_API_BASE}${path}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        ...(init?.headers || {})
      }
    })

    if (res.status === 401 && attempt === 0) {
      await this.auth.getValidAccessToken(true)
      return this.request<T>(path, init, attempt + 1)
    }

    if (res.status === 429 || (res.status >= 500 && res.status < 600)) {
      if (attempt < 8) {
        const retryAfterSec = Number(res.headers.get('retry-after') || 0)
        const backoffMs =
          retryAfterSec > 0
            ? retryAfterSec * 1000 + Math.random() * 300
            : Math.min(15000, 600 * Math.pow(2, attempt) + Math.random() * 400)
        await new Promise((r) => setTimeout(r, backoffMs))
        return this.request<T>(path, init, attempt + 1)
      }
    }

    if (!res.ok) {
      const body = await res.text()
      // Gmail also reports per-user quota bursts via HTTP 403 rateLimitExceeded
      if (res.status === 403 && /rateLimitExceeded|userRateLimitExceeded/i.test(body) && attempt < 8) {
        const backoffMs = Math.min(15000, 800 * Math.pow(2, attempt) + Math.random() * 400)
        await new Promise((r) => setTimeout(r, backoffMs))
        return this.request<T>(path, init, attempt + 1)
      }
      throw new Error(`Gmail API ${res.status}: ${body.slice(0, 240)}`)
    }

    if (res.status === 204) return undefined as T
    const text = await res.text()
    return text ? (JSON.parse(text) as T) : (undefined as T)
  }

  async getProfile(): Promise<{ emailAddress: string; historyId: string; messagesTotal: number }> {
    return this.request('/profile')
  }

  async listLabels(): Promise<FolderLabel[]> {
    const data = await this.request<{
      labels?: Array<{
        id: string
        name: string
        type: string
        color?: { backgroundColor?: string }
        messagesTotal?: number
      }>
    }>('/labels')

    const raw = data.labels || []
    let colorIdx = 0
    return raw
      .filter((l) => l.type === 'user')
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((l) => {
        const idx = colorIdx++
        return {
          id: l.id,
          name: l.name,
          color: l.color?.backgroundColor || FOLDER_COLOR_PALETTE[idx % FOLDER_COLOR_PALETTE.length],
          type: 'user' as const,
          side: idx % 2 === 0 ? ('left' as const) : ('right' as const),
          messageCount: l.messagesTotal ?? 0
        }
      })
  }

  async createLabel(name: string, color?: string): Promise<FolderLabel> {
    const created = await this.request<{ id: string; name: string }>('/labels', {
      method: 'POST',
      body: JSON.stringify({
        name: name.trim(),
        labelListVisibility: 'labelShow',
        messageListVisibility: 'show'
      })
    })
    return {
      id: created.id,
      name: created.name,
      color: color || FOLDER_COLOR_PALETTE[Math.floor(Math.random() * FOLDER_COLOR_PALETTE.length)],
      type: 'user',
      side: 'right',
      messageCount: 0
    }
  }

  async listAllInboxMessageIds(onProgress?: (found: number) => void): Promise<string[]> {
    const ids: string[] = []
    let pageToken: string | undefined

    do {
      const params = new URLSearchParams({
        labelIds: 'INBOX',
        maxResults: '500'
      })
      if (pageToken) params.set('pageToken', pageToken)

      const page = await this.request<{
        messages?: Array<{ id: string }>
        nextPageToken?: string
      }>(`/messages?${params.toString()}`)

      if (page.messages) {
        for (const m of page.messages) ids.push(m.id)
      }
      onProgress?.(ids.length)
      pageToken = page.nextPageToken
    } while (pageToken)

    return ids
  }

  /**
   * Quickly lists all INBOX message IDs that have attachments (~2s total) so bulk sync can use
   * ultra-fast format=metadata for the ~85% of emails without attachments.
   */
  async listInboxAttachmentMessageIds(): Promise<Set<string>> {
    const ids = new Set<string>()
    let pageToken: string | undefined

    do {
      const params = new URLSearchParams({
        labelIds: 'INBOX',
        q: 'has:attachment',
        maxResults: '500'
      })
      if (pageToken) params.set('pageToken', pageToken)

      const page = await this.request<{
        messages?: Array<{ id: string }>
        nextPageToken?: string
      }>(`/messages?${params.toString()}`)

      if (page.messages) {
        for (const m of page.messages) ids.add(m.id)
      }
      pageToken = page.nextPageToken
    } while (pageToken)

    return ids
  }

  /**
   * Fetches incremental INBOX changes since `startHistoryId` via Gmail History API.
   * Returns `{ expired: true }` on HTTP 404 so caller can fall back to full reconciliation.
   */
  async listInboxHistory(startHistoryId: string): Promise<GmailHistoryDelta> {
    const allRecords: GmailHistoryRecord[] = []
    let pageToken: string | undefined
    let latestHistoryId: string | undefined

    do {
      const params = new URLSearchParams({
        startHistoryId,
        labelId: 'INBOX',
        maxResults: '500'
      })
      params.append('historyTypes', 'messageAdded')
      params.append('historyTypes', 'messageDeleted')
      params.append('historyTypes', 'labelAdded')
      params.append('historyTypes', 'labelRemoved')
      if (pageToken) params.set('pageToken', pageToken)

      await this.paceRequest()
      let token = await this.auth.getValidAccessToken()
      let res = await fetch(`${GMAIL_API_BASE}/history?${params.toString()}`, {
        headers: { Authorization: `Bearer ${token}` }
      })

      if (res.status === 401) {
        token = await this.auth.getValidAccessToken(true)
        res = await fetch(`${GMAIL_API_BASE}/history?${params.toString()}`, {
          headers: { Authorization: `Bearer ${token}` }
        })
      }

      if (res.status === 404) {
        return { expired: true, addedIds: [], removedIds: [] }
      }

      if (!res.ok) {
        const body = await res.text()
        throw new Error(`Gmail History API ${res.status}: ${body.slice(0, 240)}`)
      }

      const page = (await res.json()) as {
        history?: GmailHistoryRecord[]
        historyId?: string
        nextPageToken?: string
      }

      if (page.historyId) latestHistoryId = page.historyId
      if (page.history) allRecords.push(...page.history)
      pageToken = page.nextPageToken
    } while (pageToken)

    const { addedIds, removedIds } = extractInboxHistoryDelta(allRecords)
    return {
      expired: false,
      latestHistoryId: latestHistoryId || startHistoryId,
      addedIds,
      removedIds
    }
  }

  async fetchMessageMetadata(id: string, knownNoAttachments = false): Promise<EmailMessage | null> {
    try {
      const params = knownNoAttachments
        ? new URLSearchParams([
            ['format', 'metadata'],
            ['metadataHeaders', 'From'],
            ['metadataHeaders', 'Subject'],
            ['metadataHeaders', 'Date']
          ])
        : new URLSearchParams({
            format: 'full',
            fields: METADATA_WITH_ATTACHMENTS_FIELDS
          })

      const msg = await this.request<GmailRawMessage>(
        `/messages/${encodeURIComponent(id)}?${params.toString()}`
      )
      return parseGmailMessageToEmail(msg, knownNoAttachments)
    } catch {
      return null
    }
  }

  /**
   * Fetches up to 25 messages in ONE single HTTP POST via Gmail's /batch/gmail/v1 endpoint.
   * Uses ultra-fast format=metadata for messages not in `attachmentIdSet`, and format=full
   * with a minimal attachment-only fields projection for messages with attachments.
   * Automatically retries any rate-limited sub-items cleanly.
   */
  async fetchMetadataBatch(
    ids: string[],
    attachmentIdSet?: Set<string>,
    attempt = 0
  ): Promise<{ emails: EmailMessage[]; failedIds: string[] }> {
    if (ids.length === 0) return { emails: [], failedIds: [] }

    // Pace entire batch so 25 gets (125 quota units) stays comfortably under Gmail's 250 units/s cap
    await this.paceRequest(Math.max(250, ids.length * 24))

    const boundary = `postal_batch_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
    const parts: string[] = []

    ids.forEach((id, idx) => {
      const knownNoAttachments = attachmentIdSet ? !attachmentIdSet.has(id) : false
      const query = knownNoAttachments
        ? 'format=metadata&metadataHeaders=From&metadataHeaders=Subject&metadataHeaders=Date'
        : `format=full&fields=${encodeURIComponent(METADATA_WITH_ATTACHMENTS_FIELDS)}`

      parts.push(
        `--${boundary}\r\n` +
          `Content-Type: application/http\r\n` +
          `Content-ID: <item_${idx}>\r\n\r\n` +
          `GET /gmail/v1/users/me/messages/${encodeURIComponent(id)}?${query} HTTP/1.1\r\n\r\n`
      )
    })

    const payload = parts.join('') + `--${boundary}--\r\n`
    const token = await this.auth.getValidAccessToken()
    const res = await fetch(GMAIL_BATCH_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': `multipart/mixed; boundary=${boundary}`
      },
      body: payload
    })

    if (res.status === 401 && attempt === 0) {
      await this.auth.getValidAccessToken(true)
      return this.fetchMetadataBatch(ids, attachmentIdSet, attempt + 1)
    }

    if (res.status === 429 || (res.status >= 500 && res.status < 600)) {
      if (attempt < 6) {
        const backoffMs = Math.min(12000, 800 * Math.pow(2, attempt) + Math.random() * 400)
        await new Promise((r) => setTimeout(r, backoffMs))
        return this.fetchMetadataBatch(ids, attachmentIdSet, attempt + 1)
      }
      return { emails: [], failedIds: [...ids] }
    }

    if (!res.ok) {
      // Fallback gracefully to individual fetches if batch endpoint ever rejects
      const fallbackEmails: EmailMessage[] = []
      const failedIds: string[] = []
      for (const id of ids) {
        const knownNoAttachments = attachmentIdSet ? !attachmentIdSet.has(id) : false
        const em = await this.fetchMessageMetadata(id, knownNoAttachments)
        if (em) fallbackEmails.push(em)
        else failedIds.push(id)
      }
      return { emails: fallbackEmails, failedIds }
    }

    const contentType = res.headers.get('content-type') || ''
    const rawBody = await res.text()
    const parsedParts = parseGmailBatchResponse(contentType, rawBody)

    const emails: EmailMessage[] = []
    const retryIds: string[] = []
    const seenIndices = new Set<number>()

    for (const part of parsedParts) {
      const idxMatch = part.contentId?.match(/item_(\d+)/)
      if (!idxMatch) continue
      const idx = Number(idxMatch[1])
      const id = ids[idx]
      if (!id) continue
      seenIndices.add(idx)

      if (part.status === 200 && part.json && typeof part.json === 'object') {
        const knownNoAttachments = attachmentIdSet ? !attachmentIdSet.has(id) : false
        emails.push(parseGmailMessageToEmail(part.json as GmailRawMessage, knownNoAttachments))
      } else if (part.status === 404) {
        // Message was deleted between ID list and fetch — safely skip
      } else if (
        part.status === 429 ||
        part.status >= 500 ||
        (part.status === 403 && /rateLimitExceeded|userRateLimitExceeded/i.test(part.bodyText))
      ) {
        retryIds.push(id)
      }
    }

    // Any ID missing from batch response gets retried
    ids.forEach((id, idx) => {
      if (!seenIndices.has(idx)) retryIds.push(id)
    })

    if (retryIds.length > 0 && attempt < 5) {
      const backoffMs = Math.min(10000, 750 * Math.pow(2, attempt) + Math.random() * 350)
      await new Promise((r) => setTimeout(r, backoffMs))
      const retried = await this.fetchMetadataBatch(retryIds, attachmentIdSet, attempt + 1)
      emails.push(...retried.emails)
      return { emails, failedIds: retried.failedIds }
    }

    return { emails, failedIds: retryIds }
  }

  async fetchMessageAttachments(id: string): Promise<EmailAttachment[]> {
    const params = new URLSearchParams({
      format: 'full',
      fields: `payload(${ATTACHMENT_PART_FIELDS})`
    })
    const msg = await this.request<{ payload?: GmailPayloadPart }>(
      `/messages/${encodeURIComponent(id)}?${params.toString()}`
    )
    return extractAttachments(msg.payload)
  }

  async fetchMessageBody(id: string): Promise<string> {
    const msg = await this.request<{ snippet?: string; payload?: GmailPayloadPart }>(
      `/messages/${encodeURIComponent(id)}?format=full`
    )
    const body = extractReadableBody(msg.payload)
    return body || decodeHtmlEntities(msg.snippet || '')
  }

  private isNotFoundError(err: unknown): boolean {
    const msg = err instanceof Error ? err.message : String(err)
    return /Gmail API 404\b/i.test(msg)
  }

  async batchModify(ids: string[], addLabelIds: string[], removeLabelIds: string[]): Promise<void> {
    if (ids.length === 0) return
    // Gmail batchModify supports up to 1000 IDs per request
    for (let i = 0; i < ids.length; i += 1000) {
      const chunk = ids.slice(i, i + 1000)
      try {
        await this.request('/messages/batchModify', {
          method: 'POST',
          body: JSON.stringify({
            ids: chunk,
            addLabelIds,
            removeLabelIds
          })
        })
      } catch (err) {
        if (!this.isNotFoundError(err)) throw err
        // If even one message ID in the batch was already deleted in Gmail, batchModify returns 404.
        // Fall back to modifying each ID individually and skip any stale 404 message IDs.
        if (chunk.length === 1) continue
        await this.runWithConcurrency(chunk, 8, async (id) => {
          try {
            await this.request(`/messages/${encodeURIComponent(id)}/modify`, {
              method: 'POST',
              body: JSON.stringify({ addLabelIds, removeLabelIds })
            })
          } catch (innerErr) {
            if (!this.isNotFoundError(innerErr)) throw innerErr
          }
        })
      }
    }
  }

  async trashMessages(ids: string[]): Promise<void> {
    await this.runWithConcurrency(ids, 10, async (id) => {
      try {
        await this.request(`/messages/${encodeURIComponent(id)}/trash`, { method: 'POST' })
      } catch (err) {
        // Already permanently deleted in Gmail — treat as satisfied
        if (!this.isNotFoundError(err)) throw err
      }
    })
  }

  async untrashMessages(ids: string[]): Promise<void> {
    await this.runWithConcurrency(ids, 10, async (id) => {
      try {
        await this.request(`/messages/${encodeURIComponent(id)}/untrash`, { method: 'POST' })
      } catch (err) {
        if (!this.isNotFoundError(err)) throw err
      }
    })
  }

  async runWithConcurrency<T>(
    items: T[],
    concurrency: number,
    worker: (item: T) => Promise<void>
  ): Promise<void> {
    let cursor = 0
    const runners = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
      while (cursor < items.length) {
        const idx = cursor++
        await worker(items[idx])
      }
    })
    await Promise.all(runners)
  }
}
