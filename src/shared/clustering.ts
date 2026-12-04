import type { EmailMessage, EmailStack, SortOrder } from './types'

const SYSTEM_LABEL_IDS = new Set([
  'INBOX',
  'SENT',
  'DRAFT',
  'SPAM',
  'TRASH',
  'UNREAD',
  'STARRED',
  'IMPORTANT',
  'CATEGORY_PERSONAL',
  'CATEGORY_SOCIAL',
  'CATEGORY_PROMOTIONS',
  'CATEGORY_UPDATES',
  'CATEGORY_FORUMS'
])

/**
 * Common shipping/notification prefix templates where the suffix is just a variable item/event name.
 * Matching these lets e.g. "Delivered: Running Shoes" and "Delivered: Coffee Grinder" cluster together.
 */
const VARIABLE_SUFFIX_PATTERNS: Array<{ regex: RegExp; canonical: string }> = [
  { regex: /^(your\s+(?:[\w.]+\s+)?order\s+of\s+).+?(has\s+shipped|is\s+on\s+the\s+way|was\s+delivered|has\s+been\s+delivered|is\s+out\s+for\s+delivery).*$/i, canonical: '$1<item> $2' },
  { regex: /^(your\s+(?:[\w.]+\s+)?order)\s+(?:for\s+)?.+?(has\s+shipped|is\s+on\s+the\s+way|is\s+out\s+for\s+delivery|has\s+arrived|was\s+delivered|is\s+confirmed).*$/i, canonical: '$1 $2' },
  { regex: /^(delivered|shipped|dispatched|out for delivery|on the way|arriving today|arriving tomorrow|order confirmed|order confirmation|booking confirmation|tracking update)\b.*$/i, canonical: '$1: <item>' },
  { regex: /^(your\s+receipt\s+from\s+[\w\s.&'-]+?)\s*[:\-–—(\[].+$/i, canonical: '$1' },
  { regex: /^(receipt\s+for\s+your\s+payment\s+to\s+[\w\s.&'-]+?)\s*[:\-–—(\[].+$/i, canonical: '$1' },
  { regex: /^(your\s+(?:monthly\s+|quarterly\s+)?(?:electricity\s+|gas\s+|water\s+|internet\s+)?(?:bill|invoice|statement|e-?statement)\s+(?:is\s+ready|for)).*$/i, canonical: '$1' },
  { regex: /^(payment\s+(?:received|confirmation|reminder|processed)).*$/i, canonical: '$1' },
  { regex: /^(you\s+appeared\s+in\s+\d+\s+searches\s+this\s+week).*$/i, canonical: 'you appeared in <num> searches this week' },
  { regex: /^(weekly\s+[\w\s]+?)\s*[-–—]\s*term\s+\d+.*$/i, canonical: '$1' },
  { regex: /^(saturday\s+match\s+fixture[\w\s&]*?)\s*[-–—]\s*round\s+\d+.*$/i, canonical: '$1' },
  { regex: /^(reminder:\s*[\w\s']+?)\s+(?:on|at|for)\s+.+$/i, canonical: '$1' }
]

/**
 * Normalizes an email subject into a structural pattern so duplicate/template emails cluster together.
 */
export function normalizeSubjectTemplate(rawSubject: string): string {
  let s = (rawSubject || '').trim()
  if (!s) return '(no subject)'

  // Strip Re:, Fwd:, Fw: prefixes repeatedly
  s = s.replace(/^(?:(?:re|fwd|fw)\s*:\s*)+/i, '').trim()

  // Strip quoted variable substrings like "Anko 4-Slice Toaster"
  s = s.replace(/[""“”][^""“”]{2,80}[""“”]/g, '<item>')

  // Apply template suffix collapses before general token stripping
  for (const { regex, canonical } of VARIABLE_SUFFIX_PATTERNS) {
    if (regex.test(s)) {
      s = s.replace(regex, canonical)
      break
    }
  }

  // Strip order / invoice / reference codes (e.g. #123-4567890-1234567, INV-2025-09, #88412)
  s = s.replace(/\b(?:order|inv|invoice|ref|receipt|case|ticket|booking|confirmation)\s*(?:#|no\.?|number)?\s*[a-z0-9-]{3,}/gi, '<ref>')
  s = s.replace(/#[a-z0-9-]{2,}/gi, '<id>')

  // Strip currency amounts ($49.95, AUD 120.00, £12)
  s = s.replace(/(?:aud|usd|nzd|cad|eur|gbp|\$|£|€)\s?\d[\d,]*(?:\.\d{1,2})?/gi, '<amount>')

  // Strip dates (2025-03-14, 14/03/2025, Mar 14 2025, March 2025, 14th March)
  s = s.replace(/\b\d{4}[-/]\d{1,2}[-/]\d{1,2}\b/g, '<date>')
  s = s.replace(/\b\d{1,2}[-/]\d{1,2}[-/]\d{2,4}\b/g, '<date>')
  s = s.replace(
    /\b(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+\d{1,2}(?:st|nd|rd|th)?(?:,?\s+\d{2,4})?\b/gi,
    '<date>'
  )
  s = s.replace(
    /\b\d{1,2}(?:st|nd|rd|th)?\s+(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)(?:,?\s+\d{2,4})?\b/gi,
    '<date>'
  )
  s = s.replace(
    /\b(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+\d{4}\b/gi,
    '<month>'
  )
  s = s.replace(/\b(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/gi, '<day>')

  // Strip remaining standalone multi-digit numbers (4+ digits or account tails)
  s = s.replace(/\b\d{3,}\b/g, '<num>')

  // Lowercase & normalize whitespace/punctuation
  s = s
    .toLowerCase()
    .replace(/[^\w<>]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

  return s || '(no subject)'
}

export function normalizeSenderKey(fromEmail: string): string {
  const email = (fromEmail || '').trim().toLowerCase()
  return email || 'unknown@sender'
}

export function computeClusterKey(email: Pick<EmailMessage, 'fromEmail' | 'subject'>): string {
  return `${normalizeSenderKey(email.fromEmail)}::${normalizeSubjectTemplate(email.subject)}`
}

export function extractUserLabelIds(labelIds: string[]): string[] {
  return labelIds.filter((id) => !SYSTEM_LABEL_IDS.has(id))
}

export interface BuildStacksOptions {
  sortOrder: SortOrder
  /** Email IDs manually pulled out of a stack as outliers */
  standaloneIds?: Set<string>
  /** Sender email addresses explicitly expanded to group all emails from that sender */
  expandedSenders?: Set<string>
  /** Stack IDs skipped in the current session (pushed to the end of the queue) */
  skippedStackIds?: Set<string>
}

/**
 * Groups inbox emails into actionable card stacks:
 * 1. Gmail conversation threads (shared threadId with 2+ inbox messages) are always
 *    kept together as a single Thread card so replies never split apart and always move together.
 * 2. Single-message emails are clustered by sender + normalized subject template (or by sender
 *    when expanded), respecting manual outlier ejections, sort order, and skipped stacks.
 */
export function buildEmailStacks(emails: EmailMessage[], options: BuildStacksOptions): EmailStack[] {
  const { sortOrder, standaloneIds = new Set(), expandedSenders = new Set(), skippedStackIds = new Set() } = options

  // Step 1: Partition all INBOX messages by Gmail threadId first so threaded replies stay unified
  const byThread = new Map<string, EmailMessage[]>()
  for (const email of emails) {
    if (!email.labelIds.includes('INBOX')) continue
    const tid = email.threadId || email.id
    const group = byThread.get(tid)
    if (group) {
      group.push(email)
    } else {
      byThread.set(tid, [email])
    }
  }

  const buckets = new Map<
    string,
    { emails: EmailMessage[]; isSenderExpanded: boolean; isThread: boolean }
  >()

  for (const [threadId, threadEmails] of byThread.entries()) {
    if (threadEmails.length > 1) {
      // Multi-message Gmail thread: keep all messages of the conversation unified
      const uniqueSenders = new Set(threadEmails.map((m) => normalizeSenderKey(m.fromEmail)))
      const singleSender = uniqueSenders.size === 1 ? Array.from(uniqueSenders)[0] : null

      if (singleSender && expandedSenders.has(singleSender)) {
        const key = `sender::${singleSender}`
        const existing = buckets.get(key)
        if (existing) {
          existing.emails.push(...threadEmails)
          existing.isThread = false
        } else {
          buckets.set(key, { emails: [...threadEmails], isSenderExpanded: true, isThread: false })
        }
      } else {
        buckets.set(`thread::${threadId}`, {
          emails: [...threadEmails],
          isSenderExpanded: false,
          isThread: true
        })
      }
      continue
    }

    // Single-message thread: cluster by sender + normalized subject template
    const email = threadEmails[0]
    const isStandalone = email.isStandalone || standaloneIds.has(email.id)
    const senderKey = normalizeSenderKey(email.fromEmail)

    let bucketKey: string
    let isSenderExpanded = false

    if (isStandalone) {
      bucketKey = `standalone::${email.id}`
    } else if (expandedSenders.has(senderKey)) {
      bucketKey = `sender::${senderKey}`
      isSenderExpanded = true
    } else {
      bucketKey = email.clusterKey || computeClusterKey(email)
    }

    const existing = buckets.get(bucketKey)
    if (existing) {
      existing.emails.push(email)
    } else {
      buckets.set(bucketKey, { emails: [email], isSenderExpanded, isThread: false })
    }
  }

  const stacks: EmailStack[] = []

  for (const [clusterKey, bucket] of buckets.entries()) {
    // Sort emails inside each stack newest-first so top card is most recent
    const sortedEmails = [...bucket.emails].sort((a, b) => b.timestamp - a.timestamp)
    const newest = sortedEmails[0]
    const oldest = sortedEmails[sortedEmails.length - 1]

    const labelSet = new Set<string>()
    const participantSet = new Set<string>()
    for (const msg of sortedEmails) {
      if (msg.fromName || msg.fromEmail) {
        participantSet.add(msg.fromName || msg.fromEmail)
      }
      for (const l of extractUserLabelIds(msg.labelIds)) {
        labelSet.add(l)
      }
    }

    stacks.push({
      id: clusterKey,
      clusterKey,
      isThread: bucket.isThread,
      participants: bucket.isThread ? Array.from(participantSet) : undefined,
      isSenderExpanded: bucket.isSenderExpanded,
      fromName: newest.fromName || newest.fromEmail,
      fromEmail: newest.fromEmail,
      displaySubject: newest.subject,
      emails: sortedEmails,
      newestTimestamp: newest.timestamp,
      oldestTimestamp: oldest.timestamp,
      existingLabelIds: Array.from(labelSet)
    })
  }

  stacks.sort((a, b) => {
    const aSkipped = skippedStackIds.has(a.id) ? 1 : 0
    const bSkipped = skippedStackIds.has(b.id) ? 1 : 0
    if (aSkipped !== bSkipped) return aSkipped - bSkipped

    if (sortOrder === 'largest') {
      if (b.emails.length !== a.emails.length) {
        return b.emails.length - a.emails.length
      }
      return b.newestTimestamp - a.newestTimestamp
    }

    if (sortOrder === 'newest') {
      return b.newestTimestamp - a.newestTimestamp
    }

    // oldest first
    return a.oldestTimestamp - b.oldestTimestamp
  })

  return stacks
}

/**
 * Returns how many inbox emails share the same sender (excluding standalone emails)
 * so the UI can show "Expand all 42 from this sender".
 */
export function countEmailsFromSender(
  emails: EmailMessage[],
  fromEmail: string,
  standaloneIds: Set<string> = new Set()
): number {
  const target = normalizeSenderKey(fromEmail)
  let count = 0
  for (const email of emails) {
    if (!email.labelIds.includes('INBOX')) continue
    if (email.isStandalone || standaloneIds.has(email.id)) continue
    if (normalizeSenderKey(email.fromEmail) === target) {
      count++
    }
  }
  return count
}
