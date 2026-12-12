import type { FolderLabel, VoiceMatchResult } from './types'

/**
 * Common Whisper hallucinations emitted on silence, clicks, or ambient noise.
 * Filtering these prevents accidental actions in always-listening mode.
 */
const WHISPER_HALLUCINATIONS = new Set([
  '',
  'you',
  'thank you',
  'thanks',
  'thanks for watching',
  'thank you for watching',
  'bye',
  'goodbye',
  'so',
  'um',
  'uh',
  'hmm',
  'hm',
  'ah',
  'oh',
  'okay',
  'ok',
  'yeah',
  'yes',
  'no',
  'the',
  'a',
  'i',
  'subscribe',
  'music',
  'applause',
  'silence',
  'blank audio'
])

// Trash is deliberately limited to two distinctive words and needs a near-exact match:
// common words like "bin", "remove" or "toss" were too easy to trigger by accident.
const BUILTIN_COMMANDS: Array<{
  kind: VoiceMatchResult['kind']
  phrases: string[]
  minScore?: number
}> = [
  { kind: 'trash', phrases: ['delete', 'trash'], minScore: 0.9 },
  { kind: 'archive', phrases: ['archive', 'keep', 'done', 'clear'] },
  { kind: 'skip', phrases: ['skip', 'later', 'pass', 'defer'] },
  { kind: 'undo', phrases: ['undo', 'revert', 'oops', 'cancel that'] },
  { kind: 'eject', phrases: ['pull out', 'eject', 'split', 'separate', 'extract'] },
  { kind: 'next', phrases: ['next', 'next one'] },
  { kind: 'previous', phrases: ['previous', 'prev'] }
]

const LEADING_FILLERS = /^(?:please\s+)?(?:move\s+to|move\s+into|put\s+in|put\s+into|send\s+to|file\s+(?:in|under|to)|go\s+to|folder|label|to)\s+/i

const CREATE_FOLDER_PREFIX =
  /^(?:please\s+)?(?:(?:create|add|make)\s+(?:a\s+)?(?:new\s+)?folder|new\s+folder)(?:\s+(?:called|named))?\s+(.+)$/i

function cleanBaseTranscript(raw: string): string {
  return (raw || '')
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\*[^*]*\*/g, ' ')
    .toLowerCase()
    .replace(/[^a-z0-9\s'-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function toTitleCase(input: string): string {
  return input
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ')
}

export function normalizeSpokenText(raw: string): string {
  const base = cleanBaseTranscript(raw)
  return base.replace(LEADING_FILLERS, '').trim()
}

function levenshtein(a: string, b: string): number {
  const m = a.length
  const n = b.length
  if (m === 0) return n
  if (n === 0) return m

  const dp: number[] = Array.from({ length: n + 1 }, (_, j) => j)
  for (let i = 1; i <= m; i++) {
    let prev = dp[0]
    dp[0] = i
    for (let j = 1; j <= n; j++) {
      const temp = dp[j]
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + cost)
      prev = temp
    }
  }
  return dp[n]
}

function similarity(a: string, b: string): number {
  const maxLen = Math.max(a.length, b.length)
  if (maxLen === 0) return 1
  return 1 - levenshtein(a, b) / maxLen
}

/** Simple American Soundex for phonetic matching of short English folder names */
function soundex(word: string): string {
  const clean = word.toUpperCase().replace(/[^A-Z]/g, '')
  if (!clean) return ''
  const map: Record<string, string> = {
    B: '1', F: '1', P: '1', V: '1',
    C: '2', G: '2', J: '2', K: '2', Q: '2', S: '2', X: '2', Z: '2',
    D: '3', T: '3',
    L: '4',
    M: '5', N: '5',
    R: '6'
  }
  let code = clean[0]
  let prev = map[clean[0]] || ''
  for (let i = 1; i < clean.length && code.length < 4; i++) {
    const digit = map[clean[i]] || ''
    if (digit && digit !== prev) {
      code += digit
    }
    prev = digit
  }
  return code.padEnd(4, '0')
}

function stemBasic(word: string): string {
  if (word.length > 4 && word.endsWith('ies')) return word.slice(0, -3) + 'y'
  if (word.length > 3 && word.endsWith('es')) return word.slice(0, -2)
  if (word.length > 3 && word.endsWith('s')) return word.slice(0, -1)
  return word
}

