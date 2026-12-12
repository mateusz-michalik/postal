import fs from 'fs'
import path from 'path'
import crypto from 'crypto'
import {
  app,
  BrowserWindow,
  dialog,
  nativeImage,
  safeStorage,
  session,
  systemPreferences
} from 'electron'
import {
  APP_INDEX_URL,
  registerAppProtocol,
  registerAppSchemePrivileges
} from './appProtocol'
import { createDemoEmails, createDemoFolders, FOLDER_COLOR_PALETTE } from '@shared/demoData'
import type {
  AppMode,
  AppSnapshot,
  EmailMessage,
  FolderLabel,
  SyncStatus,
  TriageRequest,
  UndoEntry,
  WhisperState
} from '@shared/types'
import { LocalStore } from './store'
import { GmailAuthManager } from './gmail/auth'
import { GmailSyncEngine } from './gmail/syncEngine'
import { LocalWhisperTranscriber } from './whisper/transcriber'
import { MAX_UNDO, parseUndoStack, trimUndoForPersistence } from './undoPersistence'
import { CacheDecryptError, createAesGcmCodec, loadOrCreateCacheKey } from './cacheCrypto'
import {
  assertAppMode,
  assertAudio,
  assertFolderName,
  assertMessageId,
  assertOAuthConfig,
  assertOptionalColor,
  assertTriageRequest,
  configureIpcGuard,
  handle,
  IpcValidationError
} from './ipcGuard'

let mainWindow: BrowserWindow | null = null
let store: LocalStore
let auth: GmailAuthManager
let syncEngine: GmailSyncEngine
let whisper: LocalWhisperTranscriber

let currentMode: AppMode = 'demo'

// In-memory demo state
let demoEmails: EmailMessage[] = []
let demoFolders: FolderLabel[] = []
let demoAllLabels: FolderLabel[] = []
let demoInitialCount = 0
let demoProcessedCount = 0
let demoUndoStack: UndoEntry[] = []

// Email bodies are kept in memory only (small LRU), never written to the disk cache.
const BODY_CACHE_MAX = 100
const bodyCache = new Map<string, string>()
function rememberBody(id: string, body: string): void {
  bodyCache.delete(id)
  bodyCache.set(id, body)
  while (bodyCache.size > BODY_CACHE_MAX) {
    const oldest = bodyCache.keys().next().value
    if (oldest === undefined) break
    bodyCache.delete(oldest)
  }
}

// Gmail session undo stack & counters
let gmailUndoStack: UndoEntry[] = []
const KV_GMAIL_UNDO = 'gmail_undo_stack'

// The Gmail undo history survives restarts (Gmail keeps trashed mail ~30 days), so an
// accidental trash can still be reversed after quitting. Demo undo stays in memory.
function saveGmailUndo(): void {
  if (gmailUndoStack.length === 0) store.deleteKv(KV_GMAIL_UNDO)
  else store.setKv(KV_GMAIL_UNDO, JSON.stringify(trimUndoForPersistence(gmailUndoStack)))
}

function loadGmailUndo(): UndoEntry[] {
  return parseUndoStack(store.getKv(KV_GMAIL_UNDO))
}
let gmailProcessedCount = 0

function initDemoState(): void {
  demoEmails = createDemoEmails()
  const { railFolders, allLabels } = createDemoFolders()
  demoFolders = railFolders
  demoAllLabels = allLabels
  demoInitialCount = demoEmails.length
  demoProcessedCount = 0
  demoUndoStack = []
}

function sendToRenderer(channel: string, payload: unknown): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(channel, payload)
  }
}

function getDemoSyncStatus(): SyncStatus {
  const remaining = demoEmails.filter((e) => e.labelIds.includes('INBOX')).length
  return {
    mode: 'demo',
    connected: true,
    accountEmail: 'demo@postal.local',
    state: 'idle',
    totalInbox: remaining,
    syncedCount: remaining,
    pendingMutations: 0,
    lastSyncedAt: Date.now(),
    gmailConnected: auth.isSignedIn()
  }
}

