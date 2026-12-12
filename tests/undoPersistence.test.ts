import { describe, expect, it } from 'vitest'
import { MAX_UNDO, parseUndoStack } from '../src/main/undoPersistence'

const good = {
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
