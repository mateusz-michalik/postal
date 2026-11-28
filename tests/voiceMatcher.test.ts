import { describe, expect, it } from 'vitest'
import { createDemoFolders } from '@shared/demoData'
import { matchVoiceCommand } from '@shared/voiceMatcher'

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
})
