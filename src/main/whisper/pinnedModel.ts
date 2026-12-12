import crypto from 'crypto'
import fs from 'fs'
import path from 'path'
import manifest from './whisper-model.manifest.json'

/**
 * The Whisper model is pinned to an exact Hugging Face commit and every file is checked
 * against a SHA-256 hash recorded in whisper-model.manifest.json. transformers.js is then
 * pointed at the verified local copy with remote loading disabled, so a changed or
 * compromised upstream repo can never feed unreviewed bytes to the native ONNX runtime.
 *
 * Lookup order:
 *   1. A copy bundled with the installer (resources/whisper-models), if it verifies.
 *   2. The user-data copy, downloaded from the pinned revision and verified.
 */

export interface PinnedFile {
  path: string
  size: number
  sha256: string
}

export interface ModelManifest {
  modelId: string
  revision: string
  baseUrl: string
  files: PinnedFile[]
}

export const WHISPER_MANIFEST: ModelManifest = manifest

export class ModelIntegrityError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ModelIntegrityError'
  }
}

export async function sha256File(filePath: string): Promise<string> {
  const hash = crypto.createHash('sha256')
  await new Promise<void>((resolve, reject) => {
    fs.createReadStream(filePath)
      .on('data', (chunk) => hash.update(chunk))
      .on('end', () => resolve())
      .on('error', reject)
  })
  return hash.digest('hex')
}

/** Local path of a manifest file inside a models root (root/<modelId>/<file>). */
export function localFilePath(root: string, m: ModelManifest, file: PinnedFile): string {
  // Manifest paths are fixed constants, but never let them escape the model directory.
  const modelDir = path.resolve(root, ...m.modelId.split('/'))
  const target = path.resolve(modelDir, ...file.path.split('/'))
  if (!target.startsWith(modelDir + path.sep)) {
    throw new ModelIntegrityError(`Refusing path outside model directory: ${file.path}`)
  }
  return target
}

export async function fileMatches(filePath: string, file: PinnedFile): Promise<boolean> {
  try {
    const stat = await fs.promises.stat(filePath)
    if (!stat.isFile() || stat.size !== file.size) return false
    return (await sha256File(filePath)) === file.sha256
  } catch {
    return false
  }
}

/** True when every manifest file under `root` is present and matches its hash. */
export async function isModelVerified(root: string, m: ModelManifest = WHISPER_MANIFEST): Promise<boolean> {
  for (const file of m.files) {
    if (!(await fileMatches(localFilePath(root, m, file), file))) return false
  }
  return true
}

export type DownloadProgress = (info: { file: string; loaded: number; total: number }) => void

async function downloadVerified(
  root: string,
  m: ModelManifest,
  file: PinnedFile,
  onProgress?: DownloadProgress,
  fetchImpl: typeof fetch = fetch
): Promise<void> {
  const target = localFilePath(root, m, file)
  await fs.promises.mkdir(path.dirname(target), { recursive: true })
  const url = `${m.baseUrl}/${m.modelId}/resolve/${m.revision}/${file.path}`
  const res = await fetchImpl(url, { redirect: 'follow' })
  if (!res.ok || !res.body) {
    throw new Error(`Failed to download ${file.path} (${res.status})`)
  }

  const tmp = `${target}.part`
  const hash = crypto.createHash('sha256')
  const out = fs.createWriteStream(tmp)
  let loaded = 0
  try {
    const reader = res.body.getReader()
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      loaded += value.byteLength
      if (loaded > file.size) {
        throw new ModelIntegrityError(`${file.path} is larger than the pinned size`)
      }
      hash.update(value)
      if (!out.write(value)) await new Promise<void>((r) => out.once('drain', () => r()))
      onProgress?.({ file: file.path, loaded, total: file.size })
    }
    await new Promise<void>((resolve, reject) => out.end((err?: Error | null) => (err ? reject(err) : resolve())))
  } catch (err) {
    out.destroy()
    await fs.promises.rm(tmp, { force: true })
    throw err
  }

  const digest = hash.digest('hex')
  if (loaded !== file.size || digest !== file.sha256) {
    await fs.promises.rm(tmp, { force: true })
    throw new ModelIntegrityError(
      `${file.path} failed integrity check (expected ${file.sha256}, got ${digest})`
    )
  }
  await fs.promises.rename(tmp, target)
}

/**
 * Makes sure a verified copy of the pinned model exists and returns its models root.
 * Files already present and matching are not re-downloaded; mismatching files are
 * replaced from the pinned revision.
 */
export async function ensurePinnedModel(options: {
  bundledRoot?: string
  downloadRoot: string
  onProgress?: DownloadProgress
  fetchImpl?: typeof fetch
  manifest?: ModelManifest
}): Promise<string> {
  const m = options.manifest ?? WHISPER_MANIFEST
  if (options.bundledRoot && (await isModelVerified(options.bundledRoot, m))) {
    return options.bundledRoot
  }
  for (const file of m.files) {
    if (!(await fileMatches(localFilePath(options.downloadRoot, m, file), file))) {
      await downloadVerified(options.downloadRoot, m, file, options.onProgress, options.fetchImpl)
    }
  }
  return options.downloadRoot
}