function buildSnapshot(): AppSnapshot {
  if (currentMode === 'demo') {
    return {
      mode: 'demo',
      emails: demoEmails.filter((e) => e.labelIds.includes('INBOX')),
      folders: demoFolders,
      allLabels: demoAllLabels,
      undoStack: demoUndoStack,
      syncStatus: getDemoSyncStatus(),
      totalInitialInboxCount: demoInitialCount,
      processedCount: demoProcessedCount
    }
  }

  const inboxEmails = store.getAllInboxEmails()
  const allLabels = store.getLabels()
  const folders = allLabels.filter((l) => l.type === 'user')
  const initialStored = Number(store.getKv('gmail_initial_inbox_count') || 0)
  const totalInitialInboxCount = Math.max(initialStored, inboxEmails.length + gmailProcessedCount)

  return {
    mode: 'gmail',
    emails: inboxEmails,
    folders,
    allLabels,
    undoStack: gmailUndoStack,
    syncStatus: syncEngine.getStatus(),
    totalInitialInboxCount,
    processedCount: gmailProcessedCount
  }
}

function applyTriageDemo(req: TriageRequest): AppSnapshot {
  const targetSet = new Set(req.emailIds)
  const affected = demoEmails.filter((e) => targetSet.has(e.id) && e.labelIds.includes('INBOX'))
  if (affected.length === 0) return buildSnapshot()

  const previousLabels: Record<string, string[]> = {}
  for (const msg of affected) {
    previousLabels[msg.id] = [...msg.labelIds]
    const nextLabels = new Set(msg.labelIds)
    nextLabels.delete('INBOX')

    if (req.action === 'move' && req.targetLabelId) {
      nextLabels.add(req.targetLabelId)
    } else if (req.action === 'trash') {
      nextLabels.add('TRASH')
    }
    msg.labelIds = Array.from(nextLabels)
  }

  if (req.action === 'move' && req.targetLabelId) {
    const folder = demoFolders.find((f) => f.id === req.targetLabelId)
    if (folder) folder.messageCount = (folder.messageCount || 0) + affected.length
  }

  demoProcessedCount += affected.length

  const countLabel = affected.length === 1 ? '1 email' : `${affected.length} emails`
  const summary =
    req.action === 'move'
      ? `Moved ${countLabel} → ${req.targetLabelName || 'Folder'}`
      : req.action === 'trash'
        ? `Moved ${countLabel} to Trash`
        : `Archived ${countLabel}`

  demoUndoStack.unshift({
    id: crypto.randomUUID(),
    createdAt: Date.now(),
    action: req.action,
    emailIds: affected.map((e) => e.id),
    previousLabels,
    targetLabelId: req.targetLabelId,
    targetLabelName: req.targetLabelName,
    summary
  })
  if (demoUndoStack.length > 50) demoUndoStack.length = 50

  return buildSnapshot()
}

function undoDemo(): { snapshot: AppSnapshot; undone?: UndoEntry } {
  const entry = demoUndoStack.shift()
  if (!entry) return { snapshot: buildSnapshot() }

  for (const id of entry.emailIds) {
    const msg = demoEmails.find((e) => e.id === id)
    if (msg && entry.previousLabels[id]) {
      msg.labelIds = [...entry.previousLabels[id]]
    }
  }

  if (entry.action === 'move' && entry.targetLabelId) {
    const folder = demoFolders.find((f) => f.id === entry.targetLabelId)
    if (folder) {
      folder.messageCount = Math.max(0, (folder.messageCount || 0) - entry.emailIds.length)
    }
  }

  demoProcessedCount = Math.max(0, demoProcessedCount - entry.emailIds.length)
  return { snapshot: buildSnapshot(), undone: entry }
}

