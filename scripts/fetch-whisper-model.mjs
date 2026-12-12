#!/usr/bin/env node
// Downloads the pinned Whisper model into build/whisper-models so electron-builder can
// bundle it (extraResources). Every file is fetched from the exact pinned revision and
// checked against the SHA-256 in src/main/whisper/whisper-model.manifest.json.
// Files already present and matching are skipped. Exits non-zero on any mismatch.
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const manifest = JSON.parse(
  fs.readFileSync(path.join(repoRoot, 'src/main/whisper/whisper-model.manifest.json'), 'utf-8')
)
const outRoot = path.join(repoRoot, 'build', 'whisper-models')
const modelDir = path.join(outRoot, ...manifest.modelId.split('/'))

const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex')

for (const file of manifest.files) {
  const target = path.resolve(modelDir, ...file.path.split('/'))
  if (!target.startsWith(modelDir + path.sep)) throw new Error(`Bad manifest path ${file.path}`)

  if (fs.existsSync(target)) {
    const existing = fs.readFileSync(target)
    if (existing.length === file.size && sha256(existing) === file.sha256) {
      console.log(`ok       ${file.path}`)
      continue
    }
  }

  const url = `${manifest.baseUrl}/${manifest.modelId}/resolve/${manifest.revision}/${file.path}`
  const res = await fetch(url, { redirect: 'follow' })
  if (!res.ok) throw new Error(`Download failed for ${file.path}: HTTP ${res.status}`)
  const buf = Buffer.from(await res.arrayBuffer())
  const digest = sha256(buf)
  if (buf.length !== file.size || digest !== file.sha256) {
    throw new Error(`Integrity check failed for ${file.path}: expected ${file.sha256}, got ${digest}`)
  }
  fs.mkdirSync(path.dirname(target), { recursive: true })
  fs.writeFileSync(target, buf)
  console.log(`fetched  ${file.path}`)
}
console.log(`Pinned model ${manifest.modelId}@${manifest.revision.slice(0, 7)} ready in build/whisper-models`)
