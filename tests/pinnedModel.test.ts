import crypto from 'crypto'
import fs from 'fs'
import os from 'os'
import path from 'path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  ensurePinnedModel,
  isModelVerified,
  ModelIntegrityError,
  WHISPER_MANIFEST,
  type ModelManifest
} from '../src/main/whisper/pinnedModel'

const tmpDirs: string[] = []
afterEach(() => {
  while (tmpDirs.length) fs.rmSync(tmpDirs.pop()!, { recursive: true, force: true })
})
const tmp = (): string => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'postal-model-'))
  tmpDirs.push(d)
  return d
}

const CONTENT: Record<string, Buffer> = {
  'config.json': Buffer.from('{"a":1}'),
  'onnx/model.onnx': crypto.randomBytes(4096)
}
const sha = (b: Buffer): string => crypto.createHash('sha256').update(b).digest('hex')
const manifest: ModelManifest = {
  modelId: 'org/model',
  revision: 'abc123',
  baseUrl: 'https://hub.example',
  files: Object.entries(CONTENT).map(([p, b]) => ({ path: p, size: b.length, sha256: sha(b) }))
}

function fakeFetch(serve: Record<string, Buffer> = CONTENT) {
  return vi.fn(async (url: string | URL | Request) => {
    const u = String(url)
    expect(u.startsWith('https://hub.example/org/model/resolve/abc123/')).toBe(true)
    const file = u.split('/resolve/abc123/')[1]
    const body = serve[file]
    return body ? new Response(new Uint8Array(body)) : new Response('nope', { status: 404 })
  }) as unknown as typeof fetch & ReturnType<typeof vi.fn>
}

describe('pinned Whisper model', () => {
  it('ships a manifest pinned to a full commit SHA with SHA-256 hashes', () => {
    expect(WHISPER_MANIFEST.revision).toMatch(/^[0-9a-f]{40}$/)
    expect(WHISPER_MANIFEST.files.length).toBeGreaterThan(0)
    for (const f of WHISPER_MANIFEST.files) expect(f.sha256).toMatch(/^[0-9a-f]{64}$/)
  })

  it('downloads from the pinned revision and verifies every file', async () => {
    const root = tmp()
    const fetchImpl = fakeFetch()
    const progress = vi.fn()
    expect(await ensurePinnedModel({ downloadRoot: root, fetchImpl, manifest, onProgress: progress })).toBe(root)
    expect(fetchImpl).toHaveBeenCalledTimes(2)
    expect(progress).toHaveBeenCalled()
    expect(await isModelVerified(root, manifest)).toBe(true)
    expect(fs.existsSync(path.join(root, 'org', 'model', 'onnx', 'model.onnx.part'))).toBe(false)
  })

  it('reuses verified files and re-downloads tampered ones', async () => {
    const root = tmp()
    await ensurePinnedModel({ downloadRoot: root, fetchImpl: fakeFetch(), manifest })
    const target = path.join(root, 'org', 'model', 'onnx', 'model.onnx')
    const tampered = Buffer.from(fs.readFileSync(target))
    tampered[0] ^= 0xff
    fs.writeFileSync(target, tampered)

    const fetchImpl = fakeFetch()
    await ensurePinnedModel({ downloadRoot: root, fetchImpl, manifest })
    expect(fetchImpl).toHaveBeenCalledTimes(1) // only the tampered file
    expect(await isModelVerified(root, manifest)).toBe(true)
  })

  it('rejects a download whose bytes do not match the pinned hash', async () => {
    const root = tmp()
    const evil = { ...CONTENT, 'onnx/model.onnx': crypto.randomBytes(4096) }
    await expect(
      ensurePinnedModel({ downloadRoot: root, fetchImpl: fakeFetch(evil), manifest })
    ).rejects.toBeInstanceOf(ModelIntegrityError)
    const dir = path.join(root, 'org', 'model', 'onnx')
    expect(fs.existsSync(path.join(dir, 'model.onnx'))).toBe(false)
    expect(fs.existsSync(path.join(dir, 'model.onnx.part'))).toBe(false)
  })

  it('rejects an oversized download', async () => {
    const root = tmp()
    const big = { ...CONTENT, 'config.json': Buffer.alloc(10_000, 1) }
    await expect(
      ensurePinnedModel({ downloadRoot: root, fetchImpl: fakeFetch(big), manifest })
    ).rejects.toThrow(/larger than the pinned size/)
  })

  it('prefers a verified bundled copy and never touches the network', async () => {
    const bundled = tmp()
    await ensurePinnedModel({ downloadRoot: bundled, fetchImpl: fakeFetch(), manifest })
    const fetchImpl = fakeFetch()
    const root = await ensurePinnedModel({ bundledRoot: bundled, downloadRoot: tmp(), fetchImpl, manifest })
    expect(root).toBe(bundled)
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it('ignores a bundled copy that fails verification', async () => {
    const bundled = tmp()
    fs.mkdirSync(path.join(bundled, 'org', 'model'), { recursive: true })
    fs.writeFileSync(path.join(bundled, 'org', 'model', 'config.json'), 'tampered')
    const downloadRoot = tmp()
    const root = await ensurePinnedModel({ bundledRoot: bundled, downloadRoot, fetchImpl: fakeFetch(), manifest })
    expect(root).toBe(downloadRoot)
  })

  it('refuses manifest paths that escape the model directory', async () => {
    const bad: ModelManifest = { ...manifest, files: [{ path: '../../evil', size: 1, sha256: '0'.repeat(64) }] }
    await expect(ensurePinnedModel({ downloadRoot: tmp(), fetchImpl: fakeFetch(), manifest: bad })).rejects.toThrow(
      /outside model directory/
    )
  })
})