function scoreCandidate(spoken: string, target: string): number {
  const a = spoken.trim().toLowerCase()
  const b = target.trim().toLowerCase()
  if (!a || !b) return 0
  if (a === b) return 1.0

  // Singular/plural match ("finance" <-> "finances", "utility" <-> "utilities", "kid" <-> "kids")
  if (stemBasic(a) === stemBasic(b)) return 0.96

  // Direct edit similarity
  let best = similarity(a, b)

  // Phonetic bonus for single-word utterances of similar length
  if (!a.includes(' ') && !b.includes(' ')) {
    const sxA = soundex(a)
    const sxB = soundex(b)
    if (sxA && sxA === sxB && best >= 0.5) {
      best = Math.max(best, Math.min(0.92, best + 0.22))
    }
  }

  // Handle spoken phrase containing the exact target word (e.g. "shopping please")
  const spokenWords = a.split(' ')
  if (spokenWords.length <= 3 && !b.includes(' ')) {
    for (const w of spokenWords) {
      if (w === b || stemBasic(w) === stemBasic(b)) {
        best = Math.max(best, 0.93)
      }
    }
  }

  return best
}

/**
 * Matches a raw Whisper transcript against user folders and built-in triage commands.
 * Conservative threshold ensures random ambient speech is safely ignored.
 */
export function matchVoiceCommand(rawTranscript: string, folders: FolderLabel[]): VoiceMatchResult {
  const baseCleaned = cleanBaseTranscript(rawTranscript)
  const normalized = normalizeSpokenText(rawTranscript)

  const noMatch: VoiceMatchResult = {
    rawTranscript,
    normalizedTranscript: normalized,
    matched: false,
    confidence: 0,
    kind: 'none'
  }

  // Check for "new folder <name>" / "create folder <name>" voice command first
  const createMatch = baseCleaned.match(CREATE_FOLDER_PREFIX)
  if (createMatch) {
    const rawName = createMatch[1]
      .replace(/\s+please$/i, '')
      .trim()
    const words = rawName.split(/\s+/).filter(Boolean)

    if (
      rawName.length >= 2 &&
      words.length >= 1 &&
      words.length <= 4 &&
      !WHISPER_HALLUCINATIONS.has(rawName)
    ) {
      // If a folder with this exact name already exists, route directly to it
      const existing = folders.find((f) => f.name.toLowerCase() === rawName.toLowerCase())
      if (existing) {
        return {
          rawTranscript,
          normalizedTranscript: baseCleaned,
          matched: true,
          confidence: 1,
          kind: 'folder',
          folderId: existing.id,
          folderName: existing.name
        }
      }

      const formattedName = toTitleCase(rawName)
      return {
        rawTranscript,
        normalizedTranscript: baseCleaned,
        matched: true,
        confidence: 1,
        kind: 'create_folder',
        newFolderName: formattedName,
        folderName: formattedName
      }
    }
    return noMatch
  }

  if (!normalized || normalized.length < 2 || WHISPER_HALLUCINATIONS.has(normalized)) {
    return noMatch
  }

  // Ignore long rambling sentences (background conversation / TV)
  if (normalized.split(' ').length > 5) {
    return noMatch
  }

  type ScoredCandidate = {
    score: number
    kind: VoiceMatchResult['kind']
    folderId?: string
    folderName?: string
  }

  const candidates: ScoredCandidate[] = []

  // Score user folders (slightly favored on exact ties since folders are primary targets)
  for (const folder of folders) {
    const score = scoreCandidate(normalized, folder.name)
    if (score >= 0.72) {
      candidates.push({
        score,
        kind: 'folder',
        folderId: folder.id,
        folderName: folder.name
      })
    }
  }

  // Score built-in triage commands
  for (const cmd of BUILTIN_COMMANDS) {
    let bestPhraseScore = 0
    for (const phrase of cmd.phrases) {
      const s = scoreCandidate(normalized, phrase)
      if (s > bestPhraseScore) bestPhraseScore = s
    }
    if (bestPhraseScore >= (cmd.minScore ?? 0.76)) {
      candidates.push({
        score: bestPhraseScore,
        kind: cmd.kind
      })
    }
  }

  if (candidates.length === 0) return noMatch

  candidates.sort((a, b) => b.score - a.score)
  const top = candidates[0]
  const runnerUp = candidates[1]

  // Reject ambiguous near-ties between two different targets unless top is exact
  if (
    runnerUp &&
    top.score < 0.96 &&
    (top.kind !== runnerUp.kind || top.folderId !== runnerUp.folderId) &&
    top.score - runnerUp.score < 0.05
  ) {
    return noMatch
  }

  return {
    rawTranscript,
    normalizedTranscript: normalized,
    matched: true,
    confidence: Number(top.score.toFixed(2)),
    kind: top.kind,
    folderId: top.folderId,
    folderName: top.folderName
  }
}
