import { describe, expect, it } from 'vitest'
import { MAX_UNDO, parseUndoStack, trimUndoForPersistence } from '../src/main/undoPersistence'
import type { UndoEntry } from '@shared/types'

const good: UndoEntry = {
  id: 'u1',
  createdAt: 1,
  action: 'trash',
  emailIds: ['abc', 'def'],
  previousLabels: { abc: ['INBOX'], def: ['INBOX', 'UNREAD'] },
  summary: 'Moved 2 emails to Trash'
}

describe('parseUndoStack', () => {
  it('round-trips valid entries', () => {
    expect(parseUndoStack(JSON.stringify([good]))).toEqual([good])
  })

  it('tolerates missing or corrupt data', () => {
    expect(parseUndoStack(null)).toEqual([])
    expect(parseUndoStack('not json')).toEqual([])
    expect(parseUndoStack('{"a":1}')).toEqual([])
  })

  it('drops malformed entries and caps the length', () => {
    const bad = [
      { ...good, action: 'delete_forever' },
      { ...good, emailIds: 'abc' },
      { ...good, previousLabels: null },
      { ...good, previousLabels: { abc: 'INBOX' } },
      null,
      7
    ]
    expect(parseUndoStack(JSON.stringify([...bad, good]))).toEqual([good])
    const many = Array.from({ length: MAX_UNDO + 10 }, (_, i) => ({ ...good, id: `u${i}` }))
    expect(parseUndoStack(JSON.stringify(many))).toHaveLength(MAX_UNDO)
  })
})

describe('trimUndoForPersistence', () => {
  it('keeps the newest entries within the persisted id budget', () => {
    const entry = (id: string, n: number) => ({ ...good, id, emailIds: Array.from({ length: n }, (_, i) => `${id}-${i}`) })
    const stack = [entry('newest', 40_000), entry('mid', 50_000), entry('old', 20_000)]
    expect(trimUndoForPersistence(stack).map((e) => e.id)).toEqual(['newest', 'mid'])
    expect(trimUndoForPersistence(stack, 10).map((e) => e.id)).toEqual([])
    expect(trimUndoForPersistence([good])).toEqual([good])
  })
})
