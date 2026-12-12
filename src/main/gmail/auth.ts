import crypto from 'crypto'
import http from 'http'
import { safeStorage, shell } from 'electron'
import type { OAuthClientConfig } from '@shared/types'
import type { LocalStore } from '../store'

const GOOGLE_AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth'
const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token'
const GOOGLE_REVOKE_URL = 'https://oauth2.googleapis.com/revoke'
export const GMAIL_MODIFY_SCOPE = 'https://www.googleapis.com/auth/gmail.modify'
const GMAIL_SCOPES = [GMAIL_MODIFY_SCOPE, 'https://www.googleapis.com/auth/userinfo.email'].join(' ')

export const MISSING_GMAIL_PERMISSION_MESSAGE =
  'Postal was not given access to Gmail. Google shows a separate checkbox for Gmail on the ' +
  'consent screen ("Read, compose, and send emails…") that is not ticked by default. ' +
  'Click Refresh sign-in and tick that box (or "Select all") before continuing.'

export class MissingGmailPermissionError extends Error {
  constructor() {
    super(MISSING_GMAIL_PERMISSION_MESSAGE)
    this.name = 'MissingGmailPermissionError'
  }
}

/**
 * Checks the space-separated `scope` field of a Google token response. Returns false only
 * when Google reported the granted scopes and Gmail access isn't among them (users can
 * untick individual scopes on Google's granular consent screen).
 */
export function hasGmailPermission(grantedScope: string | undefined): boolean {
  if (grantedScope === undefined) return true // not reported: let API calls decide
  return grantedScope.split(/\s+/).includes(GMAIL_MODIFY_SCOPE)
}

/** True for Gmail API 403s caused by a token that lacks the Gmail scope. */
export function isMissingScopeError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err)
  return /insufficient authentication scopes|insufficientPermissions|ACCESS_TOKEN_SCOPE_INSUFFICIENT|not given access to Gmail/i.test(
    msg
  )
}

const KV_OAUTH_CONFIG = 'gmail_oauth_config_enc'
const KV_TOKENS = 'gmail_tokens_enc'
const KV_ACCOUNT_EMAIL = 'gmail_account_email'

interface StoredTokens {
  accessToken: string
  refreshToken: string
  expiresAt: number
}

const ENC_PREFIX = 'enc:'

export class SecureStorageUnavailableError extends Error {
  constructor() {
    super(
      'OS-level secure storage is unavailable, so Postal will not store Gmail credentials. ' +
        'On Linux, install and unlock a keyring (e.g. gnome-keyring or KWallet).'
    )
    this.name = 'SecureStorageUnavailableError'
  }
}

/**
 * Encrypts a JSON value with the OS credential store (DPAPI / Keychain / libsecret).
 * Fails closed: throws instead of ever falling back to plaintext.
 */
async function encryptJson(obj: unknown): Promise<string> {
  if (!(await safeStorage.isAsyncEncryptionAvailable())) {
    throw new SecureStorageUnavailableError()
  }
  const buf = await safeStorage.encryptStringAsync(JSON.stringify(obj))
  return ENC_PREFIX + buf.toString('base64')
}

/**
 * Decrypts a value written by encryptJson (or by the legacy synchronous encryptString,
 * which decryptStringAsync also accepts). Plaintext / unprefixed values from older builds
 * are rejected, never trusted.
 */
async function decryptJson<T>(
  stored: string | null
): Promise<{ value: T | null; shouldReEncrypt: boolean; rejected: boolean }> {
  if (!stored) return { value: null, shouldReEncrypt: false, rejected: false }
  if (!stored.startsWith(ENC_PREFIX)) {
    return { value: null, shouldReEncrypt: false, rejected: true }
  }
  try {
    if (!(await safeStorage.isAsyncEncryptionAvailable())) {
      return { value: null, shouldReEncrypt: false, rejected: false }
    }
    const buf = Buffer.from(stored.slice(ENC_PREFIX.length), 'base64')
    const { result, shouldReEncrypt } = await safeStorage.decryptStringAsync(buf)
    return { value: JSON.parse(result) as T, shouldReEncrypt, rejected: false }
  } catch {
    return { value: null, shouldReEncrypt: false, rejected: false }
  }
}

