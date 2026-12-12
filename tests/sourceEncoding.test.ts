import fs from 'fs'
import path from 'path'
import { describe, expect, it } from 'vitest'

// Guards against UTF-8 text being re-saved through a Windows-1252 round trip
// (e.g. Windows PowerShell 5.1 Get-Content/Set-Content), which turns "→" into "â†’"
// and adds a byte-order mark.
const ROOTS = ['src', 'tests', 'scripts']
const EXTS = new Set(['.ts', '.tsx', '.mjs', '.js', '.json', '.html', '.css'])
const MOJIBAKE = /â€|â†|Ã[\u0080-¿]/

function* walk(dir: string): Generator<string> {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name)
    if (entry.isDirectory()) yield* walk(p)
    else if (EXTS.has(path.extname(entry.name))) yield p
  }
}

describe('source encoding', () => {
  it('has no byte-order marks or mojibake in source files', () => {
    const problems: string[] = []
    for (const root of ROOTS) {
      if (!fs.existsSync(root)) continue
      for (const file of walk(root)) {
        const buf = fs.readFileSync(file)
        if (buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) problems.push(`${file}: BOM`)
        const text = buf.toString('utf8')
        if (file.endsWith('sourceEncoding.test.ts')) continue
        const lines = text.split('\n')
        lines.forEach((line, i) => {
          if (MOJIBAKE.test(line)) problems.push(`${file}:${i + 1}: ${line.trim().slice(0, 80)}`)
        })
      }
    }
    expect(problems).toEqual([])
  })
})
