import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { CheckCircle2, RefreshCw, RotateCcw, SlidersHorizontal, Sparkles } from 'lucide-react'
import postalIcon from './assets/postal-icon.png'
import {
  buildEmailStacks,
  countEmailsFromSender,
  normalizeSenderKey
} from '@shared/clustering'
import {
  buildCustomFilterStack,
  countActiveFilterRules,
  DEFAULT_EMAIL_FILTER,
  filterInboxEmails,
  isFilterActive
} from '@shared/filtering'
import {
  assignFolderHotkey,
  clearFolderHotkey,
  getFolderToHotkeyMap,
  resolveHotkeyAssignments,
  type HotkeyAssignments,
  type HotkeySlot
} from '@shared/hotkeys'
import { decideVoiceTrash, type PendingVoiceTrash } from '@shared/voiceSafety'
import type {
  AppMode,
  AppSnapshot,
  ClusterMode,
  EmailFilterCriteria,
  FolderLabel,
  SortOrder,
  VoiceMatchResult
} from '@shared/types'
import { ActionBar, ARCHIVE_TARGET_ID, TRASH_TARGET_ID } from './components/ActionBar'
import { CardStack, type FlyOutTarget } from './components/CardStack'
import { FilterBar } from './components/FilterBar'
import { FolderRail } from './components/FolderRail'
import { GmailConnectModal } from './components/GmailConnectModal'
import { NewFolderModal } from './components/NewFolderModal'
import { QuickCommandPalette } from './components/QuickCommandPalette'
import { ShortcutsModal } from './components/ShortcutsModal'
import { ToastOverlay, type ToastItem } from './components/ToastOverlay'
import { TopBar } from './components/TopBar'
import { useKeyboardShortcuts } from './hooks/useKeyboardShortcuts'
import { useVoiceListener } from './hooks/useVoiceListener'

const MAGNETIC_PADDING_PX = 18