function base64Url(buf: Buffer): string {
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

/**
 * Returns true when an error indicates the Google OAuth refresh token has expired or been revoked
 * (e.g. Google Cloud apps in "Testing" status expire refresh tokens after 7 days) and requires
 * interactive re-sign-in.
 */
export function isAuthExpiredError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err)
  return /invalid_grant|token has been expired or revoked|not signed in to gmail|gmail api 401\b|gmail history api 401\b/i.test(
    msg
  )
}

export class GmailAuthManager {
  private refreshInFlight: Promise<string> | null = null
  // Decrypted secrets live only in main-process memory; the store holds ciphertext.
  private config: OAuthClientConfig | null = null
  private tokens: StoredTokens | null = null

  constructor(private store: LocalStore) {}

  /**
   * Decrypts stored credentials into memory. Must be awaited after app 'ready' and
   * before any other method is used.
   */
  async load(): Promise<void> {
    this.config = await this.loadEncrypted<OAuthClientConfig>(KV_OAUTH_CONFIG)
    this.tokens = await this.loadEncrypted<StoredTokens>(KV_TOKENS)
    this.store.flushSync()
  }

  private async loadEncrypted<T>(key: string): Promise<T | null> {
    const { value, shouldReEncrypt, rejected } = await decryptJson<T>(this.store.getKv(key))
    if (rejected) {
      // Legacy plaintext credentials: purge rather than trust them.
      this.store.deleteKv(key)
      return null
    }
    if (value && shouldReEncrypt) {
      this.store.setKv(key, await encryptJson(value))
    }
    return value
  }

  getOAuthConfig(): OAuthClientConfig | null {
    return this.config
  }

  async saveOAuthConfig(config: OAuthClientConfig): Promise<void> {
    const cleaned: OAuthClientConfig = {
      clientId: config.clientId.trim(),
      clientSecret: config.clientSecret.trim()
    }
    this.store.setKv(KV_OAUTH_CONFIG, await encryptJson(cleaned))
    this.store.flushSync()
    this.config = cleaned
  }

  private async saveTokens(tokens: StoredTokens): Promise<void> {
    this.store.setKv(KV_TOKENS, await encryptJson(tokens))
    this.tokens = tokens
  }

  getAccountEmail(): string | undefined {
    return this.store.getKv(KV_ACCOUNT_EMAIL) ?? undefined
  }

  isSignedIn(): boolean {
    return Boolean(this.tokens?.refreshToken)
  }

  /**
   * Signs out: wipes tokens locally first, then asks Google to revoke the grant so a
   * copied refresh token stops working too. Local wipe happens even if revocation fails.
   * Returns whether Google confirmed the revocation.
   */
  async disconnect(): Promise<{ revoked: boolean }> {
    const token = this.tokens?.refreshToken || this.tokens?.accessToken
    this.tokens = null
    this.store.deleteKv(KV_TOKENS)
    this.store.deleteKv(KV_ACCOUNT_EMAIL)
    this.store.flushSync()
    return { revoked: await this.revokeToken(token) }
  }

