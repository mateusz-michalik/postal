import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  GmailClient,
  extractInboxHistoryDelta,
  parseGmailBatchResponse
} from '../src/main/gmail/client'
import { type GmailAuthManager, isAuthExpiredError } from '../src/main/gmail/auth'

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

describe('GmailClient 404 resilience', () => {
  const fakeAuth = {
    getValidAccessToken: async () => 'test-token'
  } as unknown as GmailAuthManager

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('falls back to per-message modify on batchModify 404 and skips stale IDs', async () => {
    const modifiedIds: string[] = []
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input)
      if (url.endsWith('/messages/batchModify')) {
        return new Response(
          JSON.stringify({ error: { code: 404, message: 'Requested entity was not found.' } }),
          { status: 404 }
        )
      }
      if (url.endsWith('/messages/stale_id/modify')) {
        return new Response(
          JSON.stringify({ error: { code: 404, message: 'Requested entity was not found.' } }),
          { status: 404 }
        )
      }
      const match = url.match(/\/messages\/([^/]+)\/modify$/)
      if (match) {
        modifiedIds.push(match[1])
        return new Response(JSON.stringify({ id: match[1] }), { status: 200 })
      }
      throw new Error(`Unexpected URL: ${url}`)
    })

    const client = new GmailClient(fakeAuth)
    await client.batchModify(['valid_1', 'stale_id', 'valid_2'], ['Label_1'], ['INBOX'])

    expect(modifiedIds.sort()).toEqual(['valid_1', 'valid_2'])
  })

  it('silently skips a single stale 404 message ID in batchModify', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({ error: { code: 404, message: 'Requested entity was not found.' } }),
        { status: 404 }
      )
    )

    const client = new GmailClient(fakeAuth)
    await expect(client.batchModify(['stale_only'], ['Label_1'], ['INBOX'])).resolves.toBeUndefined()
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('skips 404 IDs in trashMessages while still trashing valid IDs', async () => {
    const trashed: string[] = []
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input)
      if (url.endsWith('/messages/gone_1/trash')) {
        return new Response(
          JSON.stringify({ error: { code: 404, message: 'Requested entity was not found.' } }),
          { status: 404 }
        )
      }
      const match = url.match(/\/messages\/([^/]+)\/trash$/)
      if (match) {
        trashed.push(match[1])
        return new Response(JSON.stringify({ id: match[1] }), { status: 200 })
      }
      throw new Error(`Unexpected URL: ${url}`)
    })

    const client = new GmailClient(fakeAuth)
    await client.trashMessages(['gone_1', 'keep_trash_1'])
    expect(trashed).toEqual(['keep_trash_1'])
  })

  it('rethrows non-404 errors in batchModify so failures are not swallowed', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ error: { code: 403, message: 'Forbidden' } }), {
        status: 403
      })
    )

    const client = new GmailClient(fakeAuth)
    await expect(client.batchModify(['m1', 'm2'], ['Label_1'], ['INBOX'])).rejects.toThrow(
      /Gmail API 403/
    )
  })

  it('automatically forces a token refresh and retries once on HTTP 401', async () => {
    const getValidAccessToken = vi
      .fn<(force?: boolean) => Promise<string>>()
      .mockResolvedValueOnce('stale-token')
      .mockResolvedValueOnce('fresh-token')
      .mockResolvedValueOnce('fresh-token')

    const authStub = { getValidAccessToken } as unknown as GmailAuthManager
    let callCount = 0
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => {
      callCount++
      if (callCount === 1) {
        return new Response(JSON.stringify({ error: { code: 401, message: 'Unauthorized' } }), {
          status: 401
        })
      }
      return new Response(JSON.stringify({ labels: [] }), { status: 200 })
    })

    const client = new GmailClient(authStub)
    const labels = await client.listLabels()
    expect(labels).toEqual([])
    expect(getValidAccessToken).toHaveBeenCalledWith(true)
    expect(callCount).toBe(2)
  })
})

describe('isAuthExpiredError', () => {
  it('detects Google invalid_grant and 401 auth errors without false positives', () => {
    expect(
      isAuthExpiredError(
        new Error(
          'Failed to refresh Gmail token (400): { "error": "invalid_grant", "error_description": "Token has been expired or revoked." }'
        )
      )
    ).toBe(true)
    expect(isAuthExpiredError(new Error('Gmail API 401: Invalid Credentials'))).toBe(true)
    expect(isAuthExpiredError(new Error('Gmail API 404: Requested entity was not found.'))).toBe(
      false
    )
    expect(isAuthExpiredError(new Error('Gmail API 429: Rate Limit Exceeded'))).toBe(false)
  })
})
