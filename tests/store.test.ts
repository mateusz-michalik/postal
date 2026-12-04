import fs from 'fs'
import os from 'os'
import path from 'path'
import { afterEach, describe, expect, it } from 'vitest'
import { createDemoEmails, createDemoFolders } from '@shared/demoData'
import { extractAttachments } from '../src/main/gmail/client'
import { LocalStore } from '../src/main/store'

const tmpDirs: string[] = []

afterEach(() => {
  while (tmpDirs.length > 0) {
    const dir = tmpDirs.pop()!
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

describe('LocalStore (SQLite)', () => {
  it('persists emails, labels, KV, and mutation queue across restarts', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'postal-store-'))
    tmpDirs.push(dir)

    const store1 = new LocalStore(dir)
    await store1.init()

    const demoEmails = createDemoEmails().slice(0, 10)
    const { railFolders } = createDemoFolders()

    store1.upsertEmails(demoEmails)
    store1.upsertLabels(railFolders)
    store1.setKv('test_key', 'hello_postal')

    const mutId = store1.enqueueMutation({
      action: 'move',
      emailIds: [demoEmails[0].id],
      addLabelIds: ['lbl_shopping'],
      removeLabelIds: ['INBOX']
    })
    expect(mutId).toBeGreaterThan(0)
    expect(store1.countPendingMutations()).toBe(1)

    // Simulate removing INBOX on email[0]
    store1.updateEmailLabels(demoEmails[0].id, ['lbl_shopping'])
    store1.flushSync()
    store1.close()

    // Reopen fresh from disk
    const store2 = new LocalStore(dir)
    await store2.init()

    expect(store2.getKv('test_key')).toBe('hello_postal')
    expect(store2.getAllInboxEmails().length).toBe(9)
    expect(store2.getLabels().length).toBe(railFolders.length)

    const pending = store2.getPendingMutations()
    expect(pending.length).toBe(1)
    expect(pending[0].emailIds).toEqual([demoEmails[0].id])

    store2.completeMutation(pending[0].id)
    expect(store2.countPendingMutations()).toBe(0)
    store2.close()
  })

  it('persists attachment metadata and extracts nested Gmail MIME attachments', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'postal-att-'))
    tmpDirs.push(dir)

    const extracted = extractAttachments({
      mimeType: 'multipart/mixed',
      parts: [
        { mimeType: 'text/plain', filename: '', body: { size: 120 } },
        {
          mimeType: 'multipart/related',
          parts: [
            { mimeType: 'application/pdf', filename: 'Invoice_2026.pdf', body: { size: 245_000 } },
            { mimeType: 'image/jpeg', filename: 'receipt.jpg', body: { size: 1_520_000 } }
          ]
        }
      ]
    })

    expect(extracted).toEqual([
      { filename: 'Invoice_2026.pdf', mimeType: 'application/pdf', sizeBytes: 245_000 },
      { filename: 'receipt.jpg', mimeType: 'image/jpeg', sizeBytes: 1_520_000 }
    ])

    const store = new LocalStore(dir)
    await store.init()

    const demoEmail = createDemoEmails().find((e) => e.subject.includes('Sony WH-1000XM5'))!
    store.upsertEmails([demoEmail])
    store.flushSync()
    store.close()

    const reopened = new LocalStore(dir)
    await reopened.init()
    const reloaded = reopened.getEmailsByIds([demoEmail.id])[0]
    expect(reloaded.hasAttachments).toBe(true)
    expect(reloaded.attachments?.length).toBe(2)
    expect(reloaded.attachments?.[0].filename).toBe('Sony_WH1000XM5_TaxInvoice.pdf')
    expect(reloaded.attachments?.[1].sizeBytes).toBe(1_482_100)
    reopened.close()
  })
})
