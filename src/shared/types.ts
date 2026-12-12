export type AppMode = 'demo' | 'gmail'

export type SortOrder = 'largest' | 'newest' | 'oldest'

export type ClusterMode = 'strict' | 'sender' | 'brand' | 'smart'

export type StackGroupKind = 'thread' | 'strict' | 'brand' | 'smart' | 'sender' | 'custom' | 'single'

export type FilterAgePreset = 'any' | 'newer_30d' | 'older_1y' | 'older_3y' | 'older_5y' | 'before_year'

export interface EmailFilterCriteria {
  /** Keywords to match across subject, snippet, and sender (comma = OR, spaces = AND) */
  query: string
  /** Keywords to exclude (comma-separated OR) */
  excludeQuery: string
  /** Sender name/email/domain filter (comma-separated OR) */
  fromQuery: string
  fromMode: 'include' | 'exclude'
  /** '' = any, '__NONE__' = no user labels, or a specific label ID */
  labelId: string
  labelMode: 'include' | 'exclude'
  attachments: 'any' | 'with' | 'without'
  age: FilterAgePreset
  beforeYear?: number
  unreadOnly: boolean
  /** True = combine all matching emails into 1 Custom Stack; false = filter normal stacks */
  combineIntoSingleStack: boolean
}

export interface FolderLabel {
  id: string
  name: string
  color: string
  type: 'user' | 'system'
  /** Count of emails moved here during this session or total known count */
  messageCount?: number
  /** Optional rail placement: 'left' | 'right' */
  side?: 'left' | 'right'
}

export interface EmailAttachment {
  filename: string
  mimeType: string
  sizeBytes: number
}

export interface EmailMessage {
  id: string
  threadId: string
  fromName: string
  fromEmail: string
  subject: string
  snippet: string
  /** Optional full plain-text body preview loaded on demand (or pre-populated in demo) */
  bodyPreview?: string
  dateIso: string
  timestamp: number
  /** Gmail label IDs currently on this message (includes 'INBOX' while in inbox) */
  labelIds: string[]
  isUnread: boolean
  hasAttachments: boolean
  /** Detailed attachment list when available (undefined if cached prior to attachment sync) */
  attachments?: EmailAttachment[]
  /** If true, this email was manually pulled out of a stack as an outlier */
  isStandalone?: boolean
  /** Normalized cluster signature used for grouping */
  clusterKey?: string
}

export interface StackSenderSummary {
  fromEmail: string
  fromName: string
  count: number
}

export interface EmailStack {
  id: string
  clusterKey: string
  /** High-level grouping strategy that produced this stack */
  groupKind?: StackGroupKind
  /** Human-readable group title for Smart/Brand stacks (e.g. "Shipping & Delivery", "Amazon · Promos") */
  groupBadgeLabel?: string
  /** Per-sender counts when a stack spans multiple senders (e.g. Smart cross-vendor buckets) */
  senderBreakdown?: StackSenderSummary[]
  /** True when all emails in this stack belong to a single Gmail conversation thread */
  isThread?: boolean
  /** Distinct participant display names when this stack is a multi-message thread */
  participants?: string[]
  /** Whether this stack was expanded to all emails from the same sender */
  isSenderExpanded?: boolean
  fromName: string
  fromEmail: string
  /** Representative subject pattern shown on top of the stack */
  displaySubject: string
  emails: EmailMessage[]
  newestTimestamp: number
  oldestTimestamp: number
  /** Union of non-system labels currently present on emails in this stack */
  existingLabelIds: string[]
}

export type TriageActionType = 'move' | 'trash' | 'archive' | 'skip'

export interface TriageRequest {
  emailIds: string[]
  action: TriageActionType
  /** Required when action === 'move' */
  targetLabelId?: string
  targetLabelName?: string
}

export interface UndoEntry {
  id: string
  createdAt: number
  action: TriageActionType
  emailIds: string[]
  /** Snapshot of labelIds before action, keyed by emailId, so undo restores exact state */
  previousLabels: Record<string, string[]>
  targetLabelId?: string
  targetLabelName?: string
  summary: string
}

