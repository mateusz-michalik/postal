import { describe, expect, it } from 'vitest'
import { createDemoEmails } from '@shared/demoData'
import {
  buildCustomFilterStack,
  countActiveFilterRules,
  DEFAULT_EMAIL_FILTER,
  filterInboxEmails,
  UNLABELLED_FILTER_ID
} from '@shared/filtering'

describe('visual email filter & custom stack builder', () => {
  it('supports comma-OR and space-AND keywords plus negative exclude words', () => {
    const emails = createDemoEmails()

    // Match Amazon OR eBay order emails, EXCLUDING warranty & prime promos
    const matched = filterInboxEmails(emails, {
      ...DEFAULT_EMAIL_FILTER,
      query: 'amazon order, ebay order',
      excludeQuery: 'warranty, prime'
    })

    // 27 non-warranty Amazon shipping + 5 eBay = 32 (4 Prime promos + 1 Sony warranty excluded)
    expect(matched.length).toBe(32)
    expect(matched.some((e) => e.subject.includes('Sony WH-1000XM5'))).toBe(false)
  })

  it('supports From include and negative exclude filters', () => {
    const emails = createDemoEmails()

    const onlyAmazon = filterInboxEmails(emails, {
      ...DEFAULT_EMAIL_FILTER,
      fromQuery: 'amazon.com.au',
      fromMode: 'include'
    })
    expect(onlyAmazon.length).toBe(32) // 28 shipping + 4 promos

    const withoutAmazon = filterInboxEmails(emails, {
      ...DEFAULT_EMAIL_FILTER,
      fromQuery: 'amazon.com.au',
      fromMode: 'exclude'
    })
    expect(withoutAmazon.length).toBe(emails.length - 32)
  })

  it('supports Has label, Without label, and Unlabelled-only filters', () => {
    const emails = createDemoEmails()

    const kidsOnly = filterInboxEmails(emails, {
      ...DEFAULT_EMAIL_FILTER,
      labelId: 'lbl_kids',
      labelMode: 'include'
    })
    expect(kidsOnly.length).toBeGreaterThan(0)
    expect(kidsOnly.every((e) => e.labelIds.includes('lbl_kids'))).toBe(true)

    const withoutKids = filterInboxEmails(emails, {
      ...DEFAULT_EMAIL_FILTER,
      labelId: 'lbl_kids',
      labelMode: 'exclude'
    })
    expect(withoutKids.length).toBe(emails.length - kidsOnly.length)

    const unlabelled = filterInboxEmails(emails, {
      ...DEFAULT_EMAIL_FILTER,
      labelId: UNLABELLED_FILTER_ID,
      labelMode: 'include'
    })
    expect(unlabelled.every((e) => !e.labelIds.includes('lbl_kids') && !e.labelIds.includes('lbl_tax'))).toBe(true)
  })

  it('supports attachments (with / without), unread-only, and age presets', () => {
    const emails = createDemoEmails()

    const withFiles = filterInboxEmails(emails, {
      ...DEFAULT_EMAIL_FILTER,
      attachments: 'with'
    })
    expect(withFiles.length).toBeGreaterThan(0)
    expect(withFiles.every((e) => e.hasAttachments)).toBe(true)

    const noFiles = filterInboxEmails(emails, {
      ...DEFAULT_EMAIL_FILTER,
      attachments: 'without'
    })
    expect(noFiles.length).toBe(emails.length - withFiles.length)

    const unread = filterInboxEmails(emails, {
      ...DEFAULT_EMAIL_FILTER,
      unreadOnly: true
    })
    expect(unread.length).toBeGreaterThan(0)
    expect(unread.every((e) => e.isUnread)).toBe(true)

    const olderThan1y = filterInboxEmails(emails, {
      ...DEFAULT_EMAIL_FILTER,
      age: 'older_1y'
    })
    expect(olderThan1y.length).toBeGreaterThan(0)
    expect(countActiveFilterRules({ ...DEFAULT_EMAIL_FILTER, query: 'uber', attachments: 'without' })).toBe(2)
  })

  it('builds a single Custom Filter stack and supports pulling out individual emails or whole senders', () => {
    const emails = createDemoEmails()
    const matched = filterInboxEmails(emails, {
      ...DEFAULT_EMAIL_FILTER,
      query: 'on the way'
    })

    const stacks = buildCustomFilterStack(matched)
    expect(stacks.length).toBe(1)
    expect(stacks[0].groupKind).toBe('custom')
    expect(stacks[0].emails.length).toBe(33) // 28 Amazon + 5 eBay
    expect(stacks[0].senderBreakdown?.length).toBe(2)

    // Pull out the 1 Sony warranty email AND all 5 eBay emails
    const sony = matched.find((e) => e.subject.includes('Sony WH-1000XM5'))!
    const trimmed = buildCustomFilterStack(matched, {
      standaloneIds: new Set([sony.id]),
      excludedSenders: new Set(['ebay@reply1.ebay.com.au'])
    })

    expect(trimmed.length).toBe(1)
    expect(trimmed[0].emails.length).toBe(27)
    expect(trimmed[0].emails.some((e) => e.id === sony.id)).toBe(false)
    expect(trimmed[0].emails.some((e) => e.fromEmail === 'ebay@reply1.ebay.com.au')).toBe(false)
  })
})
