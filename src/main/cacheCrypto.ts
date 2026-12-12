import crypto from 'crypto'
import fs from 'fs'

/**
 * At-rest encryption for postal-cache.sqlite.
 *
 * File format:  MAGIC (8) | nonce (12) | GCM tag (16) | AES-256-GCM ciphertext
 * MAGIC doubles as the GCM additional authenticated data, so a header swap fails auth.
 *
 * The 32-byte data key is random, wrapped with the OS credential store (DPAPI on
 * Windows, Keychain on macOS, libsecret on Linux) and kept in a separate key file.
 * This protects the cache against offline disk access, backups and sync tools, other
 * user accounts, and copies of the file. It does not stop code already running as the
 * same OS user, which can ask the OS to unwrap the key just like Postal does.
 */

export const CACHE_MAGIC = Buffer.from('PSTLENC1', 'ascii')
const SQLITE_MAGIC = Buffer.from('SQLite format 3\0', 'binary')
const NONCE_LEN = 12
const TAG_LEN = 16
const KEY_LEN = 32

export interface CacheCodec {
  encrypt(plain: Uint8Array): Buffer
  decrypt(data: Buffer): Buffer
}

export class CacheDecryptError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'CacheDecryptError'
  }
}

export function isEncryptedCache(buf: Buffer): boolean {
  return buf.length >= CACHE_MAGIC.length && buf.subarray(0, CACHE_MAGIC.length).equals(CACHE_MAGIC)
}

export function isPlainSqlite(buf: Buffer): boolean {
  return buf.length >= SQLITE_MAGIC.length && buf.subarray(0, SQLITE_MAGIC.length).equals(SQLITE_MAGIC)
}

export function createAesGcmCodec(key: Buffer): CacheCodec {
  if (key.length !== KEY_LEN) throw new Error('Cache key must be 32 bytes')
  const k = Buffer.from(key)
  return {
    encrypt(plain: Uint8Array): Buffer {
      const nonce = crypto.randomBytes(NONCE_LEN)
      const cipher = crypto.createCipheriv('aes-256-gcm', k, nonce)
      cipher.setAAD(CACHE_MAGIC)
      const ct = Buffer.concat([cipher.update(plain), cipher.final()])
      return Buffer.concat([CACHE_MAGIC, nonce, cipher.getAuthTag(), ct])
    },
    decrypt(data: Buffer): Buffer {
      if (!isEncryptedCache(data) || data.length < CACHE_MAGIC.length + NONCE_LEN + TAG_LEN) {
        throw new CacheDecryptError('Not an encrypted Postal cache')
      }
      let off = CACHE_MAGIC.length
      const nonce = data.subarray(off, (off += NONCE_LEN))
      const tag = data.subarray(off, (off += TAG_LEN))
      const ct = data.subarray(off)
      try {
        const decipher = crypto.createDecipheriv('aes-256-gcm', k, nonce)
        decipher.setAAD(CACHE_MAGIC)
        decipher.setAuthTag(tag)
        return Buffer.concat([decipher.update(ct), decipher.final()])
      } catch {
        throw new CacheDecryptError('Cache could not be decrypted (wrong key or corrupted file)')
      }
    }
  }
}

/** Minimal slice of Electron's safeStorage used to wrap the data key. */
export interface KeyWrapper {
  isAsyncEncryptionAvailable(): Promise<boolean>
  encryptStringAsync(plain: string): Promise<Buffer>
  decryptStringAsync(encrypted: Buffer): Promise<{ result: string; shouldReEncrypt: boolean }>
}

function writeFileAtomic(filePath: string, data: string): void {
  const tmp = `${filePath}.tmp`
  fs.writeFileSync(tmp, data, { mode: 0o600 })
  fs.renameSync(tmp, filePath)
}

/**
 * Returns the cache data key, creating and wrapping a new one on first run.
 * Returns null when OS secure storage is unavailable: in that case Postal also refuses
 * to store Gmail credentials, so no mailbox data is ever synced to the cache.
 * Throws CacheDecryptError if a key file exists but can't be unwrapped.
 */
export async function loadOrCreateCacheKey(keyPath: string, wrapper: KeyWrapper): Promise<Buffer | null> {
  if (!(await wrapper.isAsyncEncryptionAvailable())) return null

  if (fs.existsSync(keyPath)) {
    let key: Buffer
    let shouldReEncrypt = false
    try {
      const wrapped = Buffer.from(fs.readFileSync(keyPath, 'utf-8').trim(), 'base64')
      const out = await wrapper.decryptStringAsync(wrapped)
      key = Buffer.from(out.result, 'base64')
      shouldReEncrypt = out.shouldReEncrypt
    } catch {
      throw new CacheDecryptError('Cache key could not be unwrapped by the OS credential store')
    }
    if (key.length !== KEY_LEN) throw new CacheDecryptError('Cache key file is invalid')
    if (shouldReEncrypt) {
      const rewrapped = await wrapper.encryptStringAsync(key.toString('base64'))
      writeFileAtomic(keyPath, rewrapped.toString('base64'))
    }
    return key
  }

  const key = crypto.randomBytes(KEY_LEN)
  const wrapped = await wrapper.encryptStringAsync(key.toString('base64'))
  writeFileAtomic(keyPath, wrapped.toString('base64'))
  return key
}
