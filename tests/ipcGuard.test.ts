import { describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({ ipcMain: { handle: vi.fn() } }))

import {
  assertAppMode,
  assertAudio,
  assertFolderName,
  assertMessageId,
  assertOAuthConfig,
  assertOptionalColor,
  assertTriageRequest,
  isTrustedSender,
  IpcValidationError
} from '../src/main/ipcGuard'

const APP_URL = 'file:///C:/app/out/renderer/index.html'

function fakeEvent(opts: { senderId?: number; url?: string; subFrame?: boolean; noFrame?: boolean }) {
  const mainFrame = { url: opts.url ?? APP_URL }
  const sender = { id: opts.senderId ?? 1, mainFrame }
  const senderFrame = opts.noFrame ? null : opts.subFrame ? { url: opts.url ?? APP_URL } : mainFrame
  return { sender, senderFrame } as never
}
const guard = {
  getMainWebContents: () => ({ id: 1, isDestroyed: () => false }) as never,
  isAppUrl: (u: string | null | undefined) => u?.split('#')[0] === APP_URL
}

describe('isTrustedSender', () => {
  it('accepts the main frame of the main window on the app page', () => {
    expect(isTrustedSender(fakeEvent({}), guard)).toBe(true)
    expect(isTrustedSender(fakeEvent({ url: APP_URL + '#x' }), guard)).toBe(true)
  })
  it('rejects other windows, subframes, missing frames and foreign pages', () => {
    expect(isTrustedSender(fakeEvent({ senderId: 2 }), guard)).toBe(false)
    expect(isTrustedSender(fakeEvent({ subFrame: true }), guard)).toBe(false)
    expect(isTrustedSender(fakeEvent({ noFrame: true }), guard)).toBe(false)
    expect(isTrustedSender(fakeEvent({ url: 'https://evil.example' }), guard)).toBe(false)
    expect(isTrustedSender(fakeEvent({ url: 'file:///C:/Users/me/Downloads/x.html' }), guard)).toBe(false)
  })
  it('rejects when the main window is gone', () => {
    expect(isTrustedSender(fakeEvent({}), { ...guard, getMainWebContents: () => null })).toBe(false)
  })
})

describe('payload validators', () => {
  const labels = new Set(['Label_1', 'INBOX', 'lbl_shopping'])

  it('validates modes', () => {
    expect(assertAppMode('gmail')).toBe('gmail')
    expect(() => assertAppMode('admin')).toThrow(IpcValidationError)
  })

  it('validates message ids per mode', () => {
    expect(assertMessageId('18c2f0a9b3e4d5f6', 'gmail')).toBe('18c2f0a9b3e4d5f6')
    expect(assertMessageId('demo_0001', 'demo')).toBe('demo_0001')
    expect(() => assertMessageId('demo_0001', 'gmail')).toThrow()
    expect(() => assertMessageId('../../etc', 'demo')).toThrow()
    expect(() => assertMessageId(42, 'demo')).toThrow()
  })

  it('validates triage requests and target labels', () => {
    expect(
      assertTriageRequest({ action: 'move', emailIds: ['abc123'], targetLabelId: 'Label_1' }, 'gmail', labels)
    ).toEqual({ action: 'move', emailIds: ['abc123'], targetLabelId: 'Label_1', targetLabelName: undefined })
    expect(assertTriageRequest({ action: 'trash', emailIds: [] }, 'gmail', labels).action).toBe('trash')
    expect(() => assertTriageRequest({ action: 'delete', emailIds: [] }, 'gmail', labels)).toThrow()
    expect(() =>
      assertTriageRequest({ action: 'move', emailIds: ['abc'], targetLabelId: 'Label_999' }, 'gmail', labels)
    ).toThrow(/Unknown target label/)
    expect(() => assertTriageRequest({ action: 'trash', emailIds: 'abc' }, 'gmail', labels)).toThrow()
    expect(() =>
      assertTriageRequest({ action: 'trash', emailIds: Array(50_001).fill('abc') }, 'gmail', labels)
    ).toThrow()
  })

  it('validates folder names, colors and OAuth config', () => {
    expect(assertFolderName('  Receipts ')).toBe('Receipts')
    expect(() => assertFolderName('   ')).toThrow()
    expect(() => assertFolderName('x'.repeat(300))).toThrow()
    expect(assertOptionalColor('#AABBCC')).toBe('#AABBCC')
    expect(assertOptionalColor(undefined)).toBeUndefined()
    expect(() => assertOptionalColor('red; background:url(x)')).toThrow()
    expect(assertOAuthConfig({ clientId: 'a', clientSecret: 'b' })).toEqual({ clientId: 'a', clientSecret: 'b' })
    expect(() => assertOAuthConfig({ clientId: '', clientSecret: 'b' })).toThrow()
  })

  it('caps audio length', () => {
    expect(assertAudio(new Float32Array(16000)).length).toBe(16000)
    expect(() => assertAudio(new Float32Array(16000 * 61))).toThrow(/too long/)
    expect(() => assertAudio('nope')).toThrow()
  })
})
