import { describe, expect, it } from 'vitest'
import {
  buildEmailStacks,
  countEmailsFromSender,
  extractBrandKey,
  normalizeSubjectTemplate
} from '@shared/clustering'
import { createDemoEmails } from '@shared/demoData'

describe('normalizeSubjectTemplate', () => {
  it('clusters Amazon shipping emails with different item names into one template', () => {
    const a = normalizeSubjectTemplate('Your Amazon.com.au order of "USB-C 100W GaN Fast Charger" is on the way')
    const b = normalizeSubjectTemplate('Your Amazon.com.au order of "OXO Good Grips Salad Spinner" is on the way')
    expect(a).toBe(b)
  })

  it('clusters utility bills with different amounts and due dates', () => {
    const a = normalizeSubjectTemplate('Your electricity bill is ready - $214.45 due on 14/10/2026')
    const b = normalizeSubjectTemplate('Your electricity bill is ready - $189.10 due on 11/09/2026')
    expect(a).toBe(b)
  })

  it('clusters Uber receipts with different trip destinations and fares', () => {
    const a = normalizeSubjectTemplate('Your receipt from Uber - Trip to Melbourne Airport T2 ($54.80)')
    const b = normalizeSubjectTemplate('Your receipt from Uber - Trip to Fitzroy North ($19.20)')
    expect(a).toBe(b)
  })

  it('strips Re: and Fwd: prefixes consistently', () => {
    expect(normalizeSubjectTemplate('Re: Fwd: Camping trip packing list')).toBe(
      normalizeSubjectTemplate('Camping trip packing list')
    )
  })
})