function applyTriageGmail(req: TriageRequest): AppSnapshot {
  const affected = store.getEmailsByIds(req.emailIds).filter((e) => e.labelIds.includes('INBOX'))
  if (affected.length === 0) return buildSnapshot()

  const previousLabels: Record<string, string[]> = {}
  const affectedIds: string[] = []

  for (const msg of affected) {
    previousLabels[msg.id] = [...msg.labelIds]
    affectedIds.push(msg.id)

    const nextLabels = new Set(msg.labelIds)
    nextLabels.delete('INBOX')
    if (req.action === 'move' && req.targetLabelId) {
      nextLabels.add(req.targetLabelId)
    } else if (req.action === 'trash') {
      nextLabels.add('TRASH')
    }
    store.updateEmailLabels(msg.id, Array.from(nextLabels))
  }

  if (req.action === 'move' && req.targetLabelId) {
    store.incrementLabelCount(req.targetLabelId, affectedIds.length)
    store.enqueueMutation({
      action: 'move',
      emailIds: affectedIds,
      addLabelIds: [req.targetLabelId],
      removeLabelIds: ['INBOX']
    })
  } else if (req.action === 'trash') {
    store.enqueueMutation({
      action: 'trash',
      emailIds: affectedIds,
      addLabelIds: [],
      removeLabelIds: ['INBOX']
    })
  } else if (req.action === 'archive') {
    store.enqueueMutation({
      action: 'archive',
      emailIds: affectedIds,
      addLabelIds: [],
      removeLabelIds: ['INBOX']
    })
  }

  gmailProcessedCount += affectedIds.length

  const countLabel = affectedIds.length === 1 ? '1 email' : `${affectedIds.length} emails`
  const summary =
    req.action === 'move'
      ? `Moved ${countLabel} → ${req.targetLabelName || 'Folder'}`
      : req.action === 'trash'
        ? `Moved ${countLabel} to Trash`
        : `Archived ${countLabel}`

  gmailUndoStack.unshift({
    id: crypto.randomUUID(),
    createdAt: Date.now(),
    action: req.action,
    emailIds: affectedIds,
    previousLabels,
    targetLabelId: req.targetLabelId,
    targetLabelName: req.targetLabelName,
    summary
  })
  if (gmailUndoStack.length > MAX_UNDO) gmailUndoStack.length = MAX_UNDO
  saveGmailUndo()

  void syncEngine.flushMutationQueue()
  return buildSnapshot()
}

function undoGmail(): { snapshot: AppSnapshot; undone?: UndoEntry } {
  const entry = gmailUndoStack.shift()
  if (!entry) return { snapshot: buildSnapshot() }
  saveGmailUndo()

  // Restore local cache immediately
  for (const id of entry.emailIds) {
    if (entry.previousLabels[id]) {
      store.updateEmailLabels(id, [...entry.previousLabels[id]])
    }
  }

  if (entry.action === 'move' && entry.targetLabelId) {
    store.incrementLabelCount(entry.targetLabelId, -entry.emailIds.length)
    // Only remove targetLabelId from messages that did not originally have it
    const toRemoveTarget = entry.emailIds.filter(
      (id) => !entry.previousLabels[id]?.includes(entry.targetLabelId!)
    )
    const keepTarget = entry.emailIds.filter(
      (id) => entry.previousLabels[id]?.includes(entry.targetLabelId!)
    )

    if (toRemoveTarget.length > 0) {
      store.enqueueMutation({
        action: 'restore_labels',
        emailIds: toRemoveTarget,
        addLabelIds: ['INBOX'],
        removeLabelIds: [entry.targetLabelId]
      })
    }
    if (keepTarget.length > 0) {
      store.enqueueMutation({
        action: 'restore_labels',
        emailIds: keepTarget,
        addLabelIds: ['INBOX'],
        removeLabelIds: []
      })
    }
  } else if (entry.action === 'trash') {
    store.enqueueMutation({
      action: 'untrash',
      emailIds: entry.emailIds,
      addLabelIds: ['INBOX'],
      removeLabelIds: []
    })
  } else if (entry.action === 'archive') {
    store.enqueueMutation({
      action: 'restore_labels',
      emailIds: entry.emailIds,
      addLabelIds: ['INBOX'],
      removeLabelIds: []
    })
  }

  gmailProcessedCount = Math.max(0, gmailProcessedCount - entry.emailIds.length)
  void syncEngine.flushMutationQueue()
  return { snapshot: buildSnapshot(), undone: entry }
}

