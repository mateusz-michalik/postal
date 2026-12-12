import crypto from 'crypto'
import fs from 'fs'
import os from 'os'
import path from 'path'
import { afterEach, describe, expect, it } from 'vitest'
import { createDemoEmails } from '@shared/demoData'
import {
  CACHE_MAGIC,
  CacheDecryptError,
  createAesGcmCodec,
  loadOrCreateCacheKey,
  type KeyWrapper
} from '../src/main/cacheCrypto'
import { LocalStore } from '../src/main/store'

const tmpDirs: string[] = []
afterEach(() => {
  while (tmpDirs.length) fs.rmSync(tmpDirs.pop()!, { recursive: true, force: true })
})
const tmp = (): string => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'postal-crypt-'))
  tmpDirs.push(d)
  return d
}

function fakeWrapper(opts: { available?: boolean; reEncrypt?: boolean } = {}): KeyWrapper & { encrypts: number } {
  const w = {
    encrypts: 0,
    isAsyncEncryptionAvailable: async () => opts.available ?? true,
    encryptStringAsync: async (s: string) => {
      w.encrypts++
      return Buffer.from('W' + Buffer.from(s).toString('hex'))
    },
    decryptStringAsync: async (b: Buffer) => {
      const s = b.toString()
      if (!s.startsWith('W')) throw new Error('bad')
      return { result: Buffer.from(s.slice(1), 'hex').toString(), shouldReEncrypt: opts.reEncrypt ?? false }
    }
  }
  return w
}

describe('AES-GCM cache codec', () => {
  const key = crypto.randomBytes(32)

  it('round-trips and uses a fresh nonce each time', () => {
    const codec = createAesGcmCodec(key)
    const plain = Buffer.from('SQLite format 3\0hello inbox')
    const a = codec.encrypt(plain)
    const b = codec.encrypt(plain)
    expect(a.subarray(0, 8).equals(CACHE_MAGIC)).toBe(true)
    expect(a.equals(b)).toBe(false)
    expect(a.includes(Buffer.from('hello inbox'))).toBe(false)
    expect(codec.decrypt(a).equals(plain)).toBe(true)
  })

  it('rejects tampering and the wrong key', () => {
    const codec = createAesGcmCodec(key)
    const ct = codec.encrypt(Buffer.from('secret'))
    const flipped = Buffer.from(ct)
    flipped[flipped.length - 1] ^= 1
    expect(() => codec.decrypt(flipped)).toThrow(CacheDecryptError)
    expect(() => createAesGcmCodec(crypto.randomBytes(32)).decrypt(ct)).toThrow(CacheDecryptError)
    expect(() => codec.decrypt(Buffer.from('SQLite format 3\0'))).toThrow(CacheDecryptError)
  })
})

describe('cache key management', () => {
  it('creates a wrapped key once and reloads the same key', async () => {
    const dir = tmp()
    const keyPath = path.join(dir, 'postal-cache.key')
    const w = fakeWrapper()
    const k1 = await loadOrCreateCacheKey(keyPath, w)
    const k2 = await loadOrCreateCacheKey(keyPath, w)
    expect(k1?.length).toBe(32)
    expect(k2?.equals(k1!)).toBe(true)
    expect(fs.readFileSync(keyPath, 'utf-8')).not.toContain(k1!.toString('base64'))
    expect(w.encrypts).toBe(1)
  })

  it('re-wraps when the OS asks, returns null without secure storage, and fails on bad key files', async () => {
    const dir = tmp()
    const keyPath = path.join(dir, 'k')
    const k1 = await loadOrCreateCacheKey(keyPath, fakeWrapper())
    const rewrap = fakeWrapper({ reEncrypt: true })
    expect((await loadOrCreateCacheKey(keyPath, rewrap))?.equals(k1!)).toBe(true)
    expect(rewrap.encrypts).toBe(1)

    expect(await loadOrCreateCacheKey(path.join(dir, 'other'), fakeWrapper({ available: false }))).toBeNull()

    fs.writeFileSync(keyPath, 'garbage')
    await expect(loadOrCreateCacheKey(keyPath, fakeWrapper())).rejects.toBeInstanceOf(CacheDecryptError)
  })
})

describe('LocalStore with encryption at rest', () => {
  it('writes only ciphertext and reads it back', async () => {
    const dir = tmp()
    const codec = createAesGcmCodec(crypto.randomBytes(32))
    const store = new LocalStore(dir, codec)
    await store.init()
    const [email] = createDemoEmails()
    store.upsertEmails([{ ...email, subject: 'VERY-SECRET-SUBJECT' }])
    store.setKv('gmail_account_email', 'someone@example.com')
    store.close()

    const file = fs.readFileSync(path.join(dir, 'postal-cache.sqlite'))
    expect(file.subarray(0, 8).equals(CACHE_MAGIC)).toBe(true)
    expect(file.includes('VERY-SECRET-SUBJECT')).toBe(false)
    expect(file.includes('someone@example.com')).toBe(false)
    expect(file.includes('SQLite format 3')).toBe(false)

    const reopened = new LocalStore(dir, codec)
    await reopened.init()
    expect(reopened.getEmailsByIds([email.id])[0].subject).toBe('VERY-SECRET-SUBJECT')
    expect(reopened.getKv('gmail_account_email')).toBe('someone@example.com')
    reopened.close()
  })

  it('migrates an existing plaintext cache to ciphertext', async () => {
    const dir = tmp()
    const plain = new LocalStore(dir)
    await plain.init()
    const [email] = createDemoEmails()
    plain.upsertEmails([{ ...email, subject: 'LEGACY-PLAINTEXT' }])
    plain.close()
    expect(fs.readFileSync(path.join(dir, 'postal-cache.sqlite')).includes('LEGACY-PLAINTEXT')).toBe(true)

    const codec = createAesGcmCodec(crypto.randomBytes(32))
    const migrated = new LocalStore(dir, codec)
    await migrated.init()
    expect(migrated.getEmailsByIds([email.id])[0].subject).toBe('LEGACY-PLAINTEXT')
    expect(fs.readFileSync(path.join(dir, 'postal-cache.sqlite')).includes('LEGACY-PLAINTEXT')).toBe(false)
    migrated.close()
  })

  it('refuses to open an encrypted cache with the wrong key or no key', async () => {
    const dir = tmp()
    const store = new LocalStore(dir, createAesGcmCodec(crypto.randomBytes(32)))
    await store.init()
    store.close()
    await expect(new LocalStore(dir, createAesGcmCodec(crypto.randomBytes(32))).init()).rejects.toBeInstanceOf(
      CacheDecryptError
    )
    await expect(new LocalStore(dir).init()).rejects.toBeInstanceOf(CacheDecryptError)
  })
})
