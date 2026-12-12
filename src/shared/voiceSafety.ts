/**
 * Voice-triggered trash is the one irreversible-feeling action a misheard word can fire.
 * Stacks larger than VOICE_TRASH_CONFIRM_THRESHOLD need the trash command spoken twice,
 * on the same stack, within VOICE_TRASH_CONFIRM_WINDOW_MS.
 */
export const VOICE_TRASH_CONFIRM_THRESHOLD = 10
export const VOICE_TRASH_CONFIRM_WINDOW_MS = 6000

export interface PendingVoiceTrash {
  stackId: string
  expiresAt: number
}

export type VoiceTrashDecision =
  | { action: 'execute'; pending: null }
  | { action: 'arm'; pending: PendingVoiceTrash }

export function decideVoiceTrash(
  pending: PendingVoiceTrash | null,
  stackId: string,
  stackSize: number,
  now: number
): VoiceTrashDecision {
  if (stackSize <= VOICE_TRASH_CONFIRM_THRESHOLD) {
    return { action: 'execute', pending: null }
  }
  if (pending && pending.stackId === stackId && now <= pending.expiresAt) {
    return { action: 'execute', pending: null }
  }
  return { action: 'arm', pending: { stackId, expiresAt: now + VOICE_TRASH_CONFIRM_WINDOW_MS } }
}