/**
 * Opens the local cache encrypted at rest. If an existing cache or its key can't be
 * decrypted (e.g. the OS user profile or credential store changed), the unreadable files
 * are moved aside and a fresh cache is started; the user simply re-syncs / re-signs in.
 */
async function openEncryptedStore(userDataDir: string): Promise<LocalStore> {
  const keyPath = path.join(userDataDir, 'postal-cache.key')
  const quarantine = (file: string): void => {
    if (fs.existsSync(file)) fs.renameSync(file, `${file}.unreadable-${Date.now()}`)
  }

  let key: Buffer | null
  try {
    key = await loadOrCreateCacheKey(keyPath, safeStorage)
  } catch (err) {
    if (!(err instanceof CacheDecryptError)) throw err
    console.warn('Postal cache key unreadable; starting a fresh cache:', err.message)
    quarantine(keyPath)
    quarantine(path.join(userDataDir, 'postal-cache.sqlite'))
    key = await loadOrCreateCacheKey(keyPath, safeStorage)
  }

  const codec = key ? createAesGcmCodec(key) : null
  let s = new LocalStore(userDataDir, codec)
  try {
    await s.init()
  } catch (err) {
    if (!(err instanceof CacheDecryptError)) throw err
    console.warn('Postal cache unreadable; starting a fresh cache:', err.message)
    quarantine(s.path)
    s = new LocalStore(userDataDir, codec)
    await s.init()
  }
  return s
}

async function disconnectGmail(): Promise<void> {
  currentMode = 'demo'
  gmailUndoStack = []
  store.deleteKv(KV_GMAIL_UNDO)
  gmailProcessedCount = 0
  bodyCache.clear()
  store.deleteKv('gmail_history_id')
  store.deleteKv('gmail_full_sync_complete')
  store.deleteKv('gmail_last_synced_at')
  store.deleteKv('gmail_initial_inbox_count')
  store.clearMailData()
  await auth.disconnect() // wipes tokens locally, then revokes with Google
}

