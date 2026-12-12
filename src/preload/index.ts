import { contextBridge, ipcRenderer } from 'electron'
import type {
  AppMode,
  AppSnapshot,
  OAuthClientConfig,
  PostalBridge,
  SyncStatus,
  TriageRequest,
  WhisperState
} from '@shared/types'

const bridge: PostalBridge = {
  getSnapshot: () => ipcRenderer.invoke('postal:getSnapshot'),
  setMode: (mode: AppMode) => ipcRenderer.invoke('postal:setMode', mode),
  resetDemo: () => ipcRenderer.invoke('postal:resetDemo'),
  applyTriage: (req: TriageRequest) => ipcRenderer.invoke('postal:applyTriage', req),
  undoLast: () => ipcRenderer.invoke('postal:undoLast'),
  createFolder: (name: string, color?: string) => ipcRenderer.invoke('postal:createFolder', name, color),
  fetchEmailBody: (emailId: string) => ipcRenderer.invoke('postal:fetchEmailBody', emailId),
  fetchEmailAttachments: (emailId: string) => ipcRenderer.invoke('postal:fetchEmailAttachments', emailId),

  getOAuthConfig: () => ipcRenderer.invoke('postal:getOAuthConfig'),
  saveOAuthConfig: (config: OAuthClientConfig) => ipcRenderer.invoke('postal:saveOAuthConfig', config),
  importOAuthJson: () => ipcRenderer.invoke('postal:importOAuthJson'),
  connectGmail: () => ipcRenderer.invoke('postal:connectGmail'),
  disconnectGmail: () => ipcRenderer.invoke('postal:disconnectGmail'),
  forgetCredentials: () => ipcRenderer.invoke('postal:forgetCredentials'),
  triggerSync: (forceFull?: boolean) => ipcRenderer.invoke('postal:triggerSync', forceFull),

  getWhisperStatus: () => ipcRenderer.invoke('postal:getWhisperStatus'),
  initWhisper: () => ipcRenderer.invoke('postal:initWhisper'),
  transcribeAudio: (pcm16k: Float32Array, folderHints: string[]) =>
    ipcRenderer.invoke('postal:transcribeAudio', pcm16k, folderHints),

  onSyncStatus: (cb: (status: SyncStatus) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, status: SyncStatus) => cb(status)
    ipcRenderer.on('postal:syncStatus', listener)
    return () => ipcRenderer.removeListener('postal:syncStatus', listener)
  },
  onSnapshotUpdated: (cb: (snapshot: AppSnapshot) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, snapshot: AppSnapshot) => cb(snapshot)
    ipcRenderer.on('postal:snapshotUpdated', listener)
    return () => ipcRenderer.removeListener('postal:snapshotUpdated', listener)
  },
  onWhisperStatus: (cb: (state: WhisperState) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, state: WhisperState) => cb(state)
    ipcRenderer.on('postal:whisperStatus', listener)
    return () => ipcRenderer.removeListener('postal:whisperStatus', listener)
  }
}

contextBridge.exposeInMainWorld('postal', bridge)