describe('buildEmailStacks', () => {
  it('groups demo emails into large actionable stacks sorted largest-first', () => {
    const emails = createDemoEmails()
    const stacks = buildEmailStacks(emails, { sortOrder: 'largest' })

    // Amazon stack should be the largest (27 regular + 1 warranty outlier = 28)
    expect(stacks[0].fromEmail).toBe('ship-confirm@amazon.com.au')
    expect(stacks[0].emails.length).toBe(28)

    // Total emails across all stacks equals total inbox emails
    const totalStacked = stacks.reduce((acc, s) => acc + s.emails.length, 0)
    expect(totalStacked).toBe(emails.length)
  })

  it('ejects an outlier into a standalone single-email stack without breaking the rest', () => {
    const emails = createDemoEmails()
    const amazonWarranty = emails.find((e) => e.subject.includes('Sony WH-1000XM5'))
    expect(amazonWarranty).toBeDefined()

    const stacks = buildEmailStacks(emails, {
      sortOrder: 'largest',
      standaloneIds: new Set([amazonWarranty!.id])
    })

    const amazonStack = stacks.find((s) => s.fromEmail === 'ship-confirm@amazon.com.au')
    expect(amazonStack?.emails.length).toBe(27)

    const standaloneStack = stacks.find((s) => s.id === `standalone::${amazonWarranty!.id}`)
    expect(standaloneStack?.emails.length).toBe(1)
    expect(standaloneStack?.emails[0].id).toBe(amazonWarranty!.id)
  })

  it('combines all emails from one sender when expandedSenders includes that sender', () => {
    const emails = createDemoEmails()
    const promoSender = 'deals@megadeals.example.com'

    expect(countEmailsFromSender(emails, promoSender)).toBe(10)

    const defaultStacks = buildEmailStacks(emails, { sortOrder: 'largest' })
    const defaultPromoStacks = defaultStacks.filter((s) => s.fromEmail === promoSender)
    expect(defaultPromoStacks.length).toBe(10)

    const expandedStacks = buildEmailStacks(emails, {
      sortOrder: 'largest',
      expandedSenders: new Set([promoSender])
    })
    const expandedPromoStacks = expandedStacks.filter((s) => s.fromEmail === promoSender)
    expect(expandedPromoStacks.length).toBe(1)
    expect(expandedPromoStacks[0].emails.length).toBe(10)
    expect(expandedPromoStacks[0].isSenderExpanded).toBe(true)
  })

  it('pushes skipped stacks to the end of the queue', () => {
    const emails = createDemoEmails()
    const initial = buildEmailStacks(emails, { sortOrder: 'largest' })
    const firstId = initial[0].id

    const afterSkip = buildEmailStacks(emails, {
      sortOrder: 'largest',
      skippedStackIds: new Set([firstId])
    })

    expect(afterSkip[0].id).not.toBe(firstId)
    expect(afterSkip[afterSkip.length - 1].id).toBe(firstId)
  })

  it('keeps all replies of a multi-participant Gmail thread unified in a single thread card', () => {
    const emails = createDemoEmails()
    const stacks = buildEmailStacks(emails, { sortOrder: 'largest' })

    const campingStacks = stacks.filter((s) =>
      s.emails.some((e) => e.threadId === 'thread_demo_camping')
    )
    expect(campingStacks.length).toBe(1)

    const threadCard = campingStacks[0]
    expect(threadCard.isThread).toBe(true)
    expect(threadCard.emails.length).toBe(3)
    expect(threadCard.participants).toContain('Alex Rivera')
    expect(threadCard.participants).toContain('Samira Chen')
    // Top message is newest reply
    expect(threadCard.emails[0].snippet).toContain('2-burner stove')
  })

  it('extracts root brand keys across subdomains/country TLDs while ignoring personal webmail', () => {
    expect(extractBrandKey('ship-confirm@amazon.com.au')).toBe('amazon')
    expect(extractBrandKey('deals@amazon.com')).toBe('amazon')
    expect(extractBrandKey('ebay@reply1.ebay.com.au')).toBe('ebay')
    expect(extractBrandKey('noreply@notifications.auspost.com.au')).toBe('auspost')
    expect(extractBrandKey('alex.rivera@gmail.com')).toBeNull()
    expect(extractBrandKey('friend@outlook.com')).toBeNull()
  })

  it('in Brand mode, rolls up vendor aliases while separating Promotions from Updates', () => {
    const emails = createDemoEmails()
    const stacks = buildEmailStacks(emails, { sortOrder: 'largest', clusterMode: 'brand' })

    const amazonUpdates = stacks.find((s) => s.id === 'brand::amazon::updates')
    const amazonPromos = stacks.find((s) => s.id === 'brand::amazon::promo')

    expect(amazonUpdates?.emails.length).toBe(28)
    expect(amazonPromos?.emails.length).toBe(4)
    expect(amazonPromos?.groupBadgeLabel).toContain('Promotions')
  })

  it('in Smart mode, clusters cross-vendor shipping & security codes while Outlier Shields protect warranty/attachments & threads', () => {
    const emails = createDemoEmails()
    const stacks = buildEmailStacks(emails, { sortOrder: 'largest', clusterMode: 'smart' })

    // Amazon (27) + eBay (5) + AusPost (4) = 36 shipping emails in ONE stack
    const shipping = stacks.find((s) => s.id === 'smart::shipping')
    expect(shipping).toBeDefined()
    expect(shipping?.groupKind).toBe('smart')
    expect(shipping?.groupBadgeLabel).toBe('Shipping & Delivery')
    expect(shipping?.emails.length).toBe(36)
    expect(shipping?.senderBreakdown?.length).toBe(3)

    // Outlier Shield: Sony WH-1000XM5 warranty email (has attachments + "warranty") MUST NOT be swept into Smart shipping!
    expect(shipping?.emails.some((e) => e.subject.includes('Sony WH-1000XM5'))).toBe(false)

    // Cross-vendor Security Codes & Logins (Google, GitHub, CommBank, Dropbox, Slack = 5)
    const security = stacks.find((s) => s.id === 'smart::security')
    expect(security?.emails.length).toBe(5)
    expect(security?.senderBreakdown?.length).toBe(5)

    // Multi-message threads stay unified and are never swept into Smart buckets
    const camping = stacks.find((s) => s.id === 'thread::thread_demo_camping')
    expect(camping?.isThread).toBe(true)
    expect(camping?.emails.length).toBe(3)

    // Per-sender pull-out removes eBay from Shipping & Delivery into its own stack
    const afterPullOut = buildEmailStacks(emails, {
      sortOrder: 'largest',
      clusterMode: 'smart',
      excludedSmartSenders: new Set(['ebay@reply1.ebay.com.au'])
    })
    const shippingAfter = afterPullOut.find((s) => s.id === 'smart::shipping')
    expect(shippingAfter?.emails.length).toBe(31)
    expect(shippingAfter?.senderBreakdown?.length).toBe(2)

    const ebayOwnStack = afterPullOut.find((s) => s.fromEmail === 'ebay@reply1.ebay.com.au')
    expect(ebayOwnStack?.emails.length).toBe(5)
  })

  it('merges multi-participant threads into the expanded sender stack when "Group all from sender" is toggled', () => {
    const emails = createDemoEmails()
    // Add another separate email from Alex Rivera (who is also in the 3-message multi-participant camping thread)
    emails.push({
      id: 'demo_alex_extra',
      threadId: 'thread_alex_extra',
      fromName: 'Alex Rivera',
      fromEmail: 'alex.rivera@gmail.com',
      subject: 'Coffee catchup next Friday?',
      snippet: 'Free for a quick flat white near Fitzroy?',
      dateIso: new Date().toISOString(),
      timestamp: Date.now() - 86_400_000,
      labelIds: ['INBOX'],
      isUnread: true,
      hasAttachments: false
    })

    const stacks = buildEmailStacks(emails, {
      sortOrder: 'oldest',
      expandedSenders: new Set(['alex.rivera@gmail.com'])
    })

    const alexExpanded = stacks.find((s) => s.id === 'sender::alex.rivera@gmail.com')
    expect(alexExpanded).toBeDefined()
    expect(alexExpanded?.isSenderExpanded).toBe(true)
    // Should include all 3 messages of the multi-participant camping thread + the extra standalone email = 4
    expect(alexExpanded?.emails.length).toBe(4)

    // The camping thread should NOT remain orphaned as a separate thread stack
    expect(stacks.find((s) => s.id === 'thread::thread_demo_camping')).toBeUndefined()
  })

  it('in From (sender) mode, groups all emails from the exact same email address regardless of subject', () => {
    const emails = createDemoEmails()
    const stacks = buildEmailStacks(emails, { sortOrder: 'largest', clusterMode: 'sender' })

    // All 10 MegaDeals promos with completely different subjects collapse into ONE stack
    const megaDeals = stacks.find((s) => s.id === 'from::deals@megadeals.example.com')
    expect(megaDeals).toBeDefined()
    expect(megaDeals?.groupKind).toBe('sender')
    expect(megaDeals?.emails.length).toBe(10)

    // Amazon shipping (ship-confirm@amazon.com.au) and Amazon promos (deals@amazon.com.au)
    // remain distinct because they have different exact From addresses
    const amazonShip = stacks.find((s) => s.id === 'from::ship-confirm@amazon.com.au')
    const amazonDeals = stacks.find((s) => s.id === 'from::deals@amazon.com.au')
    expect(amazonShip?.emails.length).toBe(28)
    expect(amazonDeals?.emails.length).toBe(4)
  })

  it('in From mode, unifies quirky From formats, self-replied threads, and previously expanded senders into one stack', () => {
    const now = Date.now()
    const emails = [
      {
        id: 'p1',
        threadId: 't_p1',
        fromName: 'Paul',
        fromEmail: 'paul@traffic.com',
        subject: 'Brief 1',
        snippet: 'Hey',
        dateIso: new Date(now - 5000).toISOString(),
        timestamp: now - 5000,
        labelIds: ['INBOX'],
        isUnread: false,
        hasAttachments: false
      },
      {
        id: 'p2',
        threadId: 't_p2',
        fromName: 'Paul Smith',
        fromEmail: 'Paul@Traffic.com (Paul Smith)',
        subject: 'Brief 2',
        snippet: 'Old client format',
        dateIso: new Date(now - 4000).toISOString(),
        timestamp: now - 4000,
        labelIds: ['INBOX'],
        isUnread: false,
        hasAttachments: false
      },
      // Thread started by Paul where YOU sent the latest reply
      {
        id: 'p3',
        threadId: 't_p3',
        fromName: 'Paul',
        fromEmail: 'paul@traffic.com',
        subject: 'Invoice question',
        snippet: 'Can you resend?',
        dateIso: new Date(now - 3000).toISOString(),
        timestamp: now - 3000,
        labelIds: ['INBOX'],
        isUnread: false,
        hasAttachments: false
      },
      {
        id: 'p4',
        threadId: 't_p3',
        fromName: 'Me',
        fromEmail: 'me@gmail.com',
        subject: 'Re: Invoice question',
        snippet: 'Sent!',
        dateIso: new Date(now - 1000).toISOString(),
        timestamp: now - 1000,
        labelIds: ['INBOX'],
        isUnread: false,
        hasAttachments: false
      }
    ]

    const stacks = buildEmailStacks(emails, {
      sortOrder: 'largest',
      clusterMode: 'sender',
      accountEmail: 'me@gmail.com',
      expandedSenders: new Set(['paul@traffic.com'])
    })

    expect(stacks.length).toBe(1)
    expect(stacks[0].id).toBe('from::paul@traffic.com')
    expect(stacks[0].emails.length).toBe(4)
    expect(stacks[0].fromEmail.toLowerCase()).toContain('paul@traffic.com')
    expect(stacks[0].emails[0].fromEmail.toLowerCase()).toContain('paul@traffic.com')
  })
})
