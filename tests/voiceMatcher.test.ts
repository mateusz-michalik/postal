import { describe, expect, it } from 'vitest'
import { createDemoFolders } from '@shared/demoData'
import { matchVoiceCommand } from '@shared/voiceMatcher'
import {
  decideVoiceTrash,
  VOICE_TRASH_CONFIRM_THRESHOLD,
  VOICE_TRASH_CONFIRM_WINDOW_MS
} from '@shared/voiceSafety'

const { railFolders } = createDemoFolders()

describe('matchVoiceCommand', () => {
  it('matches exact folder names with punctuation and natural phrasing', () => {
    const res1 = matchVoiceCommand('Shopping.', railFolders)
    expect(res1.matched).toBe(true)
    expect(res1.kind).toBe('folder')
    expect(res1.folderName).toBe('Shopping')

    const res2 = matchVoiceCommand('move to kids!', railFolders)
    expect(res2.matched).toBe(true)
    expect(res2.kind).toBe('folder')
    expect(res2.folderName).toBe('Kids')
  })

  it('matches singular/plural and close phonetic variants', () => {
    const finance = matchVoiceCommand('finance', railFolders)
    expect(finance.matched).toBe(true)
    expect(finance.folderName).toBe('Finances')

    const utility = matchVoiceCommand('utility', railFolders)
    expect(utility.matched).toBe(true)
    expect(utility.folderName).toBe('Utilities')
  })

  it('matches built-in triage commands', () => {
    expect(matchVoiceCommand('Delete.', railFolders).kind).toBe('trash')
    expect(matchVoiceCommand('trash', railFolders).kind).toBe('trash')
    expect(matchVoiceCommand('Archive', railFolders).kind).toBe('archive')
    expect(matchVoiceCommand('undo', railFolders).kind).toBe('undo')
    expect(matchVoiceCommand('skip', railFolders).kind).toBe('skip')
    expect(matchVoiceCommand('pull out', railFolders).kind).toBe('eject')
  })

  it('ignores common Whisper silence hallucinations and random conversation', () => {
    expect(matchVoiceCommand('[BLANK_AUDIO]', railFolders).matched).toBe(false)
    expect(matchVoiceCommand('Thank you.', railFolders).matched).toBe(false)
    expect(matchVoiceCommand('Thanks for watching!', railFolders).matched).toBe(false)
    expect(matchVoiceCommand('hey what do you want for dinner tonight', railFolders).matched).toBe(false)
  })

  it('parses "new folder <name>" and variants into create_folder commands', () => {
    const res1 = matchVoiceCommand('New folder: health.', railFolders)
    expect(res1.matched).toBe(true)
    expect(res1.kind).toBe('create_folder')
    expect(res1.newFolderName).toBe('Health')

    const res2 = matchVoiceCommand('new folder, car maintenance!', railFolders)
    expect(res2.matched).toBe(true)
    expect(res2.kind).toBe('create_folder')
    expect(res2.newFolderName).toBe('Car Maintenance')

    const res3 = matchVoiceCommand('create a new folder called subscriptions please', railFolders)
    expect(res3.matched).toBe(true)
    expect(res3.kind).toBe('create_folder')
    expect(res3.newFolderName).toBe('Subscriptions')

    // If the folder already exists, routes straight to that folder instead of duplicating
    const existing = matchVoiceCommand('new folder shopping', railFolders)
    expect(existing.matched).toBe(true)
    expect(existing.kind).toBe('folder')
    expect(existing.folderName).toBe('Shopping')

    // Rejects bare "new folder" with no name or overly long rambling sentences
    expect(matchVoiceCommand('new folder', railFolders).matched).toBe(false)
    expect(matchVoiceCommand('new folder this is way too many random words here', railFolders).matched).toBe(false)
  })
})

describe('voice trash safety', () => {
  it('only accepts "trash" / "delete" (near-exact) as trash commands', () => {
    for (const word of ['bin', 'rubbish', 'junk', 'spam', 'remove', 'toss', 'discard', 'fresh', 'crash']) {
      expect(matchVoiceCommand(word, railFolders).kind, word).not.toBe('trash')
    }
    expect(matchVoiceCommand('Trash!', railFolders).kind).toBe('trash')
    expect(matchVoiceCommand('delete', railFolders).kind).toBe('trash')
  })

  it('requires a second trash command for large stacks', () => {
    const now = 1_000_000
    expect(decideVoiceTrash(null, 's1', VOICE_TRASH_CONFIRM_THRESHOLD, now).action).toBe('execute')

    const first = decideVoiceTrash(null, 's1', 37, now)
    expect(first.action).toBe('arm')
    expect(decideVoiceTrash(first.pending, 's1', 37, now + 2000).action).toBe('execute')
    // Different stack or expired window re-arms instead of executing
    expect(decideVoiceTrash(first.pending, 's2', 37, now + 2000).action).toBe('arm')
    expect(
      decideVoiceTrash(first.pending, 's1', 37, now + VOICE_TRASH_CONFIRM_WINDOW_MS + 1).action
    ).toBe('arm')
  })
})