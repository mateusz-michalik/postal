import { extractUserLabelIds, normalizeSenderKey } from './clustering'
import type { EmailFilterCriteria, EmailMessage, EmailStack, StackSenderSummary } from './types'

export const UNLABELLED_FILTER_ID = '__NONE__'

export const DEFAULT_EMAIL_FILTER: EmailFilterCriteria = {
  query: '',
  excludeQuery: '',
  fromQuery: '',
  fromMode: 'include',
  labelId: '',
  labelMode: 'include',
  attachments: 'any',
  age: 'any',
  beforeYear: 2020,
  unreadOnly: false,
  combineIntoSingleStack: true
}

export function countActiveFilterRules(filter: EmailFilterCriteria): number {
  let count = 0
  if (filter.query.trim()) count++
  if (filter.excludeQuery.trim()) count++
  if (filter.fromQuery.trim()) count++
  if (filter.labelId) count++
  if (filter.attachments !== 'any') count++
  if (filter.age !== 'any') count++
  if (filter.unreadOnly) count++
  return count
}

export function isFilterActive(filter: EmailFilterCriteria): boolean {
  return countActiveFilterRules(filter) > 0
}

/**
 * Matches comma-separated OR clauses where each clause's whitespace-separated words are ANDed.
 * Example: "myki top up, uber" => (contains "myki" AND "top" AND "up") OR (contains "uber").
 */
function matchesOrAndQuery(haystackLower: string, rawQuery: string): boolean {
  const clauses = rawQuery
    .split(',')
    .map((c) => c.trim().toLowerCase())
    .filter(Boolean)
  if (clauses.length === 0) return true

  return clauses.some((clause) => {
    const terms = clause.split(/\s+/).filter(Boolean)
    return terms.every((term) => haystackLower.includes(term))
  })
}

function emailHasAttachments(email: EmailMessage): boolean {
  return Boolean(email.hasAttachments || (email.attachments && email.attachments.length > 0))
}

/**
 * Filters inbox emails locally against the visual filter criteria (runs in <15ms on 30k+ emails).
 */
export function filterInboxEmails(
  emails: EmailMessage[],
  filter: EmailFilterCriteria,
  nowMs: number = Date.now()
): EmailMessage[] {
  if (!isFilterActive(filter)) {
    return emails.filter((e) => e.labelIds.includes('INBOX'))
  }

  const query = filter.query.trim()
  const excludeQuery = filter.excludeQuery.trim()
  const fromQuery = filter.fromQuery.trim()

  const dayMs = 86_400_000
  let maxTimestamp: number | null = null
  let minTimestamp: number | null = null

  if (filter.age === 'newer_30d') {
    minTimestamp = nowMs - 30 * dayMs
  } else if (filter.age === 'older_1y') {
    maxTimestamp = nowMs - 365 * dayMs
  } else if (filter.age === 'older_3y') {
    maxTimestamp = nowMs - 3 * 365 * dayMs
  } else if (filter.age === 'older_5y') {
    maxTimestamp = nowMs - 5 * 365 * dayMs
  } else if (filter.age === 'before_year' && filter.beforeYear && filter.beforeYear >= 1990) {
    maxTimestamp = Date.UTC(filter.beforeYear, 0, 1)
  }

  const result: EmailMessage[] = []

  for (const email of emails) {
    if (!email.labelIds.includes('INBOX')) continue

    if (filter.unreadOnly && !email.isUnread) continue

    if (filter.attachments === 'with' && !emailHasAttachments(email)) continue
    if (filter.attachments === 'without' && emailHasAttachments(email)) continue

    if (minTimestamp !== null && email.timestamp < minTimestamp) continue
    if (maxTimestamp !== null && email.timestamp >= maxTimestamp) continue

    // Label rule
    if (filter.labelId) {
      if (filter.labelId === UNLABELLED_FILTER_ID) {
        const hasAnyUserLabel = extractUserLabelIds(email.labelIds).length > 0
        if (filter.labelMode === 'include' && hasAnyUserLabel) continue
        if (filter.labelMode === 'exclude' && !hasAnyUserLabel) continue
      } else {
        const hasLabel = email.labelIds.includes(filter.labelId)
        if (filter.labelMode === 'include' && !hasLabel) continue
        if (filter.labelMode === 'exclude' && hasLabel) continue
      }
    }

    // From rule (supports comma-separated OR terms + Include/Exclude mode)
    if (fromQuery) {
      const fromHaystack = `${email.fromName} ${email.fromEmail}`.toLowerCase()
      const matchedFrom = matchesOrAndQuery(fromHaystack, fromQuery)
      if (filter.fromMode === 'include' && !matchedFrom) continue
      if (filter.fromMode === 'exclude' && matchedFrom) continue
    }

    // Main keyword + negative exclude keyword rules
    if (query || excludeQuery) {
      const textHaystack = `${email.subject} ${email.snippet} ${email.fromName} ${email.fromEmail}`.toLowerCase()
      if (query && !matchesOrAndQuery(textHaystack, query)) continue
      if (excludeQuery && matchesOrAndQuery(textHaystack, excludeQuery)) continue
    }

    result.push(email)
  }

  return result
}

/**
 * Bundles filtered inbox emails into a single Custom Stack so the user can inspect,
 * eject any outliers (individually or by sender), and sweep the rest in one action.
 */
export function buildCustomFilterStack(
  matchedEmails: EmailMessage[],
  options: {
    standaloneIds?: Set<string>
    excludedSenders?: Set<string>
  } = {}
): EmailStack[] {
  const { standaloneIds = new Set(), excludedSenders = new Set() } = options

  const kept = matchedEmails.filter((email) => {
    if (email.isStandalone || standaloneIds.has(email.id)) return false
    if (excludedSenders.has(normalizeSenderKey(email.fromEmail))) return false
    return true
  })

  if (kept.length === 0) return []

  const sortedEmails = [...kept].sort((a, b) => b.timestamp - a.timestamp)
  const newest = sortedEmails[0]
  const oldest = sortedEmails[sortedEmails.length - 1]

  const labelSet = new Set<string>()
  const senderMap = new Map<string, StackSenderSummary>()

  for (const msg of sortedEmails) {
    const sk = normalizeSenderKey(msg.fromEmail)
    const existingSender = senderMap.get(sk)
    if (existingSender) {
      existingSender.count++
    } else {
      senderMap.set(sk, {
        fromEmail: msg.fromEmail,
        fromName: msg.fromName || msg.fromEmail,
        count: 1
      })
    }
    for (const l of extractUserLabelIds(msg.labelIds)) {
      labelSet.add(l)
    }
  }

  const senderBreakdown = Array.from(senderMap.values()).sort((a, b) => b.count - a.count)

  return [
    {
      id: 'custom::filter',
      clusterKey: 'custom::filter',
      groupKind: 'custom',
      groupBadgeLabel: 'Custom Filter',
      senderBreakdown: senderBreakdown.length > 1 ? senderBreakdown : undefined,
      isThread: false,
      isSenderExpanded: false,
      fromName: newest.fromName || newest.fromEmail,
      fromEmail: newest.fromEmail,
      displaySubject: newest.subject,
      emails: sortedEmails,
      newestTimestamp: newest.timestamp,
      oldestTimestamp: oldest.timestamp,
      existingLabelIds: Array.from(labelSet)
    }
  ]
}
