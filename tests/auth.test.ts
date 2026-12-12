import { beforeEach, describe, expect, it, vi } from 'vitest'

// Fake OS secure storage: "encrypts" by reversing + tagging, so ciphertext != plaintext.
const secure = { available: true, reEncrypt: false }
vi.mock('electron', () => ({
  shell: { openExternal: vi.fn() },
  safeStorage: {
    isAsyncEncryptionAvailable: vi.fn(async () => secure.available),
    encryptStringAsync: vi.fn(async (s: string) => Buffer.from('X' + [...s].reverse().join(''))),
    decryptStringAsync: vi.fn(async (b: Buffer) => {
      const s = b.toString()
      if (!s.startsWith('X')) throw new Error('bad ciphertext')
      return { result: [...s.slice(1)].reverse().join(''), shouldReEncrypt: secure.reEncrypt }
    })
  }
}))

import {
  GMAIL_MODIFY_SCOPE,
  GmailAuthManager,
  hasGmailPermission,
  isMissingScopeError,
  SecureStorageUnavailableError
} from '../src/main/gmail/auth'
import type { LocalStore } from '../src/main/store'

function makeStore(initial: Record<string, string> = {}) {
  const kv = new Map(Object.entries(initial))
  const store = {
    getKv: (k: string) => kv.get(k) ?? null,
    setKv: (k: string, v: string) => void kv.set(k, v),
    deleteKv: (k: string) => void kv.delete(k),
    flushSync: () => {}
  }
  return { kv, store: store as unknown as LocalStore }
}

const CONFIG = { clientId: 'id.apps.googleusercontent.com', clientSecret: 's3cret' }

describe('GmailAuthManager credential storage', () => {
  beforeEach(() => {
    secure.available = true
    secure.reEncrypt = false
  })

  it('stores the OAuth config encrypted and reloads it', async () => {
    const { kv, store } = makeStore()
    const a = new GmailAuthManager(store)
    await a.load()
    await a.saveOAuthConfig({ clientId: ` ${CONFIG.clientId} `, clientSecret: CONFIG.clientSecret })

    const raw = kv.get('gmail_oauth_config_enc')!
    expect(raw.startsWith('enc:')).toBe(true)
    expect(raw).not.toContain('s3cret')

    const b = new GmailAuthManager(store)
    await b.load()
    expect(b.getOAuthConfig()).toEqual(CONFIG)
  })

  it('fails closed when secure storage is unavailable', async () => {
    secure.available = false
    const { kv, store } = makeStore()
    const a = new GmailAuthManager(store)
    await a.load()
    await expect(a.saveOAuthConfig(CONFIG)).rejects.toBeInstanceOf(SecureStorageUnavailableError)
    expect(kv.has('gmail_oauth_config_enc')).toBe(false)
    expect(a.getOAuthConfig()).toBeNull()
  })

  it('purges legacy plaintext and unprefixed credentials instead of trusting them', async () => {
    const tokens = JSON.stringify({ accessToken: 'a', refreshToken: 'r', expiresAt: 0 })
    const { kv, store } = makeStore({
      gmail_oauth_config_enc: 'plain:' + JSON.stringify(CONFIG),
      gmail_tokens_enc: tokens
    })
    const a = new GmailAuthManager(store)
    await a.load()
    expect(a.getOAuthConfig()).toBeNull()
    expect(a.isSignedIn()).toBe(false)
    expect(kv.has('gmail_oauth_config_enc')).toBe(false)
    expect(kv.has('gmail_tokens_enc')).toBe(false)
  })

  it('re-encrypts when the OS asks for it', async () => {
    const { kv, store } = makeStore()
    const a = new GmailAuthManager(store)
    await a.load()
    await a.saveOAuthConfig(CONFIG)
    const before = kv.get('gmail_oauth_config_enc')

    secure.reEncrypt = true
    const { safeStorage } = await import('electron')
    const encrypt = vi.mocked(safeStorage.encryptStringAsync)
    encrypt.mockClear()
    const b = new GmailAuthManager(store)
    await b.load()
    expect(b.getOAuthConfig()).toEqual(CONFIG)
    expect(encrypt).toHaveBeenCalledTimes(1)
    expect(kv.get('gmail_oauth_config_enc')).toBe(before) // fake cipher is deterministic
  })

  it('treats undecryptable ciphertext as signed out without deleting it', async () => {
    const { kv, store } = makeStore({ gmail_tokens_enc: 'enc:' + Buffer.from('garbage').toString('base64') })
    const a = new GmailAuthManager(store)
    await a.load()
    expect(a.isSignedIn()).toBe(false)
    expect(kv.has('gmail_tokens_enc')).toBe(true)
  })
})

describe('Gmail scope checks', () => {
  it('detects when the Gmail checkbox was left unticked on the consent screen', () => {
    const email = 'https://www.googleapis.com/auth/userinfo.email openid'
    expect(hasGmailPermission(email)).toBe(false)
    expect(hasGmailPermission(`${email} ${GMAIL_MODIFY_SCOPE}`)).toBe(true)
    expect(hasGmailPermission(undefined)).toBe(true) // not reported: defer to API errors
  })

  it('recognizes Gmail 403 insufficient-scope errors', () => {
    expect(
      isMissingScopeError(
        new Error('Gmail API 403: { "error": { "code": 403, "message": "Request had insufficient authentication scopes." } }')
      )
    ).toBe(true)
    expect(isMissingScopeError(new Error('Gmail API 403: rateLimitExceeded'))).toBe(false)
  })
})