function registerIpcHandlers(): void {
  handle('postal:getSnapshot', () => buildSnapshot())

  handle('postal:setMode', (_event, rawMode: unknown) => {
    const mode = assertAppMode(rawMode)
    currentMode = mode
    if (mode === 'gmail' && auth.isSignedIn()) {
      void syncEngine.syncInbox()
    }
    return buildSnapshot()
  })

  handle('postal:resetDemo', () => {
    initDemoState()
    return buildSnapshot()
  })

  handle('postal:applyTriage', (_event, rawReq: unknown) => {
    const knownLabelIds = new Set(
      currentMode === 'demo'
        ? [...demoFolders, ...demoAllLabels].map((l) => l.id)
        : store.getLabels().map((l) => l.id)
    )
    const req: TriageRequest = assertTriageRequest(rawReq, currentMode, knownLabelIds)
    if (req.action === 'skip') return buildSnapshot()
    return currentMode === 'demo' ? applyTriageDemo(req) : applyTriageGmail(req)
  })

  handle('postal:undoLast', () => {
    return currentMode === 'demo' ? undoDemo() : undoGmail()
  })

  handle('postal:createFolder', async (_event, rawName: unknown, rawColor?: unknown) => {
    const trimmed = assertFolderName(rawName)
    const color = assertOptionalColor(rawColor)

    if (currentMode === 'demo') {
      const existing = demoFolders.find((f) => f.name.toLowerCase() === trimmed.toLowerCase())
      if (existing) return { folder: existing, snapshot: buildSnapshot() }

      const leftCount = demoFolders.filter((f) => f.side === 'left').length
      const rightCount = demoFolders.filter((f) => f.side === 'right').length
      const folder: FolderLabel = {
        id: `lbl_${trimmed.toLowerCase().replace(/[^a-z0-9]+/g, '_')}_${Date.now()}`,
        name: trimmed,
        color: color || FOLDER_COLOR_PALETTE[demoFolders.length % FOLDER_COLOR_PALETTE.length],
        type: 'user',
        messageCount: 0,
        side: leftCount <= rightCount ? 'left' : 'right'
      }
      demoFolders.push(folder)
      demoAllLabels.push(folder)
      return { folder, snapshot: buildSnapshot() }
    }

    const existingLabels = store.getLabels()
    const match = existingLabels.find((l) => l.name.toLowerCase() === trimmed.toLowerCase())
    if (match) return { folder: match, snapshot: buildSnapshot() }

    const created = await syncEngine.getClient().createLabel(trimmed, color)
    const leftCount = existingLabels.filter((f) => f.side === 'left').length
    const rightCount = existingLabels.filter((f) => f.side === 'right').length
    created.side = leftCount <= rightCount ? 'left' : 'right'
    store.upsertLabels([created])
    return { folder: created, snapshot: buildSnapshot() }
  })

  handle('postal:fetchEmailBody', async (_event, rawId: unknown) => {
    const emailId = assertMessageId(rawId, currentMode)
    if (currentMode === 'demo') {
      const msg = demoEmails.find((e) => e.id === emailId)
      return msg?.bodyPreview || msg?.snippet || ''
    }

    const cached = store.getEmailsByIds([emailId])[0]
    // Only fetch messages Postal already knows about (inbox cache), not arbitrary mailbox IDs.
    if (!cached) throw new IpcValidationError('Unknown message')
    const inMemory = bodyCache.get(emailId)
    if (inMemory !== undefined) return inMemory
    const body = await syncEngine.getClient().fetchMessageBody(emailId)
    rememberBody(emailId, body)
    return body
  })

  handle('postal:fetchEmailAttachments', async (_event, rawId: unknown) => {
    const emailId = assertMessageId(rawId, currentMode)
    if (currentMode === 'demo') {
      const msg = demoEmails.find((e) => e.id === emailId)
      return msg?.attachments ?? []
    }

    const cached = store.getEmailsByIds([emailId])[0]
    if (!cached) throw new IpcValidationError('Unknown message')
    if (cached.attachments !== undefined) return cached.attachments
    const attachments = await syncEngine.getClient().fetchMessageAttachments(emailId)
    store.updateEmailAttachments(emailId, attachments)
    return attachments
  })

  // Gmail OAuth & Sync
  handle('postal:getOAuthConfig', () => {
    const cfg = auth.getOAuthConfig()
    return { hasConfig: Boolean(cfg?.clientId && cfg?.clientSecret), clientId: cfg?.clientId }
  })

  handle('postal:saveOAuthConfig', async (_event, rawConfig: unknown) => {
    try {
      await auth.saveOAuthConfig(assertOAuthConfig(rawConfig))
      return { ok: true }
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) }
    }
  })

  handle('postal:importOAuthJson', async () => {
    const result = await dialog.showOpenDialog({
      title: 'Select Google OAuth credentials.json',
      properties: ['openFile'],
      filters: [{ name: 'JSON Files', extensions: ['json'] }]
    })
    if (result.canceled || result.filePaths.length === 0) {
      return { ok: false }
    }
    try {
      const raw = fs.readFileSync(result.filePaths[0], 'utf-8')
      const config = auth.parseCredentialsJson(raw)
      await auth.saveOAuthConfig(config)
      return { ok: true, clientId: config.clientId }
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) }
    }
  })

  handle('postal:connectGmail', async () => {
    try {
      const prevEmail = auth.getAccountEmail()
      const { accountEmail } = await auth.signIn()
      if (prevEmail && prevEmail.toLowerCase() !== accountEmail.toLowerCase()) {
        // Switching to a different Gmail account: clear previous account's local cache
        store.clearMailData()
        store.deleteKv('gmail_history_id')
        store.deleteKv('gmail_full_sync_complete')
        store.deleteKv('gmail_last_synced_at')
        store.deleteKv('gmail_initial_inbox_count')
        gmailUndoStack = []
        store.deleteKv(KV_GMAIL_UNDO)
        gmailProcessedCount = 0
      }
      currentMode = 'gmail'
      syncEngine.clearAuthError()
      void syncEngine.syncInbox()
      sendToRenderer('postal:snapshotUpdated', buildSnapshot())
      return { ok: true, accountEmail }
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) }
    }
  })

  handle('postal:forgetCredentials', async () => {
    if (auth.isSignedIn()) await disconnectGmail()
    auth.forgetCredentials()
    return { ok: true }
  })

  handle('postal:disconnectGmail', async () => {
    await disconnectGmail()
    return buildSnapshot()
  })

  handle('postal:triggerSync', async (_event, forceFull?: unknown) => {
    if (currentMode === 'gmail' && auth.isSignedIn()) {
      await syncEngine.syncInbox(Boolean(forceFull))
    }
  })

  // Local Offline Whisper
  handle('postal:getWhisperStatus', () => whisper.getState())

  handle('postal:initWhisper', async () => {
    if (process.platform === 'darwin') {
      const micStatus = systemPreferences.getMediaAccessStatus('microphone')
      if (micStatus === 'not-determined') {
        await systemPreferences.askForMediaAccess('microphone')
      }
    }
    return whisper.init()
  })

  handle(
    'postal:transcribeAudio',
    async (_event, audioData: unknown) => {
      return whisper.transcribe(assertAudio(audioData))
    }
  )
}

