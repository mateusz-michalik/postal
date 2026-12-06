import type {
  ClusterMode,
  EmailMessage,
  EmailStack,
  SortOrder,
  StackGroupKind,
  StackSenderSummary
} from './types'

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
 * Consumer webmail domains where different people share the same domain.
 * Never merge different individuals under "gmail" or "outlook" in Brand mode.
 */
const PERSONAL_EMAIL_DOMAINS = new Set([
  'gmail.com',
  'googlemail.com',
  'outlook.com',
  'hotmail.com',
  'hotmail.com.au',
  'hotmail.co.uk',
  'live.com',
  'live.com.au',
  'msn.com',
  'yahoo.com',
  'yahoo.com.au',
  'yahoo.co.uk',
  'icloud.com',
  'me.com',
  'mac.com',
  'proton.me',
  'protonmail.com',
  'fastmail.com',
  'hey.com',
  'aol.com',
  'bigpond.com',
  'bigpond.net.au',
  'optusnet.com.au'
])

const MULTI_PART_TLDS = new Set([
  'com.au',
  'net.au',
  'org.au',
  'edu.au',
  'gov.au',
  'co.uk',
  'org.uk',
  'ac.uk',
  'co.nz',
  'org.nz',
  'co.jp',
  'com.sg',
  'com.br',
  'co.za',
  'co.in',
  'com.hk'
])

const SOCIAL_BRAND_KEYS = new Set([
  'linkedin',
  'facebook',
  'facebookmail',
  'instagram',
  'twitter',
  'x',
  'reddit',
  'redditmail',
  'youtube',
  'tiktok',
  'pinterest',
  'meetup',
  'nextdoor',
  'quora',
  'discord',
  'strava'
])

/**
 * High-risk exception keywords that trigger the Outlier Shield in Smart mode,
 * keeping disputes, warranties, refunds, overdue notices, etc. out of bulk cross-vendor stacks.
 */
const OUTLIER_EXCEPTION_REGEX =
  /\b(?:refund|return\s+(?:label|request|approved|processed)|warranty|dispute|chargeback|overdue|final\s+notice|past\s+due|payment\s+failed|failed\s+payment|card\s+declined|declined|suspended|action\s+required|recall|fraud|unauthori[sz]ed|legal\s+notice|debt\s+collection)\b/i

