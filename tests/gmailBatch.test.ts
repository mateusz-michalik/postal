import { describe, expect, it } from 'vitest'
import {
  extractInboxHistoryDelta,
  parseGmailBatchResponse
} from '../src/main/gmail/client'

describe('parseGmailBatchResponse', () => {
  it('parses multipart/mixed Gmail batch responses including response-item Content-IDs and 429s', () => {
    const contentType = 'multipart/mixed; boundary=batch_abc123'
    const rawBody = [
      '--batch_abc123',
      'Content-Type: application/http',
      'Content-ID: <response-item_0>',
      '',
      'HTTP/1.1 200 OK',
      'Content-Type: application/json; charset=UTF-8',
      '',
      JSON.stringify({ id: 'm1', threadId: 't1', snippet: 'Hello world' }),
      '--batch_abc123',
      'Content-Type: application/http',
      'Content-ID: <response-item_1>',
      '',
      'HTTP/1.1 429 Too Many Requests',
      'Content-Type: application/json; charset=UTF-8',
      '',
      JSON.stringify({ error: { code: 429, message: 'Rate Limit Exceeded' } }),
      '--batch_abc123--'
    ].join('\r\n')

    const parsed = parseGmailBatchResponse(contentType, rawBody)
    expect(parsed.length).toBe(2)

    expect(parsed[0].contentId).toBe('response-item_0')
    expect(parsed[0].status).toBe(200)
    expect((parsed[0].json as { id: string }).id).toBe('m1')

    expect(parsed[1].contentId).toBe('response-item_1')
    expect(parsed[1].status).toBe(429)
  })
})

describe('extractInboxHistoryDelta', () => {
  it('computes net INBOX additions and removals chronologically', () => {
    const delta = extractInboxHistoryDelta([
      // New email arrives in INBOX
      {
        messagesAdded: [
          { message: { id: 'msg_new_1', labelIds: ['INBOX', 'UNREAD'] } },
          // Sent email without INBOX should be ignored
          { message: { id: 'msg_sent', labelIds: ['SENT'] } }
        ]
      },
      // Another email arrives then gets archived/deleted while travelling
      {
        messagesAdded: [{ message: { id: 'msg_ephemeral', labelIds: ['INBOX'] } }]
      },
      {
        labelsRemoved: [{ message: { id: 'msg_ephemeral' }, labelIds: ['INBOX'] }]
      },
      // Existing cached email deleted on phone
      {
        messagesDeleted: [{ message: { id: 'msg_deleted_phone' } }]
      },
      // Email moved back into INBOX
      {
        labelsAdded: [{ message: { id: 'msg_restored' }, labelIds: ['INBOX'] }]
      }
    ])

    expect(delta.addedIds.sort()).toEqual(['msg_new_1', 'msg_restored'])
    expect(delta.removedIds.sort()).toEqual(['msg_deleted_phone', 'msg_ephemeral'])
  })
})