function resolveAppIconPath(): string | undefined {
  const candidates = [
    path.join(__dirname, '../../build/icon.png'),
    path.join(process.resourcesPath, 'icon.png'),
    path.join(app.getAppPath(), 'build/icon.png')
  ]
  return candidates.find((p) => fs.existsSync(p))
}

// The dev-server URL is only honored for unpackaged (development) runs, so a packaged
// build can't be pointed at arbitrary remote content via the environment.
const DEV_RENDERER_URL = !app.isPackaged ? process.env.ELECTRON_RENDERER_URL : undefined
const RENDERER_DIR = path.join(__dirname, '../renderer')

registerAppSchemePrivileges()

/** True only for Postal's own renderer page (ignoring hash/query). */
function isAppUrl(rawUrl: string | undefined | null): boolean {
  if (!rawUrl) return false
  try {
    const url = new URL(rawUrl)
    if (DEV_RENDERER_URL) {
      return url.origin === new URL(DEV_RENDERER_URL).origin
    }
    url.hash = ''
    url.search = ''
    return url.href === APP_INDEX_URL
  } catch {
    return false
  }
}

function hardenWebContents(): void {
  app.on('web-contents-created', (_event, contents) => {
    // Never navigate the app window away from Postal (e.g. a dropped file or link).
    contents.on('will-navigate', (event, url) => {
      if (!isAppUrl(url)) event.preventDefault()
    })
    contents.on('will-redirect', (event, url) => {
      if (!isAppUrl(url)) event.preventDefault()
    })
    // No popups / new windows, no <webview> tags.
    contents.setWindowOpenHandler(() => ({ action: 'deny' }))
    contents.on('will-attach-webview', (event) => event.preventDefault())
  })
}