export function App() {
  const [snapshot, setSnapshot] = useState<AppSnapshot | null>(null)
  const [sortOrder, setSortOrder] = useState<SortOrder>('largest')
  const [clusterMode, setClusterMode] = useState<ClusterMode>(() => {
    try {
      const saved = window.localStorage.getItem('postal_cluster_mode')
      if (saved === 'strict' || saved === 'sender' || saved === 'brand' || saved === 'smart') {
        return saved
      }
    } catch {
      // ignore
    }
    return 'strict'
  })
  const [darkMode, setDarkMode] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches
  )
  const [voiceEnabled, setVoiceEnabled] = useState(false)

  // Per-session stack refinement state
  const [standaloneIds, setStandaloneIds] = useState<Set<string>>(() => new Set())
  const [expandedSenders, setExpandedSenders] = useState<Set<string>>(() => new Set())
  const [excludedSmartSenders, setExcludedSmartSenders] = useState<Set<string>>(() => new Set())
  const [skippedStackIds, setSkippedStackIds] = useState<Set<string>>(() => new Set())
  const [activeCardIndex, setActiveCardIndex] = useState(0)

  // Drag & fly animation state
  const [hoveredTargetId, setHoveredTargetId] = useState<string | null>(null)
  const [pulsedTargetId, setPulsedTargetId] = useState<string | null>(null)
  const [flyingOut, setFlyingOut] = useState<FlyOutTarget | null>(null)
  const [isDraggingCard, setIsDraggingCard] = useState(false)

  // Custom 1–9 folder hotkey state (persisted per mode/account in localStorage)
  const [customHotkeys, setCustomHotkeys] = useState<HotkeyAssignments | null>(null)
  const [editingHotkeyFolderId, setEditingHotkeyFolderId] = useState<string | null>(null)

  // Custom Filter / Search Stack state
  const [filterOpen, setFilterOpen] = useState(false)
  const [emailFilter, setEmailFilter] = useState<EmailFilterCriteria>(DEFAULT_EMAIL_FILTER)
  const [customExcludedIds, setCustomExcludedIds] = useState<Set<string>>(() => new Set())
  const [customExcludedSenders, setCustomExcludedSenders] = useState<Set<string>>(() => new Set())

  // Modals & toasts
  const [allowSortWhileSyncing, setAllowSortWhileSyncing] = useState(false)
  const [newFolderOpen, setNewFolderOpen] = useState(false)
  const [gmailModalOpen, setGmailModalOpen] = useState(false)
  const [quickMoveOpen, setQuickMoveOpen] = useState(false)
  const [shortcutsOpen, setShortcutsOpen] = useState(false)
  const [toast, setToast] = useState<ToastItem | null>(null)

  const dropTargetsRef = useRef<Map<string, HTMLElement>>(new Map())
  const stageRef = useRef<HTMLDivElement | null>(null)
  const toastTimerRef = useRef<number | null>(null)
  const pulseTimerRef = useRef<number | null>(null)
  const actionLockRef = useRef(false)

  const showToast = useCallback((message: string, accentColor?: string, canUndo = false) => {
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current)
    setToast({ id: String(Date.now()), message, accentColor, canUndo })
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null)
    }, 4200)
  }, [])

  const pulseTarget = useCallback((targetId: string) => {
    if (pulseTimerRef.current) window.clearTimeout(pulseTimerRef.current)
    setPulsedTargetId(targetId)
    pulseTimerRef.current = window.setTimeout(() => {
      setPulsedTargetId(null)
    }, 520)
  }, [])

  // Theme class toggle on <html>
  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode)
  }, [darkMode])

  // Initial load + live main-process subscriptions
  useEffect(() => {
    let mounted = true
    window.postal.getSnapshot().then((snap) => {
      if (mounted) setSnapshot(snap)
    })

    const unsubSnap = window.postal.onSnapshotUpdated((snap) => {
      if (mounted) setSnapshot(snap)
    })

    const unsubSync = window.postal.onSyncStatus((status) => {
      if (!mounted) return
      setSnapshot((prev) => (prev ? { ...prev, syncStatus: status } : prev))
    })

    return () => {
      mounted = false
      unsubSnap()
      unsubSync()
    }
  }, [])

  const registerDropTarget = useCallback((id: string, el: HTMLElement | null) => {
    if (el) {
      dropTargetsRef.current.set(id, el)
    } else {
      dropTargetsRef.current.delete(id)
    }
  }, [])

  const waitingForSync = Boolean(
    snapshot &&
      snapshot.mode === 'gmail' &&
      snapshot.syncStatus.state === 'syncing' &&
      !allowSortWhileSyncing
  )

  useEffect(() => {
    if (snapshot?.syncStatus.state !== 'syncing') {
      setAllowSortWhileSyncing(false)
    }
  }, [snapshot?.syncStatus.state])

  const activeFilterCount = useMemo(() => countActiveFilterRules(emailFilter), [emailFilter])
  const filterActive = isFilterActive(emailFilter)

  const filteredEmails = useMemo(() => {
    if (!snapshot || waitingForSync) return []
    if (!filterActive) return snapshot.emails
    return filterInboxEmails(snapshot.emails, emailFilter)
  }, [snapshot, waitingForSync, filterActive, emailFilter])

  const stacks = useMemo(() => {
    if (!snapshot || waitingForSync) return []
    if (filterActive && emailFilter.combineIntoSingleStack) {
      return buildCustomFilterStack(filteredEmails, {
        standaloneIds: customExcludedIds,
        excludedSenders: customExcludedSenders
      })
    }
    return buildEmailStacks(filteredEmails, {
      sortOrder,
      clusterMode,
      accountEmail: snapshot.syncStatus.accountEmail,
      standaloneIds,
      expandedSenders,
      excludedSmartSenders,
      skippedStackIds
    })
  }, [
    snapshot,
    waitingForSync,
    filterActive,
    emailFilter.combineIntoSingleStack,
    filteredEmails,
    customExcludedIds,
    customExcludedSenders,
    sortOrder,
    clusterMode,
    standaloneIds,
    expandedSenders,
    excludedSmartSenders,
    skippedStackIds
  ])

  const currentStack = stacks[0] || null

  // Keep activeCardIndex within current stack bounds
  useEffect(() => {
    setActiveCardIndex(0)
  }, [currentStack?.id])

  const senderTotalCount = useMemo(() => {
    if (!snapshot || !currentStack) return 0
    return countEmailsFromSender(snapshot.emails, currentStack.fromEmail, standaloneIds)
  }, [snapshot, currentStack, standaloneIds])

  const hotkeyStorageKey = snapshot
    ? `postal_folder_hotkeys:${snapshot.mode}:${snapshot.syncStatus.accountEmail || 'default'}`
    : null

  // Load saved custom 1–9 folder hotkeys whenever mode or Gmail account changes
  useEffect(() => {
    if (!hotkeyStorageKey) return
    setEditingHotkeyFolderId(null)
    try {
      const raw = window.localStorage.getItem(hotkeyStorageKey)
      if (!raw) {
        setCustomHotkeys(null)
        return
      }
      const parsed = JSON.parse(raw) as Record<string, string>
      const loaded: HotkeyAssignments = {}
      for (const [k, v] of Object.entries(parsed)) {
        const n = Number(k)
        if (n >= 1 && n <= 9 && typeof v === 'string') {
          loaded[n as HotkeySlot] = v
        }
      }
      setCustomHotkeys(loaded)
    } catch {
      setCustomHotkeys(null)
    }
  }, [hotkeyStorageKey])

  const hotkeyAssignments = useMemo(() => {
    return resolveHotkeyAssignments(snapshot?.folders || [], customHotkeys)
  }, [snapshot?.folders, customHotkeys])

  const folderToHotkey = useMemo(
    () => getFolderToHotkeyMap(hotkeyAssignments),
    [hotkeyAssignments]
  )

  const persistHotkeys = useCallback(
    (next: HotkeyAssignments) => {
      setCustomHotkeys(next)
      if (!hotkeyStorageKey) return
      try {
        window.localStorage.setItem(hotkeyStorageKey, JSON.stringify(next))
      } catch {
        // ignore storage errors
      }
    },
    [hotkeyStorageKey]
  )

  const handleAssignHotkey = useCallback(
    (folderId: string, slot: HotkeySlot) => {
      const next = assignFolderHotkey(hotkeyAssignments, folderId, slot)
      persistHotkeys(next)
      const folder = snapshot?.folders.find((f) => f.id === folderId)
      if (folder) {
        showToast(`Bound key ${slot} → ${folder.name}`, folder.color, false)
      }
    },
    [hotkeyAssignments, persistHotkeys, snapshot?.folders, showToast]
  )

  const handleClearHotkey = useCallback(
    (folderId: string) => {
      const next = clearFolderHotkey(hotkeyAssignments, folderId)
      persistHotkeys(next)
      const folder = snapshot?.folders.find((f) => f.id === folderId)
      if (folder) {
        showToast(`Cleared hotkey for ${folder.name}`, '#A8A29E', false)
      }
    },
    [hotkeyAssignments, persistHotkeys, snapshot?.folders, showToast]
  )

  // Keep ALL numbered (1–9) folders together in order at the top of the Left rail;
  // fill the Right rail first with unnumbered folders, then balance any overflow below on Left.
  const { leftFolders, rightFolders, orderedFolders } = useMemo(() => {
    const folders = snapshot?.folders || []

    const pinned: FolderLabel[] = []
    const unpinned: FolderLabel[] = []

    for (const f of folders) {
      if (folderToHotkey.has(f.id)) pinned.push(f)
      else unpinned.push(f)
    }

    pinned.sort((a, b) => (folderToHotkey.get(a.id) ?? 99) - (folderToHotkey.get(b.id) ?? 99))
    unpinned.sort((a, b) => a.name.localeCompare(b.name))

    const left: FolderLabel[] = [...pinned]
    const right: FolderLabel[] = []

    // Fill Right up to pinned.length first so rails stay balanced, then split remaining unpinned evenly
    const rightBaseCount = Math.min(unpinned.length, Math.max(pinned.length, Math.ceil(unpinned.length / 2)))
    right.push(...unpinned.slice(0, rightBaseCount))

    const overflow = unpinned.slice(rightBaseCount)
    overflow.forEach((f, idx) => {
      if (idx % 2 === 0) left.push(f)
      else right.push(f)
    })

    const ordered = [...left, ...right]
    const attachHotkey = (list: FolderLabel[]) =>
      list.map((folder) => ({
        folder,
        hotkeyNumber: folderToHotkey.get(folder.id)
      }))

    return {
      leftFolders: attachHotkey(left),
      rightFolders: attachHotkey(right),
      orderedFolders: ordered
    }
  }, [snapshot?.folders, folderToHotkey])

  const computeFlyVector = useCallback((targetId: string): { dx: number; dy: number } => {
    const stageEl = stageRef.current
    const targetEl = dropTargetsRef.current.get(targetId)
    if (!stageEl || !targetEl) {
      return { dx: 0, dy: -260 }
    }
    const sr = stageEl.getBoundingClientRect()
    const tr = targetEl.getBoundingClientRect()
    const scx = sr.left + sr.width / 2
    const scy = sr.top + sr.height / 2
    const tcx = tr.left + tr.width / 2
    const tcy = tr.top + tr.height / 2
    return { dx: tcx - scx, dy: tcy - scy }
  }, [])

  const executeMoveToFolder = useCallback(
    async (folder: FolderLabel) => {
      if (!currentStack || actionLockRef.current) return
      actionLockRef.current = true

      const emailIds = currentStack.emails.map((e) => e.id)
      const count = emailIds.length
      const { dx, dy } = computeFlyVector(folder.id)

      setFlyingOut({
        stackId: currentStack.id,
        dx,
        dy,
        label: `→ ${folder.name}`,
        color: folder.color
      })
      pulseTarget(folder.id)

      await new Promise((r) => setTimeout(r, 230))
      try {
        const nextSnap = await window.postal.applyTriage({
          emailIds,
          action: 'move',
          targetLabelId: folder.id,
          targetLabelName: folder.name
        })
        setSnapshot(nextSnap)
        showToast(
          `Moved ${count === 1 ? '1 email' : `${count} emails`} → ${folder.name}`,
          folder.color,
          true
        )
      } finally {
        setFlyingOut(null)
        actionLockRef.current = false
      }
    },
    [currentStack, computeFlyVector, pulseTarget, showToast]
  )

  const executeTrash = useCallback(async () => {
    if (!currentStack || actionLockRef.current) return
    actionLockRef.current = true

    const emailIds = currentStack.emails.map((e) => e.id)
    const count = emailIds.length
    const { dx, dy } = computeFlyVector(TRASH_TARGET_ID)

    setFlyingOut({
      stackId: currentStack.id,
      dx,
      dy,
      label: 'Trash',
      color: '#E11D48'
    })
    pulseTarget(TRASH_TARGET_ID)

    await new Promise((r) => setTimeout(r, 230))
    try {
      const nextSnap = await window.postal.applyTriage({
        emailIds,
        action: 'trash'
      })
      setSnapshot(nextSnap)
      showToast(
        `Moved ${count === 1 ? '1 email' : `${count} emails`} to Trash`,
        '#F43F5E',
        true
      )
    } finally {
      setFlyingOut(null)
      actionLockRef.current = false
    }
  }, [currentStack, computeFlyVector, pulseTarget, showToast])

  const executeArchive = useCallback(async () => {
    if (!currentStack || actionLockRef.current) return
    actionLockRef.current = true

    const emailIds = currentStack.emails.map((e) => e.id)
    const count = emailIds.length
    const { dx, dy } = computeFlyVector(ARCHIVE_TARGET_ID)

    setFlyingOut({
      stackId: currentStack.id,
      dx,
      dy,
      label: 'Archived',
      color: '#059669'
    })
    pulseTarget(ARCHIVE_TARGET_ID)

    await new Promise((r) => setTimeout(r, 230))
    try {
      const nextSnap = await window.postal.applyTriage({
        emailIds,
        action: 'archive'
      })
      setSnapshot(nextSnap)
      showToast(
        `Archived ${count === 1 ? '1 email' : `${count} emails`} (kept labels)`,
        '#10B981',
        true
      )
    } finally {
      setFlyingOut(null)
      actionLockRef.current = false
    }
  }, [currentStack, computeFlyVector, pulseTarget, showToast])

  const executeSkip = useCallback(() => {
    if (!currentStack || actionLockRef.current) return
    setSkippedStackIds((prev) => {
      const next = new Set(prev)
      next.add(currentStack.id)
      return next
    })
    showToast('Skipped stack — moved to end of queue', '#A8A29E', false)
  }, [currentStack, showToast])

  const executeUndo = useCallback(async () => {
    if (actionLockRef.current) return
    const res = await window.postal.undoLast()
    setSnapshot(res.snapshot)
    if (res.undone) {
      showToast(`Undid: ${res.undone.summary}`, '#F59E0B', false)
    }
  }, [showToast])

  const handleUpdateFilter = useCallback((next: EmailFilterCriteria) => {
    setEmailFilter(next)
    setCustomExcludedIds(new Set())
    setCustomExcludedSenders(new Set())
    setActiveCardIndex(0)
  }, [])

  const handleClearFilter = useCallback(() => {
    setEmailFilter((prev) => ({
      ...DEFAULT_EMAIL_FILTER,
      combineIntoSingleStack: prev.combineIntoSingleStack
    }))
    setCustomExcludedIds(new Set())
    setCustomExcludedSenders(new Set())
    setActiveCardIndex(0)
  }, [])

  const handleEjectEmail = useCallback(
    (emailId: string) => {
      if (currentStack?.groupKind === 'custom') {
        setCustomExcludedIds((prev) => {
          const next = new Set(prev)
          next.add(emailId)
          return next
        })
        showToast('Removed 1 email from this custom stack', '#F59E0B', false)
        return
      }
      setStandaloneIds((prev) => {
        const next = new Set(prev)
        next.add(emailId)
        return next
      })
      showToast('Pulled 1 email out of stack for individual review', '#F59E0B', false)
    },
    [currentStack?.groupKind, showToast]
  )

  const handleExcludeSenderFromGroup = useCallback(
    (fromEmail: string, fromName: string) => {
      const key = normalizeSenderKey(fromEmail)
      if (currentStack?.groupKind === 'custom') {
        setCustomExcludedSenders((prev) => {
          const next = new Set(prev)
          next.add(key)
          return next
        })
        showToast(`Removed ${fromName} from this custom stack`, '#F59E0B', false)
        return
      }
      setExcludedSmartSenders((prev) => {
        const next = new Set(prev)
        next.add(key)
        return next
      })
      showToast(`Pulled ${fromName} out into its own stack`, '#F59E0B', false)
    },
    [currentStack?.groupKind, showToast]
  )

  const handleChangeClusterMode = useCallback(
    (nextMode: ClusterMode) => {
      setClusterMode(nextMode)
      setExcludedSmartSenders(new Set())
      try {
        window.localStorage.setItem('postal_cluster_mode', nextMode)
      } catch {
        // ignore
      }
      const label =
        nextMode === 'strict'
          ? 'Strict grouping — exact sender + subject'
          : nextMode === 'sender'
            ? 'From grouping — all emails from the exact same sender address'
            : nextMode === 'brand'
              ? 'Brand grouping — root domain (promos split)'
              : 'Smart grouping — cross-vendor intents with Outlier Shields'
      showToast(
        label,
        nextMode === 'smart' ? '#8B5CF6' : nextMode === 'sender' ? '#0284C7' : '#A8A29E',
        false
      )
    },
    [showToast]
  )

  const handleToggleSenderExpand = useCallback(
    (fromEmail: string) => {
      const key = normalizeSenderKey(fromEmail)
      setExpandedSenders((prev) => {
        const next = new Set(prev)
        if (next.has(key)) {
          next.delete(key)
          showToast('Split back into subject stacks', '#A8A29E', false)
        } else {
          next.add(key)
          showToast(`Combined all inbox emails from ${fromEmail}`, '#D95D39', false)
        }
        return next
      })
    },
    [showToast]
  )

  // Hit-testing for drag-and-drop onto edge folder pockets + Trash + Archive
  const findDropTargetAtPoint = useCallback((point: { x: number; y: number }): string | null => {
    for (const [id, el] of dropTargetsRef.current.entries()) {
      const rect = el.getBoundingClientRect()
      if (
        point.x >= rect.left - MAGNETIC_PADDING_PX &&
        point.x <= rect.right + MAGNETIC_PADDING_PX &&
        point.y >= rect.top - MAGNETIC_PADDING_PX &&
        point.y <= rect.bottom + MAGNETIC_PADDING_PX
      ) {
        return id
      }
    }
    return null
  }, [])

  const handleDragMove = useCallback(
    (point: { x: number; y: number } | null) => {
      if (!point) {
        setIsDraggingCard(false)
        setHoveredTargetId(null)
        return
      }
      setIsDraggingCard(true)
      setHoveredTargetId(findDropTargetAtPoint(point))
    },
    [findDropTargetAtPoint]
  )

  const handleDragDrop = useCallback(
    (point: { x: number; y: number }): boolean => {
      const hitId = findDropTargetAtPoint(point)
      setHoveredTargetId(null)
      setIsDraggingCard(false)
      if (!hitId) return false

      if (hitId === TRASH_TARGET_ID) {
        void executeTrash()
        return true
      }
      if (hitId === ARCHIVE_TARGET_ID) {
        void executeArchive()
        return true
      }
      const folder = orderedFolders.find((f) => f.id === hitId)
      if (folder) {
        void executeMoveToFolder(folder)
        return true
      }
      return false
    },
    [findDropTargetAtPoint, executeTrash, executeArchive, orderedFolders, executeMoveToFolder]
  )

  const executeCreateAndMove = useCallback(
    async (folderName: string) => {
      if (actionLockRef.current) return
      actionLockRef.current = true
      try {
        const created = await window.postal.createFolder(folderName)
        setSnapshot(created.snapshot)

        if (!currentStack) {
          showToast(`Created folder "${created.folder.name}"`, created.folder.color, false)
          return
        }

        // Wait briefly for the new folder pocket to mount on the rail before computing its fly vector
        await new Promise((r) => setTimeout(r, 70))

        const emailIds = currentStack.emails.map((e) => e.id)
        const count = emailIds.length
        const { dx, dy } = computeFlyVector(created.folder.id)

        setFlyingOut({
          stackId: currentStack.id,
          dx,
          dy,
          label: `+ ${created.folder.name}`,
          color: created.folder.color
        })
        pulseTarget(created.folder.id)

        await new Promise((r) => setTimeout(r, 230))
        const nextSnap = await window.postal.applyTriage({
          emailIds,
          action: 'move',
          targetLabelId: created.folder.id,
          targetLabelName: created.folder.name
        })
        setSnapshot(nextSnap)
        showToast(
          `Created "${created.folder.name}" & moved ${count === 1 ? '1 email' : `${count} emails`}`,
          created.folder.color,
          true
        )
      } catch (err) {
        showToast(
          err instanceof Error ? err.message : `Could not create folder "${folderName}"`,
          '#F43F5E',
          false
        )
      } finally {
        setFlyingOut(null)
        actionLockRef.current = false
      }
    },
    [currentStack, computeFlyVector, pulseTarget, showToast]
  )

  // Handle offline Whisper voice commands
  const pendingVoiceTrashRef = useRef<PendingVoiceTrash | null>(null)
  const handleVoiceCommand = useCallback(
    (match: VoiceMatchResult) => {
      if (match.kind === 'create_folder' && match.newFolderName) {
        void executeCreateAndMove(match.newFolderName)
      } else if (match.kind === 'folder' && match.folderId) {
        const folder = orderedFolders.find((f) => f.id === match.folderId)
        if (folder) void executeMoveToFolder(folder)
      } else if (match.kind === 'trash') {
        if (!currentStack) return
        const decision = decideVoiceTrash(
          pendingVoiceTrashRef.current,
          currentStack.id,
          currentStack.emails.length,
          Date.now()
        )
        pendingVoiceTrashRef.current = decision.pending
        if (decision.action === 'execute') {
          void executeTrash()
        } else {
          showToast(
            `Say "trash" again to move ${currentStack.emails.length} emails to Trash`,
            '#F43F5E',
            false
          )
        }
      } else if (match.kind === 'archive') {
        void executeArchive()
      } else if (match.kind === 'skip') {
        executeSkip()
      } else if (match.kind === 'undo') {
        void executeUndo()
      } else if (match.kind === 'next' && currentStack && currentStack.emails.length > 1) {
        setActiveCardIndex((i) => (i + 1) % currentStack.emails.length)
      } else if (match.kind === 'previous' && currentStack && currentStack.emails.length > 1) {
        setActiveCardIndex((i) => (i - 1 + currentStack.emails.length) % currentStack.emails.length)
      } else if (
        match.kind === 'eject' &&
        currentStack &&
        !currentStack.isThread &&
        currentStack.emails.length > 1
      ) {
        const email = currentStack.emails[Math.min(activeCardIndex, currentStack.emails.length - 1)]
        if (email) handleEjectEmail(email.id)
      }
    },
    [
      orderedFolders,
      executeCreateAndMove,
      executeMoveToFolder,
      executeTrash,
      executeArchive,
      executeSkip,
      executeUndo,
      currentStack,
      activeCardIndex,
      handleEjectEmail,
      showToast
    ]
  )

  const voice = useVoiceListener({
    folders: orderedFolders,
    enabled: voiceEnabled,
    onCommand: handleVoiceCommand
  })

  const anyModalOpen =
    waitingForSync ||
    newFolderOpen ||
    gmailModalOpen ||
    quickMoveOpen ||
    shortcutsOpen ||
    editingHotkeyFolderId !== null

  useKeyboardShortcuts({
    disabled: anyModalOpen,
    onPrevInStack: () => {
      if (!currentStack || currentStack.emails.length <= 1) return
      setActiveCardIndex((i) => (i - 1 + currentStack.emails.length) % currentStack.emails.length)
    },
    onNextInStack: () => {
      if (!currentStack || currentStack.emails.length <= 1) return
      setActiveCardIndex((i) => (i + 1) % currentStack.emails.length)
    },
    onEjectOutlier: () => {
      if (!currentStack || currentStack.isThread || currentStack.emails.length <= 1) return
      const email = currentStack.emails[Math.min(activeCardIndex, currentStack.emails.length - 1)]
      if (email) handleEjectEmail(email.id)
    },
    onToggleSenderExpand: () => {
      if (!currentStack) return
      if (currentStack.isSenderExpanded || senderTotalCount > currentStack.emails.length) {
        const targetSender =
          currentStack.isSenderExpanded && currentStack.clusterKey.startsWith('sender::')
            ? currentStack.clusterKey.slice('sender::'.length)
            : currentStack.fromEmail
        handleToggleSenderExpand(targetSender)
      }
    },
    onTrash: () => void executeTrash(),
    onArchive: () => void executeArchive(),
    onSkip: executeSkip,
    onUndo: () => void executeUndo(),
    onToggleVoice: () => setVoiceEnabled((v) => !v),
    onToggleFilter: () => setFilterOpen((o) => !o),
    onOpenQuickMove: () => {
      if (currentStack) setQuickMoveOpen(true)
    },
    onOpenNewFolder: () => setNewFolderOpen(true),
    onMoveToFolderIndex: (index) => {
      const slot = (index + 1) as HotkeySlot
      const targetId = hotkeyAssignments[slot]
      if (!targetId) return
      const folder = orderedFolders.find((f) => f.id === targetId)
      if (folder) void executeMoveToFolder(folder)
    }
  })

  const handleCreateFolder = async (name: string, color: string) => {
    const res = await window.postal.createFolder(name, color)
    setSnapshot(res.snapshot)
    showToast(`Created folder "${res.folder.name}"`, res.folder.color, false)
  }

  const handleSwitchMode = async (mode: AppMode) => {
    const nextSnap = await window.postal.setMode(mode)
    setStandaloneIds(new Set())
    setExpandedSenders(new Set())
    setExcludedSmartSenders(new Set())
    setSkippedStackIds(new Set())
    setSnapshot(nextSnap)
  }

  const handleResetDemo = async () => {
    const nextSnap = await window.postal.resetDemo()
    setStandaloneIds(new Set())
    setExpandedSenders(new Set())
    setExcludedSmartSenders(new Set())
    setSkippedStackIds(new Set())
    setSnapshot(nextSnap)
    showToast(`Reset Demo Inbox (${nextSnap.emails.length} emails)`, '#D95D39', false)
  }

  if (!snapshot) {
    return (
      <div className="desk-canvas flex h-screen w-screen items-center justify-center">
        <div className="flex items-center gap-3 text-sm font-medium text-stone-500">
          <img src={postalIcon} alt="Postal" className="h-7 w-7 animate-pulse rounded-lg" />
          Loading Postal...
        </div>
      </div>
    )
  }

  const draggingCount = isDraggingCard && currentStack ? currentStack.emails.length : 0

  return (
    <div className="desk-canvas flex h-screen w-screen flex-col overflow-hidden">
      <TopBar
        mode={snapshot.mode}
        remainingCount={snapshot.emails.length}
        stackCount={stacks.length}
        processedCount={snapshot.processedCount}
        initialTotal={snapshot.totalInitialInboxCount}
        sortOrder={sortOrder}
        clusterMode={clusterMode}
        filterOpen={filterOpen}
        activeFilterCount={activeFilterCount}
        syncStatus={snapshot.syncStatus}
        darkMode={darkMode}
        onChangeSort={setSortOrder}
        onChangeClusterMode={handleChangeClusterMode}
        onToggleFilter={() => setFilterOpen((o) => !o)}
        onOpenGmailModal={() => setGmailModalOpen(true)}
        onSwitchMode={(m) => void handleSwitchMode(m)}
        onResetDemo={() => void handleResetDemo()}
        onTriggerSync={() => void window.postal.triggerSync()}
        onToggleTheme={() => setDarkMode((d) => !d)}
        onOpenShortcuts={() => setShortcutsOpen(true)}
      />

      <FilterBar
        open={filterOpen}
        filter={emailFilter}
        labels={snapshot.allLabels}
        matchCount={stacks.reduce((acc, s) => acc + s.emails.length, 0)}
        totalInboxCount={snapshot.emails.length}
        onChange={handleUpdateFilter}
        onReset={handleClearFilter}
        onClose={() => setFilterOpen(false)}
      />

      {/* Main Three-Column Spatial Sorting Desk */}
      <main className="relative flex min-h-0 flex-1 items-stretch justify-between overflow-hidden">
        <FolderRail
          side="left"
          folders={leftFolders}
          allFolders={orderedFolders}
          hotkeyAssignments={hotkeyAssignments}
          editingHotkeyFolderId={editingHotkeyFolderId}
          hoveredTargetId={hoveredTargetId}
          pulsedTargetId={pulsedTargetId}
          draggingCount={draggingCount}
          onSelectFolder={(f) => void executeMoveToFolder(f)}
          onOpenHotkeyPicker={setEditingHotkeyFolderId}
          onAssignHotkey={handleAssignHotkey}
          onClearHotkey={handleClearHotkey}
          registerDropTarget={registerDropTarget}
        />

        {/* Center Stage */}
        <section
          ref={stageRef}
          className="relative flex min-w-0 flex-1 flex-col items-center justify-center px-6 py-4"
        >
          {waitingForSync ? (
            (() => {
              const st = snapshot.syncStatus
              const isDownloading = st.phase === 'downloading' && (st.newTotal ?? 0) > 0
              const pct = isDownloading
                ? Math.min(100, Math.round(((st.newFetched ?? 0) / Math.max(1, st.newTotal ?? 1)) * 100))
                : null
              const alreadyCached = Math.max(0, st.totalInbox - (st.newTotal ?? 0))
              const remaining = Math.max(0, (st.newTotal ?? 0) - (st.newFetched ?? 0))
              const speed = st.emailsPerSec ?? 0
              const etaSec = speed > 0 ? Math.ceil(remaining / speed) : null
              const etaText =
                etaSec === null
                  ? null
                  : etaSec < 60
                    ? `~${etaSec}s left`
                    : `~${Math.ceil(etaSec / 60)} min left`

              return (
                <div className="flex w-full max-w-md flex-col items-center rounded-3xl border border-stone-900/10 bg-white/90 p-9 text-center shadow-lg dark:border-white/10 dark:bg-zinc-900/90">
                  <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#D95D39]/12 text-[#D95D39] dark:bg-[#D95D39]/20">
                    <RefreshCw className="h-6 w-6 animate-spin" />
                  </div>
                  <h2 className="mt-4 text-lg font-semibold text-stone-900 dark:text-stone-100">
                    {st.phase === 'flushing'
                      ? 'Saving recent changes to Gmail...'
                      : isDownloading
                        ? `Fetching ${(st.newTotal ?? 0).toLocaleString()} new ${
                            st.newTotal === 1 ? 'email' : 'emails'
                          }`
                        : st.isIncremental
                          ? 'Checking for new emails...'
                          : 'Checking Gmail inbox...'}
                  </h2>
                  <p className="mt-1.5 text-xs leading-relaxed text-stone-500 dark:text-stone-400">
                    {isDownloading ? (
                      <>
                        {(st.newFetched ?? 0).toLocaleString()} of{' '}
                        {(st.newTotal ?? 0).toLocaleString()} fetched
                        {speed > 0 && ` · ~${speed}/sec`}
                        {etaText && ` · ${etaText}`}
                        {alreadyCached > 0 && (
                          <span className="mt-0.5 block opacity-75">
                            {alreadyCached.toLocaleString()} already cached locally
                          </span>
                        )}
                      </>
                    ) : st.isIncremental ? (
                      'Checking Gmail history for new mail & remote deletions...'
                    ) : st.totalInbox > 0 ? (
                      `Scanning inbox list (${st.totalInbox.toLocaleString()} messages found so far)...`
                    ) : (
                      'Checking for new emails and pruning anything deleted elsewhere...'
                    )}
                  </p>

                  <div className="mt-4 h-2 w-full overflow-hidden rounded-full bg-stone-200/80 dark:bg-zinc-800">
                    {pct !== null ? (
                      <div
                        className="h-full rounded-full bg-[#D95D39] transition-all duration-300"
                        style={{ width: `${Math.max(4, pct)}%` }}
                      />
                    ) : (
                      <div className="h-full w-1/3 animate-pulse rounded-full bg-[#D95D39]/80" />
                    )}
                  </div>

                  <p className="mt-3 text-[11px] text-stone-400 dark:text-stone-500">
                    Stacks are built once sync finishes so every sender &amp; thread is complete.
                  </p>

                  {snapshot.emails.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setAllowSortWhileSyncing(true)}
                      className="mt-4 rounded-full border border-stone-900/12 px-3.5 py-1.5 text-[11px] font-medium text-stone-500 transition hover:bg-stone-100 hover:text-stone-800 dark:border-white/12 dark:text-stone-400 dark:hover:bg-zinc-800 dark:hover:text-stone-200"
                    >
                      Sort {snapshot.emails.length.toLocaleString()} cached emails anyway
                    </button>
                  )}
                </div>
              )
            })()
          ) : currentStack ? (
            <CardStack
              key={currentStack.id}
              stack={currentStack}
              activeIndex={activeCardIndex}
              allLabels={snapshot.allLabels}
              senderTotalCount={senderTotalCount}
              flyingOut={flyingOut}
              onChangeIndex={setActiveCardIndex}
              onEjectEmail={handleEjectEmail}
              onExcludeSenderFromGroup={handleExcludeSenderFromGroup}
              onToggleSenderExpand={handleToggleSenderExpand}
              onDragMove={handleDragMove}
              onDragDrop={handleDragDrop}
            />
          ) : filterActive ? (
            <div className="flex max-w-md flex-col items-center rounded-3xl border border-stone-900/10 bg-white/90 p-10 text-center shadow-lg dark:border-white/10 dark:bg-zinc-900/90">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-stone-100 text-stone-500 dark:bg-zinc-800 dark:text-stone-300">
                <SlidersHorizontal className="h-6 w-6" />
              </div>
              <h2 className="mt-4 text-lg font-semibold text-stone-900 dark:text-stone-100">
                No emails match this filter
              </h2>
              <p className="mt-2 text-sm text-stone-500 dark:text-stone-400">
                Try broadening your filter rules, or clear the filter to return to all{' '}
                {snapshot.emails.length.toLocaleString()} inbox emails.
              </p>
              <button
                type="button"
                onClick={handleClearFilter}
                className="mt-5 inline-flex items-center gap-1.5 rounded-full bg-[#D95D39] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#C24A27]"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Clear filter
              </button>
            </div>
          ) : (
            <div className="flex max-w-md flex-col items-center rounded-3xl border border-stone-900/10 bg-white/90 p-10 text-center shadow-lg dark:border-white/10 dark:bg-zinc-900/90">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400">
                <CheckCircle2 className="h-7 w-7" />
              </div>
              <h2 className="mt-4 text-xl font-semibold text-stone-900 dark:text-stone-100">
                Inbox Zero!
              </h2>
              <p className="mt-2 text-sm text-stone-500 dark:text-stone-400">
                {snapshot.mode === 'demo'
                  ? 'You cleared the entire Demo Inbox. Connect your Gmail whenever you are ready to tackle the real thing.'
                  : 'Every inbox email has been triaged. New mail will show up here on your next sync.'}
              </p>
              <div className="mt-6 flex items-center gap-2.5">
                {snapshot.mode === 'demo' ? (
                  <>
                    <button
                      type="button"
                      onClick={() => void handleResetDemo()}
                      className="inline-flex items-center gap-1.5 rounded-full border border-stone-900/12 bg-white px-4 py-2 text-xs font-semibold text-stone-700 hover:bg-stone-100 dark:border-white/12 dark:bg-zinc-800 dark:text-stone-200"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Reset Demo
                    </button>
                    <button
                      type="button"
                      onClick={() => setGmailModalOpen(true)}
                      className="inline-flex items-center gap-1.5 rounded-full bg-[#D95D39] px-4 py-2 text-xs font-semibold text-white hover:bg-[#C24A27]"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      Connect Gmail
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => void window.postal.triggerSync()}
                    className="inline-flex items-center gap-1.5 rounded-full bg-stone-900 px-4 py-2 text-xs font-semibold text-white hover:bg-stone-700 dark:bg-stone-100 dark:text-stone-900"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    Check for new mail
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Subtle up-next preview pill */}
          {stacks.length > 1 && (
            <div className="mt-4 text-[11px] text-stone-400 dark:text-stone-500">
              Up next:{' '}
              <span className="font-medium text-stone-600 dark:text-stone-300">
                {stacks[1].groupBadgeLabel || stacks[1].fromName}
              </span>{' '}
              (
              {stacks[1].emails.length === 1
                ? '1 email'
                : stacks[1].isThread
                  ? `${stacks[1].emails.length}-msg thread`
                  : stacks[1].groupKind === 'smart'
                    ? `${stacks[1].emails.length} emails`
                    : `${stacks[1].emails.length} similar`}
              )
            </div>
          )}
        </section>

        <FolderRail
          side="right"
          folders={rightFolders}
          allFolders={orderedFolders}
          hotkeyAssignments={hotkeyAssignments}
          editingHotkeyFolderId={editingHotkeyFolderId}
          hoveredTargetId={hoveredTargetId}
          pulsedTargetId={pulsedTargetId}
          draggingCount={draggingCount}
          onSelectFolder={(f) => void executeMoveToFolder(f)}
          onOpenHotkeyPicker={setEditingHotkeyFolderId}
          onAssignHotkey={handleAssignHotkey}
          onClearHotkey={handleClearHotkey}
          onOpenNewFolder={() => setNewFolderOpen(true)}
          registerDropTarget={registerDropTarget}
        />
      </main>

      <ActionBar
        voiceEnabled={voiceEnabled}
        whisperState={voice.whisperState}
        micActive={voice.micActive}
        isSpeaking={voice.isSpeaking}
        isTranscribing={voice.isTranscribing}
        audioLevel={voice.audioLevel}
        lastVoiceResult={voice.lastResult}
        micError={voice.micError}
        undoCount={snapshot.undoStack.length}
        hoveredTargetId={hoveredTargetId}
        pulsedTargetId={pulsedTargetId}
        draggingCount={draggingCount}
        disabled={!currentStack}
        onToggleVoice={() => setVoiceEnabled((v) => !v)}
        onTrash={() => void executeTrash()}
        onArchive={() => void executeArchive()}
        onSkip={executeSkip}
        onUndo={() => void executeUndo()}
        registerDropTarget={registerDropTarget}
      />

      <ToastOverlay toast={toast} onUndo={() => void executeUndo()} />

      <NewFolderModal
        open={newFolderOpen}
        onClose={() => setNewFolderOpen(false)}
        onCreate={handleCreateFolder}
      />

      <GmailConnectModal
        open={gmailModalOpen}
        syncStatus={snapshot.syncStatus}
        onClose={() => setGmailModalOpen(false)}
        onConnected={async () => {
          const fresh = await window.postal.getSnapshot()
          setStandaloneIds(new Set())
          setExpandedSenders(new Set())
          setSkippedStackIds(new Set())
          setSnapshot(fresh)
          showToast('Connected to Gmail — syncing your inbox...', '#10B981', false)
        }}
        onDisconnect={async () => {
          const fresh = await window.postal.disconnectGmail()
          setSnapshot(fresh)
          showToast('Disconnected from Gmail (switched to Demo Inbox)', '#A8A29E', false)
        }}
      />

      <QuickCommandPalette
        open={quickMoveOpen}
        folders={orderedFolders}
        stackSize={currentStack?.emails.length || 0}
        onClose={() => setQuickMoveOpen(false)}
        onSelectFolder={(f) => void executeMoveToFolder(f)}
      />

      <ShortcutsModal open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />
    </div>
  )
}