export interface SyncStatus {
  mode: AppMode
  connected: boolean
  accountEmail?: string
  state: 'idle' | 'syncing' | 'error'
  /** Current sync stage so the UI can distinguish checking IDs vs downloading new mail */
  phase?: 'idle' | 'listing' | 'downloading' | 'flushing'
  /** True when running a fast historyId incremental check instead of full baseline sync */
  isIncremental?: boolean
  /** Total inbox messages discovered during sync */
  totalInbox: number
  /** Messages downloaded into local cache so far */
  syncedCount: number
  /** Number of new/uncached messages to download in the current sync pass */
  newTotal?: number
  /** Number of new/uncached messages downloaded so far in the current sync pass */
  newFetched?: number
  /** Live download throughput during bulk sync (emails/sec) */
  emailsPerSec?: number
  /** Pending mutations waiting to push back to Gmail */
  pendingMutations: number
  lastSyncedAt?: number
  errorMessage?: string
  /** True when Google OAuth refresh token has expired or been revoked and interactive re-sign-in is required */
  needsReauth?: boolean
  /** True when a Gmail account is already signed in (used in Demo mode to show a 1-click Back to Gmail toggle) */
  gmailConnected?: boolean
}

export type WhisperState =
  | { status: 'idle' }
  | { status: 'downloading'; progress: number; file?: string }
  | { status: 'loading' }
  | { status: 'ready'; model: string }
  | { status: 'error'; message: string }

export interface VoiceMatchResult {
  rawTranscript: string
  normalizedTranscript: string
  matched: boolean
  confidence: number
  kind:
    | 'folder'
    | 'create_folder'
    | 'trash'
    | 'archive'
    | 'skip'
    | 'undo'
    | 'next'
    | 'previous'
    | 'eject'
    | 'none'
  folderId?: string
  folderName?: string
  newFolderName?: string
}

export interface OAuthClientConfig {
  clientId: string
  clientSecret: string
}

export interface AppSnapshot {
  mode: AppMode
  emails: EmailMessage[]
  folders: FolderLabel[]
  /** All known labels including non-rail/existing tags for display */
  allLabels: FolderLabel[]
  undoStack: UndoEntry[]
  syncStatus: SyncStatus
  totalInitialInboxCount: number
  processedCount: number
}

export interface PostalBridge {
  getSnapshot: () => Promise<AppSnapshot>
  setMode: (mode: AppMode) => Promise<AppSnapshot>
  resetDemo: () => Promise<AppSnapshot>
  applyTriage: (req: TriageRequest) => Promise<AppSnapshot>
  undoLast: () => Promise<{ snapshot: AppSnapshot; undone?: UndoEntry }>
  createFolder: (name: string, color?: string) => Promise<{ folder: FolderLabel; snapshot: AppSnapshot }>
  fetchEmailBody: (emailId: string) => Promise<string>
  fetchEmailAttachments: (emailId: string) => Promise<EmailAttachment[]>

  // Gmail OAuth & sync
  getOAuthConfig: () => Promise<{ hasConfig: boolean; clientId?: string }>
  saveOAuthConfig: (config: OAuthClientConfig) => Promise<{ ok: boolean }>
  importOAuthJson: () => Promise<{ ok: boolean; clientId?: string; error?: string }>
  connectGmail: () => Promise<{ ok: boolean; accountEmail?: string; error?: string }>
  disconnectGmail: () => Promise<AppSnapshot>
  /** Disconnects (if needed) and deletes the stored OAuth client ID/secret. */
  forgetCredentials: () => Promise<{ ok: boolean }>
  triggerSync: (forceFull?: boolean) => Promise<void>

  // Offline Whisper voice engine
  getWhisperStatus: () => Promise<WhisperState>
  initWhisper: () => Promise<WhisperState>
  transcribeAudio: (pcm16k: Float32Array, folderHints: string[]) => Promise<{ text: string; durationMs: number }>

  // Subscriptions from main -> renderer
  onSyncStatus: (cb: (status: SyncStatus) => void) => () => void
  onSnapshotUpdated: (cb: (snapshot: AppSnapshot) => void) => () => void
  onWhisperStatus: (cb: (state: WhisperState) => void) => () => void
}
