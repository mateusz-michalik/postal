import { describe, expect, it } from 'vitest'
import {
  buildEmailStacks,
  countEmailsFromSender,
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
})