const PROMO_TEXT_REGEX =
  /\b(?:flash\s+sale|clearance|%\s*off|black\s+friday|cyber\s+monday|mega\s+deals?|voucher\s+expires|exclusive\s+offer|limited\s+time|final\s+hours|sitewide|free\s+(?:express\s+)?shipping|price\s+drop|early\s+access|don['’]t\s+miss\s+out|shop\s+now|weekend\s+deals?)\b/i

const PROMO_SENDER_PREFIX_REGEX = /^(?:deals|promo|promos|marketing|newsletter|news|offers|sales|shop|store)@/i

const SECURITY_INTENT_REGEX =
  /\b(?:verification\s+code|security\s+code|one-?time\s+(?:passcode|password|code|pin)|netcode|\botp\b|2fa|two-?factor|sign-?in\s+(?:attempt|alert|code|notification)|new\s+(?:login|sign-?in|device)|reset\s+your\s+password|password\s+reset|confirm\s+your\s+email|magic\s+link|login\s+link)\b/i

const SHIPPING_INTENT_REGEX =
  /\b(?:is\s+on\s+the\s+way|has\s+shipped|has\s+been\s+shipped|order\s+shipped|dispatched|out\s+for\s+delivery|has\s+been\s+delivered|was\s+delivered|arriving\s+(?:today|tomorrow)|tracking\s+(?:update|number)|parcel\s+(?:is|has|ready|locker|arriving)|delivery\s+update|your\s+package|on\s+board\s+for\s+delivery)\b/i

const RECEIPT_INTENT_REGEX =
  /\b(?:order\s+confirm(?:ed|ation)|thanks?\s+for\s+your\s+(?:order|purchase)|your\s+receipt\s+from|e-?receipt|payment\s+(?:confirmation|received)|receipt\s+for\s+your\s+payment|booking\s+confirmation)\b/i

const BILLS_INTENT_REGEX =
  /\b(?:(?:electricity|gas|water|internet|nbn|mobile|phone|utility|council|rates)\s+bill|your\s+(?:monthly\s+|quarterly\s+)?(?:bill|e-?statement|statement|invoice)\s+(?:is\s+ready|for)|invoice\s*#|monthly\s+(?:e-?)?statement|account\s+statement)\b/i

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

  // Strip remaining standalone multi-digit numbers (3+ digits or account tails)
  s = s.replace(/\b\d{3,}\b/g, '<num>')

  // Lowercase & normalize whitespace/punctuation
  s = s
    .toLowerCase()
    .replace(/[^\w<>]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

  return s || '(no subject)'
}

const BARE_EMAIL_REGEX = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i

export function normalizeSenderKey(fromEmail: string): string {
  const raw = (fromEmail || '').trim().toLowerCase()
  if (!raw) return 'unknown@sender'
  const match = raw.match(BARE_EMAIL_REGEX)
  return match ? match[0] : raw
}

export function computeClusterKey(email: Pick<EmailMessage, 'fromEmail' | 'subject'>): string {
  return `${normalizeSenderKey(email.fromEmail)}::${normalizeSubjectTemplate(email.subject)}`
}

export function extractUserLabelIds(labelIds: string[]): string[] {
  return labelIds.filter((id) => !SYSTEM_LABEL_IDS.has(id))
}

/**
 * Extracts a normalized brand key from a sender's email domain (e.g.
 * "ship-confirm@amazon.com.au" -> "amazon", "ebay@reply1.ebay.com.au" -> "ebay").
 * Returns null for personal consumer webmail domains so different people never collide.
 */
export function extractBrandKey(fromEmail: string): string | null {
  const normalized = normalizeSenderKey(fromEmail)
  const atIdx = normalized.lastIndexOf('@')
  if (atIdx < 0) return null
  const domain = normalized.slice(atIdx + 1).trim()
  if (!domain || !domain.includes('.')) return null
  if (PERSONAL_EMAIL_DOMAINS.has(domain)) return null

  const parts = domain.split('.').filter(Boolean)
  if (parts.length < 2) return null

  const lastTwo = parts.slice(-2).join('.')
  if (MULTI_PART_TLDS.has(lastTwo) && parts.length >= 3) {
    return parts[parts.length - 3]
  }
  return parts[parts.length - 2]
}

function formatBrandLabel(brandKey: string, fallbackName: string): string {
  // Prefer clean human sender display name when short & tidy, else title-case the brand key
  const cleaned = (fallbackName || '').trim()
  if (cleaned && !cleaned.includes('@') && cleaned.length <= 24) {
    return cleaned
  }
  return brandKey.charAt(0).toUpperCase() + brandKey.slice(1)
}

export function isPromotionalEmail(email: EmailMessage): boolean {
  if (email.labelIds.includes('CATEGORY_PROMOTIONS')) return true
  const sender = normalizeSenderKey(email.fromEmail)
  if (PROMO_SENDER_PREFIX_REGEX.test(sender)) return true
  const text = `${email.subject} ${email.snippet}`
  return PROMO_TEXT_REGEX.test(text)
}

export function hasOutlierExceptionSignal(email: EmailMessage): boolean {
  const text = `${email.subject} ${email.snippet}`
  return OUTLIER_EXCEPTION_REGEX.test(text)
}

function emailHasRealAttachments(email: EmailMessage): boolean {
  return Boolean(email.hasAttachments || (email.attachments && email.attachments.length > 0))
}

export interface SmartIntentMatch {
  key: string
  label: string
}

/**
 * Classifies a single-message email into a high-confidence cross-vendor Smart Intent bucket.
 * Applies Outlier Shields automatically:
 * - Exception keywords (refund/warranty/overdue/dispute/fraud/etc.) are never swept in
 * - Existing user-labeled emails stay out of generic cross-vendor buckets
 * - Attachment-bearing emails are shielded from volatile Shipping/Promo/Social/Security buckets
 */
export function classifySmartIntent(email: EmailMessage): SmartIntentMatch | null {
  // Shield 1: Never pull already user-labeled emails into generic cross-vendor buckets
  if (extractUserLabelIds(email.labelIds).length > 0) return null

  // Shield 2: Never pull exception/dispute/warranty/overdue emails into cross-vendor buckets
  if (hasOutlierExceptionSignal(email)) return null

  const hasAttachments = emailHasRealAttachments(email)
  const sender = normalizeSenderKey(email.fromEmail)
  const brand = extractBrandKey(sender)
  const text = `${email.subject} ${email.snippet}`

  // 1. Security Codes & Login Alerts (shielded if attachments present)
  if (!hasAttachments && SECURITY_INTENT_REGEX.test(text)) {
    return { key: 'smart::security', label: 'Security Codes & Logins' }
  }

  // 2. Shipping & Delivery Updates (shielded if attachments present — e.g. warranty PDFs!)
  if (!hasAttachments && (SHIPPING_INTENT_REGEX.test(text) || sender.startsWith('ship-confirm@'))) {
    return { key: 'smart::shipping', label: 'Shipping & Delivery' }
  }

  // 3. Bills, Invoices & Monthly Statements (attachments expected here)
  if (BILLS_INTENT_REGEX.test(text)) {
    return { key: 'smart::bills', label: 'Bills & Statements' }
  }

  // 4. Order Confirmations & Receipts (attachments expected here)
  if (RECEIPT_INTENT_REGEX.test(text)) {
    return { key: 'smart::receipts', label: 'Order Receipts & Bookings' }
  }

  // 5. Social & Network Notifications (shielded if attachments present)
  if (
    !hasAttachments &&
    (email.labelIds.includes('CATEGORY_SOCIAL') || (brand !== null && SOCIAL_BRAND_KEYS.has(brand)))
  ) {
    return { key: 'smart::social', label: 'Social Notifications' }
  }

  // 6. Promotions & Newsletters (shielded if attachments present)
  if (!hasAttachments && isPromotionalEmail(email)) {
    return { key: 'smart::promos', label: 'Promotions & Newsletters' }
  }

  return null
}

export interface BuildStacksOptions {
  sortOrder: SortOrder
  /** Clustering granularity: 'strict' (default), 'sender' (exact From email), 'brand', or 'smart' */
  clusterMode?: ClusterMode
  /** Connected user's own email address (excluded when attributing multi-message threads in From mode) */
  accountEmail?: string
  /** Email IDs manually pulled out of a stack as outliers */
  standaloneIds?: Set<string>
  /** Sender email addresses explicitly expanded to group all emails from that sender */
  expandedSenders?: Set<string>
  /** Sender email addresses explicitly pulled out of cross-vendor Smart/Brand buckets */
  excludedSmartSenders?: Set<string>
  /** Stack IDs skipped in the current session (pushed to the end of the queue) */
  skippedStackIds?: Set<string>
}

interface InternalBucket {
  emails: EmailMessage[]
  groupKind: StackGroupKind
  groupBadgeLabel?: string
  isSenderExpanded: boolean
  isThread: boolean
}

/**
 * Groups inbox emails into actionable card stacks:
 * 1. Gmail conversation threads (shared threadId with 2+ inbox messages) are always
 *    kept together as a single Thread card so replies never split apart and always move together.
 * 2. Single-message emails are clustered according to clusterMode:
 *    - 'strict': Exact sender + normalized subject template (highest precision, fewest outliers)
 *    - 'brand': Root domain/brand rollup, splitting Promotions from Non-Promotions
 *    - 'smart': Cross-vendor Intent Buckets with Outlier Shields, falling back to Strict
 */
export function buildEmailStacks(emails: EmailMessage[], options: BuildStacksOptions): EmailStack[] {
  const {
    sortOrder,
    clusterMode = 'strict',
    accountEmail,
    standaloneIds = new Set(),
    expandedSenders = new Set(),
    excludedSmartSenders = new Set(),
    skippedStackIds = new Set()
  } = options

  const selfKey = accountEmail ? normalizeSenderKey(accountEmail) : null

  // Step 1: Partition all INBOX messages by Gmail threadId first so threaded replies stay unified,
  // and count overall inbox volume per normalized sender so multi-participant threads in From mode
  // attribute cleanly to the dominant external sender (never splitting across self-replies).
  const byThread = new Map<string, EmailMessage[]>()
  const senderTotals = new Map<string, number>()
  for (const email of emails) {
    if (!email.labelIds.includes('INBOX')) continue
    const tid = email.threadId || email.id
    const group = byThread.get(tid)
    if (group) {
      group.push(email)
    } else {
      byThread.set(tid, [email])
    }
    const sk = normalizeSenderKey(email.fromEmail)
    senderTotals.set(sk, (senderTotals.get(sk) || 0) + 1)
  }

  const buckets = new Map<string, InternalBucket>()

  const pushToBucket = (
    key: string,
    items: EmailMessage[],
    meta: Omit<InternalBucket, 'emails'>
  ) => {
    const existing = buckets.get(key)
    if (existing) {
      existing.emails.push(...items)
    } else {
      buckets.set(key, { emails: [...items], ...meta })
    }
  }

  for (const [threadId, threadEmails] of byThread.entries()) {
    if (threadEmails.length > 1) {
      const orderedThread = [...threadEmails].sort((a, b) => b.timestamp - a.timestamp)

      if (clusterMode === 'sender') {
        // Pick dominant external (non-self) sender in this thread so a self-reply never splits a contact's stack
        const externalMsgs = selfKey
          ? orderedThread.filter((m) => normalizeSenderKey(m.fromEmail) !== selfKey)
          : orderedThread
        const candidates = externalMsgs.length > 0 ? externalMsgs : orderedThread

        let chosenMsg = candidates[0]
        let bestCount = senderTotals.get(normalizeSenderKey(chosenMsg.fromEmail)) || 0
        for (const m of candidates) {
          const c = senderTotals.get(normalizeSenderKey(m.fromEmail)) || 0
          if (c > bestCount) {
            bestCount = c
            chosenMsg = m
          }
        }

        const primarySender = normalizeSenderKey(chosenMsg.fromEmail)
        pushToBucket(`from::${primarySender}`, threadEmails, {
          groupKind: 'sender',
          groupBadgeLabel: chosenMsg.fromName || primarySender,
          isSenderExpanded: false,
          isThread: false
        })
        continue
      }

      // Multi-message Gmail thread in Strict / Brand / Smart modes:
      // keep all messages unified; merge into expanded sender if user toggled "Group all from sender"
      const matchedExpandedSender = orderedThread
        .map((m) => normalizeSenderKey(m.fromEmail))
        .find((sk) => expandedSenders.has(sk))

      if (matchedExpandedSender) {
        const key = `sender::${matchedExpandedSender}`
        const existing = buckets.get(key)
        if (existing) {
          existing.emails.push(...threadEmails)
          existing.isThread = false
          existing.groupKind = 'sender'
        } else {
          buckets.set(key, {
            emails: [...threadEmails],
            groupKind: 'sender',
            isSenderExpanded: true,
            isThread: false
          })
        }
      } else {
        buckets.set(`thread::${threadId}`, {
          emails: [...threadEmails],
          groupKind: 'thread',
          isSenderExpanded: false,
          isThread: true
        })
      }
      continue
    }

    // Single-message thread
    const email = threadEmails[0]
    const isStandalone = email.isStandalone || standaloneIds.has(email.id)
    const senderKey = normalizeSenderKey(email.fromEmail)

    if (isStandalone) {
      pushToBucket(`standalone::${email.id}`, [email], {
        groupKind: 'single',
        isSenderExpanded: false,
        isThread: false
      })
      continue
    }

    if (clusterMode === 'sender') {
      pushToBucket(`from::${senderKey}`, [email], {
        groupKind: 'sender',
        groupBadgeLabel: email.fromName || senderKey,
        isSenderExpanded: false,
        isThread: false
      })
      continue
    }

    if (expandedSenders.has(senderKey)) {
      pushToBucket(`sender::${senderKey}`, [email], {
        groupKind: 'sender',
        isSenderExpanded: true,
        isThread: false
      })
      continue
    }

    const senderExcludedFromSmart = excludedSmartSenders.has(senderKey)

    if (clusterMode === 'smart' && !senderExcludedFromSmart) {
      const intent = classifySmartIntent(email)
      if (intent) {
        pushToBucket(intent.key, [email], {
          groupKind: 'smart',
          groupBadgeLabel: intent.label,
          isSenderExpanded: false,
          isThread: false
        })
        continue
      }
    }

    if (clusterMode === 'brand' && !senderExcludedFromSmart) {
      const brand = extractBrandKey(senderKey)
      if (brand) {
        const isPromo = isPromotionalEmail(email)
        const subBucket = isPromo ? 'promo' : 'updates'
        const brandLabel = formatBrandLabel(brand, email.fromName)
        pushToBucket(`brand::${brand}::${subBucket}`, [email], {
          groupKind: 'brand',
          groupBadgeLabel: isPromo ? `${brandLabel} · Promotions` : brandLabel,
          isSenderExpanded: false,
          isThread: false
        })
        continue
      }
    }

    // Default / Fallback: Strict mode (exact sender + normalized subject template)
    const strictKey = email.clusterKey || computeClusterKey(email)
    pushToBucket(strictKey, [email], {
      groupKind: 'strict',
      isSenderExpanded: false,
      isThread: false
    })
  }

  const stacks: EmailStack[] = []

  for (const [clusterKey, bucket] of buckets.entries()) {
    // Sort emails inside each stack newest-first so top card is most recent
    const sortedEmails = [...bucket.emails].sort((a, b) => b.timestamp - a.timestamp)
    const newest = sortedEmails[0]
    const oldest = sortedEmails[sortedEmails.length - 1]

    // In From mode, ensure the cover card (index 0) is the newest email actually FROM
    // the bucket's primary sender — never a reply from another thread participant.
    let coverEmail = newest
    if (clusterKey.startsWith('from::')) {
      const targetSender = clusterKey.slice('from::'.length)
      const primaryIdx = sortedEmails.findIndex(
        (m) => normalizeSenderKey(m.fromEmail) === targetSender
      )
      if (primaryIdx > 0) {
        const [primaryMsg] = sortedEmails.splice(primaryIdx, 1)
        sortedEmails.unshift(primaryMsg)
        coverEmail = primaryMsg
      } else if (primaryIdx === 0) {
        coverEmail = sortedEmails[0]
      }
    }

    const labelSet = new Set<string>()
    const participantSet = new Set<string>()
    const senderMap = new Map<string, StackSenderSummary>()

    for (const msg of sortedEmails) {
      if (msg.fromName || msg.fromEmail) {
        participantSet.add(msg.fromName || msg.fromEmail)
      }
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
    const effectiveGroupKind: StackGroupKind =
      sortedEmails.length === 1 && !bucket.isThread ? 'single' : bucket.groupKind

    stacks.push({
      id: clusterKey,
      clusterKey,
      groupKind: effectiveGroupKind,
      groupBadgeLabel: sortedEmails.length > 1 ? bucket.groupBadgeLabel : undefined,
      senderBreakdown: senderBreakdown.length > 1 ? senderBreakdown : undefined,
      isThread: bucket.isThread,
      participants: bucket.isThread ? Array.from(participantSet) : undefined,
      isSenderExpanded: bucket.isSenderExpanded,
      fromName: coverEmail.fromName || coverEmail.fromEmail,
      fromEmail: coverEmail.fromEmail,
      displaySubject: coverEmail.subject,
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
