import path from 'path'
import { pathToFileURL } from 'url'
import { net, protocol } from 'electron'

/**
 * Production UI is served from a private, standard, secure scheme instead of file://
 * (Electron security checklist #18). This gives the page a real origin (app://postal),
 * lets the file:// extra-privileges fuse be turned off, and stops the window from
 * reading arbitrary local files.
 */
export const APP_SCHEME = 'app'
export const APP_HOST = 'postal'
export const APP_ORIGIN = `${APP_SCHEME}://${APP_HOST}`
export const APP_INDEX_URL = `${APP_ORIGIN}/index.html`

/** Must run before app 'ready'. */
export function registerAppSchemePrivileges(): void {
  protocol.registerSchemesAsPrivileged([
    { scheme: APP_SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true } }
  ])
}

/** Maps an app:// request URL to a file inside `rendererDir`, or null if it falls outside. */
export function resolveAppAsset(rawUrl: string, rendererDir: string): string | null {
  let url: URL
  try {
    url = new URL(rawUrl)
  } catch {
    return null
  }
  if (url.protocol !== `${APP_SCHEME}:` || url.host !== APP_HOST) return null
  let rel: string
  try {
    rel = decodeURIComponent(url.pathname)
  } catch {
    return null
  }
  if (rel.includes('\0')) return null
  if (rel === '/' || rel === '') rel = '/index.html'
  const root = path.resolve(rendererDir)
  const target = path.resolve(root, '.' + rel)
  if (!target.startsWith(root + path.sep)) return null
  return target
}

/** Must run after app 'ready'. */
export function registerAppProtocol(rendererDir: string): void {
  protocol.handle(APP_SCHEME, (request) => {
    const file = resolveAppAsset(request.url, rendererDir)
    if (!file) return new Response('Not found', { status: 404 })
    // bypassCustomProtocolHandlers: skip the file:// block registered below.
    return net.fetch(pathToFileURL(file).href, { bypassCustomProtocolHandlers: true })
  })
  // Nothing in Postal's window should ever load file:// URLs.
  protocol.handle('file', () => new Response('Forbidden', { status: 403 }))
}
