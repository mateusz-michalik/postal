import { computeClusterKey } from '@shared/clustering'
import { FOLDER_COLOR_PALETTE } from '@shared/demoData'
import type { EmailAttachment, EmailMessage, FolderLabel } from '@shared/types'
import type { GmailAuthManager } from './auth'

const GMAIL_API_BASE = 'https://gmail.googleapis.com/gmail/v1/users/me'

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

  async fetchMessageMetadata(id: string): Promise<EmailMessage | null> {
    try {
      const params = new URLSearchParams({
        format: 'full',
        fields: METADATA_WITH_ATTACHMENTS_FIELDS
      })

      const msg = await this.request<{
        id: string
        threadId: string
        labelIds?: string[]
        snippet?: string
        internalDate?: string
        payload?: GmailPayloadPart
      }>(`/messages/${encodeURIComponent(id)}?${params.toString()}`)

      const headers = msg.payload?.headers || []
      const getHeader = (name: string) =>
        headers.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value || ''

      const { fromName, fromEmail } = parseFromHeader(getHeader('From'))
      const subject = getHeader('Subject') || '(no subject)'
      const timestamp = msg.internalDate ? Number(msg.internalDate) : Date.now()
      const labelIds = msg.labelIds || ['INBOX']
      const attachments = extractAttachments(msg.payload)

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
    } catch {
      return null
    }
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

  async batchModify(ids: string[], addLabelIds: string[], removeLabelIds: string[]): Promise<void> {
    if (ids.length === 0) return
    // Gmail batchModify supports up to 1000 IDs per request
    for (let i = 0; i < ids.length; i += 1000) {
      const chunk = ids.slice(i, i + 1000)
      await this.request('/messages/batchModify', {
        method: 'POST',
        body: JSON.stringify({
          ids: chunk,
          addLabelIds,
          removeLabelIds
        })
      })
    }
  }

  async trashMessages(ids: string[]): Promise<void> {
    await this.runWithConcurrency(ids, 12, async (id) => {
      await this.request(`/messages/${encodeURIComponent(id)}/trash`, { method: 'POST' })
    })
  }

  async untrashMessages(ids: string[]): Promise<void> {
    await this.runWithConcurrency(ids, 12, async (id) => {
      await this.request(`/messages/${encodeURIComponent(id)}/untrash`, { method: 'POST' })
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
