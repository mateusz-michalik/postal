import { ipcMain, type IpcMainInvokeEvent, type WebContents } from 'electron'
import type { AppMode, OAuthClientConfig, TriageActionType, TriageRequest } from '@shared/types'

/**
 * IPC hardening: every privileged channel goes through `handle()`, which rejects calls
 * that don't come from the main frame of Postal's own window showing Postal's own page.
 * Payloads are validated in main, never trusted from the renderer.
 */

export class IpcValidationError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'IpcValidationError'
  }
}

export interface IpcGuardOptions {
  getMainWebContents: () => WebContents | null
  isAppUrl: (url: string | undefined | null) => boolean
}

let guardOptions: IpcGuardOptions | null = null

export function configureIpcGuard(options: IpcGuardOptions): void {
  guardOptions = options
}

export function isTrustedSender(event: IpcMainInvokeEvent, options: IpcGuardOptions): boolean {
  const main = options.getMainWebContents()
  if (!main || main.isDestroyed()) return false
  if (event.sender.id !== main.id) return false
  const frame = event.senderFrame
  if (!frame) return false
  if (frame !== event.sender.mainFrame) return false
  return options.isAppUrl(frame.url)
}

export function handle<Args extends unknown[], R>(
  channel: string,
  listener: (event: IpcMainInvokeEvent, ...args: Args) => R | Promise<R>
): void {
  ipcMain.handle(channel, (event, ...args) => {
    if (!guardOptions || !isTrustedSender(event, guardOptions)) {
      throw new IpcValidationError(`Blocked IPC call to ${channel} from an untrusted sender`)
    }
    return listener(event, ...(args as Args))
  })
}

// ---- Payload validators ----------------------------------------------------------

// Large enough for a Filter Bar "1 Stack" sweep of a 30k+ inbox; GmailClient.batchModify
// chunks requests into batches of 1,000 and the store chunks its SQL IN() lists.
const MAX_IDS_PER_REQUEST = 50_000
const MAX_ID_LENGTH = 128
const MAX_LABEL_NAME_LENGTH = 225 // Gmail's label name limit
const MAX_AUDIO_SAMPLES = 16_000 * 60 // 60s of 16 kHz mono
const ID_PATTERN = /^[A-Za-z0-9_.:-]+$/
const GMAIL_MESSAGE_ID_PATTERN = /^[0-9a-f]{1,32}$/i
const HEX_COLOR_PATTERN = /^#[0-9a-f]{6}$/i
const TRIAGE_ACTIONS: readonly TriageActionType[] = ['move', 'trash', 'archive', 'skip']
const APP_MODES: readonly AppMode[] = ['demo', 'gmail']

function fail(message: string): never {
  throw new IpcValidationError(message)
}

export function assertAppMode(value: unknown): AppMode {
  if (typeof value !== 'string' || !APP_MODES.includes(value as AppMode)) fail('Invalid mode')
  return value as AppMode
}

export function assertId(value: unknown, what = 'id'): string {
  if (typeof value !== 'string' || value.length === 0 || value.length > MAX_ID_LENGTH) {
    fail(`Invalid ${what}`)
  }
  if (!ID_PATTERN.test(value)) fail(`Invalid ${what}`)
  return value
}

export function assertMessageId(value: unknown, mode: AppMode): string {
  const id = assertId(value, 'message id')
  if (mode === 'gmail' && !GMAIL_MESSAGE_ID_PATTERN.test(id)) fail('Invalid message id')
  return id
}

export function assertTriageRequest(
  value: unknown,
  mode: AppMode,
  knownLabelIds: ReadonlySet<string>
): TriageRequest {
  if (!value || typeof value !== 'object') fail('Invalid triage request')
  const req = value as Record<string, unknown>

  if (typeof req.action !== 'string' || !TRIAGE_ACTIONS.includes(req.action as TriageActionType)) {
    fail('Invalid triage action')
  }
  const action = req.action as TriageActionType

  if (!Array.isArray(req.emailIds) || req.emailIds.length > MAX_IDS_PER_REQUEST) {
    fail('Invalid email id list')
  }
  const emailIds = req.emailIds.map((id) => assertMessageId(id, mode))

  let targetLabelId: string | undefined
  if (action === 'move') {
    targetLabelId = assertId(req.targetLabelId, 'label id')
    if (!knownLabelIds.has(targetLabelId)) fail('Unknown target label')
  }

  let targetLabelName: string | undefined
  if (req.targetLabelName !== undefined) {
    if (typeof req.targetLabelName !== 'string' || req.targetLabelName.length > MAX_LABEL_NAME_LENGTH) {
      fail('Invalid label name')
    }
    targetLabelName = req.targetLabelName
  }

  return { action, emailIds, targetLabelId, targetLabelName }
}

export function assertFolderName(value: unknown): string {
  if (typeof value !== 'string') fail('Invalid folder name')
  const trimmed = value.trim()
  if (!trimmed) fail('Folder name cannot be empty')
  if (trimmed.length > MAX_LABEL_NAME_LENGTH) fail('Folder name is too long')
  return trimmed
}

export function assertOptionalColor(value: unknown): string | undefined {
  if (value === undefined || value === null || value === '') return undefined
  if (typeof value !== 'string' || !HEX_COLOR_PATTERN.test(value)) fail('Invalid color')
  return value
}

export function assertOAuthConfig(value: unknown): OAuthClientConfig {
  if (!value || typeof value !== 'object') fail('Invalid OAuth config')
  const cfg = value as Record<string, unknown>
  const ok = (s: unknown): s is string => typeof s === 'string' && s.trim().length > 0 && s.length <= 512
  if (!ok(cfg.clientId) || !ok(cfg.clientSecret)) fail('Invalid OAuth client ID or secret')
  return { clientId: cfg.clientId, clientSecret: cfg.clientSecret }
}

export function assertAudio(value: unknown): Float32Array {
  let pcm: Float32Array
  if (value instanceof Float32Array) {
    pcm = value
  } else if (value instanceof Uint8Array) {
    pcm = new Float32Array(value.buffer, value.byteOffset, Math.floor(value.byteLength / 4))
  } else if (Array.isArray(value) && value.every((n) => typeof n === 'number')) {
    if (value.length > MAX_AUDIO_SAMPLES) fail('Audio clip is too long')
    pcm = Float32Array.from(value)
  } else {
    fail('Invalid audio payload')
  }
  if (pcm.length > MAX_AUDIO_SAMPLES) fail('Audio clip is too long')
  return pcm
}
