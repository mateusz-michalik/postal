import path from 'path'
import { describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({ net: {}, protocol: {} }))

import { APP_INDEX_URL, resolveAppAsset } from '../src/main/appProtocol'

const ROOT = path.resolve('/srv/postal/out/renderer')

describe('resolveAppAsset', () => {
  it('maps app://postal URLs into the renderer directory', () => {
    expect(APP_INDEX_URL).toBe('app://postal/index.html')
    expect(resolveAppAsset('app://postal/index.html', ROOT)).toBe(path.join(ROOT, 'index.html'))
    expect(resolveAppAsset('app://postal/', ROOT)).toBe(path.join(ROOT, 'index.html'))
    expect(resolveAppAsset('app://postal/assets/index-abc.js?v=1#x', ROOT)).toBe(
      path.join(ROOT, 'assets', 'index-abc.js')
    )
  })

  it('refuses traversal, other hosts and other schemes', () => {
    // The URL parser collapses literal ../ segments, so this stays inside the bundle.
    expect(resolveAppAsset('app://postal/../../etc/passwd', ROOT)).toBe(path.join(ROOT, 'etc', 'passwd'))
    // Encoded traversal must never resolve outside the renderer directory.
    for (const evil of [
      'app://postal/%2e%2e/%2e%2e/secret.txt',
      'app://postal/..%2f..%2fsecret.txt',
      'app://postal/..%5c..%5csecret.txt',
      'app://postal/assets/..%2f..%2f..%2fsecret.txt'
    ]) {
      const r = resolveAppAsset(evil, ROOT)
      expect(r === null || r.startsWith(ROOT + path.sep), `${evil} -> ${r}`).toBe(true)
    }
    expect(resolveAppAsset('app://postal/..%2f..%2fsecret.txt', ROOT)).toBeNull()
    expect(resolveAppAsset('app://postal/a%00.js', ROOT)).toBeNull()
    expect(resolveAppAsset('app://evil/index.html', ROOT)).toBeNull()
    expect(resolveAppAsset('file:///srv/postal/out/renderer/index.html', ROOT)).toBeNull()
    expect(resolveAppAsset('not a url', ROOT)).toBeNull()
    expect(resolveAppAsset('app://postal/%E0%A4%A', ROOT)).toBeNull()
  })
})