function hardenPermissions(): void {
  const isMainRenderer = (wc: Electron.WebContents | null): boolean =>
    Boolean(
      wc &&
        mainWindow &&
        !mainWindow.isDestroyed() &&
        wc.id === mainWindow.webContents.id &&
        isAppUrl(wc.getURL())
    )

  // Microphone only (for offline Whisper), only for Postal's own window. No camera,
  // screen capture, notifications, geolocation, etc.
  session.defaultSession.setPermissionRequestHandler((webContents, permission, callback, details) => {
    const mediaTypes = 'mediaTypes' in details ? (details.mediaTypes ?? []) : []
    const audioOnly = mediaTypes.length > 0 && mediaTypes.every((t) => t === 'audio')
    callback(permission === 'media' && audioOnly && isMainRenderer(webContents))
  })
  session.defaultSession.setPermissionCheckHandler((webContents, permission, _origin, details) => {
    if (permission !== 'media' || !isMainRenderer(webContents)) return false
    // Device enumeration may report 'unknown'; never allow video.
    return details.mediaType !== 'video'
  })
}

function createWindow(): void {
  const iconPath = resolveAppIconPath()
  mainWindow = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 1040,
    minHeight: 700,
    title: 'Postal',
    icon: iconPath,
    backgroundColor: '#141416',
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    trafficLightPosition: { x: 18, y: 18 },
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false
    }
  })

  if (DEV_RENDERER_URL) {
    void mainWindow.loadURL(DEV_RENDERER_URL)
  } else {
    void mainWindow.loadURL(APP_INDEX_URL)
  }
}

app.setName('Postal')
app.enableSandbox()

// One instance only: two instances would each hold the SQLite cache in memory and
// overwrite each other's file.
if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (mainWindow.isMinimized()) mainWindow.restore()
      mainWindow.focus()
    }
  })
  hardenWebContents()
  void app.whenReady().then(onReady)
}

async function onReady(): Promise<void> {
  const iconPath = resolveAppIconPath()
  if (process.platform === 'darwin' && iconPath) {
    const dockIcon = nativeImage.createFromPath(iconPath)
    if (!dockIcon.isEmpty()) {
      app.dock?.setIcon(dockIcon)
    }
    app.setAboutPanelOptions({
      applicationName: 'Postal',
      applicationVersion: app.getVersion(),
      copyright: 'MIT License — Stop going postal over your inbox.',
      iconPath
    })
  }
  hardenPermissions()
  registerAppProtocol(RENDERER_DIR)

  store = await openEncryptedStore(app.getPath('userData'))

  auth = new GmailAuthManager(store)
  await auth.load()
  gmailUndoStack = auth.isSignedIn() ? loadGmailUndo() : []
  syncEngine = new GmailSyncEngine(store, auth, {
    onStatusChange: (status: SyncStatus) => {
      if (currentMode === 'gmail') {
        sendToRenderer('postal:syncStatus', status)
      }
    },
    onDataUpdated: () => {
      if (currentMode === 'gmail') {
        sendToRenderer('postal:snapshotUpdated', buildSnapshot())
      }
    }
  })

  whisper = new LocalWhisperTranscriber(
    app.getPath('userData'),
    (state: WhisperState) => {
      sendToRenderer('postal:whisperStatus', state)
    },
    app.isPackaged ? path.join(process.resourcesPath, 'whisper-models') : undefined
  )

  initDemoState()

  // If the user is already signed in to Gmail, default directly to Gmail mode
  if (auth.isSignedIn()) {
    currentMode = 'gmail'
    void syncEngine.syncInbox()
  }

  configureIpcGuard({
    getMainWebContents: () => (mainWindow && !mainWindow.isDestroyed() ? mainWindow.webContents : null),
    isAppUrl
  })
  registerIpcHandlers()
  createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow()
    }
  })
}

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})

app.on('before-quit', () => {
  store?.close()
})
