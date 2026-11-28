import fs from 'fs'
import os from 'os'
import path from 'path'
import { afterEach, describe, expect, it } from 'vitest'
import { createDemoEmails, createDemoFolders } from '@shared/demoData'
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
})