  /** Asks Google to revoke a token. Best effort: never throws. */
  private async revokeToken(token: string | undefined): Promise<boolean> {
    if (!token) return false
    try {
      const res = await fetch(GOOGLE_REVOKE_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ token }),
        signal: AbortSignal.timeout(10_000)
      })
      return res.ok
    } catch {
      return false
    }
  }

  /** Removes the stored OAuth client ID/secret (requires re-importing credentials.json). */
  forgetCredentials(): void {
    this.config = null
    this.store.deleteKv(KV_OAUTH_CONFIG)
    this.store.flushSync()
  }

  /**
   * Parses a standard Google Cloud Desktop OAuth credentials.json file.
   */
  parseCredentialsJson(rawJson: string): OAuthClientConfig {
    const parsed = JSON.parse(rawJson)
    const block = parsed.installed || parsed.web || parsed
    if (!block?.client_id || !block?.client_secret) {
      throw new Error('Could not find client_id and client_secret in the selected JSON file.')
    }
    return {
      clientId: String(block.client_id),
      clientSecret: String(block.client_secret)
    }
  }

  /**
   * Launches an interactive OAuth 2.0 PKCE flow using a local loopback callback server.
   */
  async signIn(): Promise<{ accountEmail: string }> {
    const config = this.getOAuthConfig()
    if (!config?.clientId || !config?.clientSecret) {
      throw new Error('Please configure your Google OAuth Client ID and Client Secret first.')
    }

    const codeVerifier = base64Url(crypto.randomBytes(32))
    const codeChallenge = base64Url(crypto.createHash('sha256').update(codeVerifier).digest())
    const state = base64Url(crypto.randomBytes(16))

    const existingEmail = this.getAccountEmail()
    const { code, redirectUri } = await this.waitForLoopbackAuthCode({
      clientId: config.clientId,
      codeChallenge,
      state,
      loginHint: existingEmail && existingEmail.includes('@') ? existingEmail : undefined
    })

    const tokenRes = await fetch(GOOGLE_TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: config.clientId,
        client_secret: config.clientSecret,
        redirect_uri: redirectUri,
        grant_type: 'authorization_code',
        code_verifier: codeVerifier
      })
    })

    if (!tokenRes.ok) {
      const detail = await tokenRes.text()
      throw new Error(`Token exchange failed (${tokenRes.status}): ${detail}`)
    }

    const tokenJson = (await tokenRes.json()) as {
      access_token: string
      refresh_token?: string
      expires_in: number
      scope?: string
    }

    if (!hasGmailPermission(tokenJson.scope)) {
      // Don't keep a grant that can't do anything; revoke it (best effort) and explain.
      await this.revokeToken(tokenJson.refresh_token || tokenJson.access_token)
      throw new MissingGmailPermissionError()
    }

    if (!tokenJson.refresh_token) {
      throw new Error('Google did not return a refresh token. Try removing Postal from your Google Account permissions and signing in again.')
    }

    const stored: StoredTokens = {
      accessToken: tokenJson.access_token,
      refreshToken: tokenJson.refresh_token,
      expiresAt: Date.now() + (tokenJson.expires_in - 60) * 1000
    }
    await this.saveTokens(stored)

    // Fetch email address from Gmail profile
    const profileRes = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/profile', {
      headers: { Authorization: `Bearer ${stored.accessToken}` }
    })
    let accountEmail = existingEmail || 'Connected Gmail'
    if (profileRes.ok) {
      const profile = (await profileRes.json()) as { emailAddress?: string }
      if (profile.emailAddress) accountEmail = profile.emailAddress
    }

    this.store.setKv(KV_ACCOUNT_EMAIL, accountEmail)
    this.store.flushSync()
    return { accountEmail }
  }

  /**
   * Returns a valid access token, automatically refreshing via refresh_token when near expiry.
   * Concurrent callers share a single in-flight refresh request.
   */
  async getValidAccessToken(forceRefresh = false): Promise<string> {
    const config = this.getOAuthConfig()
    const tokens = this.tokens
    if (!config || !tokens?.refreshToken) {
      throw new Error('Not signed in to Gmail')
    }

    if (!forceRefresh && Date.now() < tokens.expiresAt && tokens.accessToken) {
      return tokens.accessToken
    }

    if (this.refreshInFlight) {
      return this.refreshInFlight
    }

    const refreshPromise = (async () => {
      const res = await fetch(GOOGLE_TOKEN_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          client_id: config.clientId,
          client_secret: config.clientSecret,
          refresh_token: tokens.refreshToken,
          grant_type: 'refresh_token'
        })
      })

      if (!res.ok) {
        const detail = await res.text()
        throw new Error(`Failed to refresh Gmail token (${res.status}): ${detail}`)
      }

      const refreshed = (await res.json()) as {
        access_token: string
        refresh_token?: string
        expires_in: number
      }
      const updated: StoredTokens = {
        accessToken: refreshed.access_token,
        refreshToken: refreshed.refresh_token || tokens.refreshToken,
        expiresAt: Date.now() + (refreshed.expires_in - 60) * 1000
      }
      if (this.tokens?.refreshToken !== tokens.refreshToken) {
        // Disconnected (or re-signed-in) while the refresh was in flight: don't resurrect tokens.
        throw new Error('Not signed in to Gmail')
      }
      await this.saveTokens(updated)
      this.store.flushSync()
      return updated.accessToken
    })()

    this.refreshInFlight = refreshPromise
    try {
      return await refreshPromise
    } finally {
      if (this.refreshInFlight === refreshPromise) {
        this.refreshInFlight = null
      }
    }
  }

  private waitForLoopbackAuthCode(params: {
    clientId: string
    codeChallenge: string
    state: string
    loginHint?: string
  }): Promise<{ code: string; redirectUri: string }> {
    return new Promise((resolve, reject) => {
      let settled = false
      const server = http.createServer((req, res) => {
        if (!req.url) return
        const url = new URL(req.url, 'http://127.0.0.1')
        if (url.pathname !== '/oauth2callback') {
          res.writeHead(404)
          res.end('Not found')
          return
        }

        const error = url.searchParams.get('error')
        const returnedState = url.searchParams.get('state')
        const code = url.searchParams.get('code')

        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
        if (error || !code || returnedState !== params.state) {
          res.end(
            '<html><body style="font-family:system-ui;padding:40px;text-align:center;"><h2>Sign-in cancelled</h2><p>You can close this tab and return to Postal.</p></body></html>'
          )
          if (!settled) {
            settled = true
            server.close()
            reject(new Error(error ? `Google OAuth error: ${error}` : 'Invalid OAuth callback state'))
          }
          return
        }

        res.end(
          '<html><body style="font-family:system-ui;padding:40px;text-align:center;background:#F6F4EF;color:#18181B;"><h2>Connected to Postal</h2><p>You can close this browser tab and return to Postal.</p></body></html>'
        )
        if (!settled) {
          settled = true
          const addr = server.address()
          const port = typeof addr === 'object' && addr ? addr.port : 0
          server.close()
          resolve({ code, redirectUri: `http://127.0.0.1:${port}/oauth2callback` })
        }
      })

      server.listen(0, '127.0.0.1', () => {
        const addr = server.address()
        if (!addr || typeof addr === 'string') {
          server.close()
          reject(new Error('Failed to start local OAuth callback server'))
          return
        }
        const redirectUri = `http://127.0.0.1:${addr.port}/oauth2callback`
        const authUrl = new URL(GOOGLE_AUTH_URL)
        authUrl.searchParams.set('client_id', params.clientId)
        authUrl.searchParams.set('redirect_uri', redirectUri)
        authUrl.searchParams.set('response_type', 'code')
        authUrl.searchParams.set('scope', GMAIL_SCOPES)
        authUrl.searchParams.set('access_type', 'offline')
        authUrl.searchParams.set('prompt', 'consent')
        authUrl.searchParams.set('code_challenge', params.codeChallenge)
        authUrl.searchParams.set('code_challenge_method', 'S256')
        authUrl.searchParams.set('state', params.state)
        if (params.loginHint) {
          authUrl.searchParams.set('login_hint', params.loginHint)
        }

        shell.openExternal(authUrl.toString()).catch((err) => {
          if (!settled) {
            settled = true
            server.close()
            reject(err)
          }
        })
      })

      // Timeout after 3 minutes so we never leak a listening socket
      setTimeout(() => {
        if (!settled) {
          settled = true
          server.close()
          reject(new Error('Sign-in timed out after 3 minutes.'))
        }
      }, 180_000)
    })
  }
}
