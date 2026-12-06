import { useEffect, useMemo, useRef, useState } from 'react'
import { animate, motion, useMotionValue, useTransform, type PanInfo } from 'framer-motion'
import {
  AtSign,
  Building2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  FileArchive,
  FileText,
  Image as ImageIcon,
  Layers,
  ListFilter,
  MessageSquare,
  Paperclip,
  Scissors,
  SlidersHorizontal,
  Sparkles,
  Tag
} from 'lucide-react'
import type { EmailAttachment, EmailStack, FolderLabel } from '@shared/types'

export interface FlyOutTarget {
  stackId: string
  dx: number
  dy: number
  label: string
  color: string
}

interface CardStackProps {
  stack: EmailStack
  activeIndex: number
  allLabels: FolderLabel[]
  senderTotalCount: number
  flyingOut: FlyOutTarget | null
  onChangeIndex: (index: number) => void
  onEjectEmail: (emailId: string) => void
  onExcludeSenderFromGroup?: (fromEmail: string, fromName: string) => void
  onToggleSenderExpand: (fromEmail: string) => void
  onDragMove: (point: { x: number; y: number } | null) => void
  onDragDrop: (point: { x: number; y: number }) => boolean
}

function hashColor(str: string): string {
  const palette = ['#D95D39', '#2E7D6B', '#3B6EA5', '#7C3AED', '#B45309', '#BE185D', '#0F766E', '#475569']
  let h = 0
  for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) | 0
  return palette[Math.abs(h) % palette.length]
}

function formatShortDate(ts: number): string {
  const d = new Date(ts)
  const now = new Date()
  const sameYear = d.getFullYear() === now.getFullYear()
  return d.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    ...(sameYear ? {} : { year: 'numeric' })
  })
}

function getInitials(name: string): string {
  const parts = (name || '?').trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return '?'
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
}

function formatFileSize(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B'
  if (bytes < 1024) return `${bytes} B`
  const kb = bytes / 1024
  if (kb < 1024) return `${kb >= 100 ? Math.round(kb) : kb.toFixed(kb >= 10 ? 0 : 1)} KB`
  const mb = kb / 1024
  if (mb < 1024) return `${mb >= 100 ? Math.round(mb) : mb.toFixed(1)} MB`
  return `${(mb / 1024).toFixed(2)} GB`
}

function AttachmentIcon({ mimeType, filename }: { mimeType: string; filename: string }) {
  const lower = `${mimeType} ${filename}`.toLowerCase()
  if (lower.includes('image/') || /\.(png|jpe?g|gif|webp|heic|svg)\b/.test(lower)) {
    return <ImageIcon className="h-3 w-3 shrink-0" />
  }
  if (lower.includes('zip') || lower.includes('archive') || /\.(zip|rar|7z|tar|gz)\b/.test(lower)) {
    return <FileArchive className="h-3 w-3 shrink-0" />
  }
  if (lower.includes('pdf') || /\.(pdf|docx?|xlsx?|pptx?|txt|csv)\b/.test(lower)) {
    return <FileText className="h-3 w-3 shrink-0" />
  }
  return <Paperclip className="h-3 w-3 shrink-0" />
}

export function CardStack({
  stack,
  activeIndex,
  allLabels,
  senderTotalCount,
  flyingOut,
  onChangeIndex,
  onEjectEmail,
  onExcludeSenderFromGroup,
  onToggleSenderExpand,
  onDragMove,
  onDragDrop
}: CardStackProps) {
  const safeIndex = Math.min(Math.max(0, activeIndex), stack.emails.length - 1)
  const currentEmail = stack.emails[safeIndex]
  const isMulti = stack.emails.length > 1
  const isThread = Boolean(stack.isThread && isMulti)
  const isSmartGroup = stack.groupKind === 'smart' && isMulti
  const isBrandGroup = stack.groupKind === 'brand' && isMulti
  const isFromGroup = stack.groupKind === 'sender' && !stack.isSenderExpanded && isMulti
  const isCustomGroup = stack.groupKind === 'custom' && isMulti
  const isMultiSender = Boolean(stack.senderBreakdown && stack.senderBreakdown.length > 1)
  const isFlying = flyingOut?.stackId === stack.id

  const [showInspector, setShowInspector] = useState(false)
  const [expandedBody, setExpandedBody] = useState(false)
  const [bodyText, setBodyText] = useState<string | null>(null)
  const [loadingBody, setLoadingBody] = useState(false)
  const [isDragging, setIsDragging] = useState(false)
  const [hydratedAttachments, setHydratedAttachments] = useState<Record<string, EmailAttachment[]>>({})

  const cardRef = useRef<HTMLDivElement | null>(null)
  const x = useMotionValue(0)
  const y = useMotionValue(0)
  const rotate = useTransform(x, [-320, 0, 320], [-11, 0, 11])

  // Reset per-email UI toggles when switching stacks or cards
  useEffect(() => {
    setExpandedBody(false)
    setBodyText(currentEmail?.bodyPreview || null)
  }, [currentEmail?.id, currentEmail?.bodyPreview])

  // Lazily hydrate attachment metadata for emails cached prior to attachment support
  useEffect(() => {
    if (!currentEmail) return
    if (currentEmail.attachments !== undefined) return
    if (hydratedAttachments[currentEmail.id] !== undefined) return

    let cancelled = false
    window.postal
      .fetchEmailAttachments(currentEmail.id)
      .then((list) => {
        if (!cancelled) {
          setHydratedAttachments((prev) => ({ ...prev, [currentEmail.id]: list }))
        }
      })
      .catch(() => {
        // Ignore transient network failures; card still renders cleanly
      })

    return () => {
      cancelled = true
    }
  }, [currentEmail, hydratedAttachments])

  useEffect(() => {
    setShowInspector(false)
    x.set(0)
    y.set(0)
  }, [stack.id, x, y])

  const getEmailAttachments = (email: EmailStack['emails'][number]): EmailAttachment[] => {
    if (email.attachments !== undefined) return email.attachments
    return hydratedAttachments[email.id] ?? []
  }

  const currentAttachments = currentEmail ? getEmailAttachments(currentEmail) : []
  const currentAttachmentsTotalBytes = currentAttachments.reduce((acc, a) => acc + a.sizeBytes, 0)

  const stackAttachmentSummary = useMemo(() => {
    const emailIndicesWithAttachments: number[] = []
    let totalFiles = 0
    let totalBytes = 0
    stack.emails.forEach((em, idx) => {
      const list = em.attachments !== undefined ? em.attachments : hydratedAttachments[em.id] ?? []
      if (list.length > 0 || em.hasAttachments) {
        emailIndicesWithAttachments.push(idx)
        totalFiles += list.length || 1
        totalBytes += list.reduce((acc, a) => acc + a.sizeBytes, 0)
      }
    })
    return {
      emailIndices: emailIndicesWithAttachments,
      emailCount: emailIndicesWithAttachments.length,
      totalFiles,
      totalBytes
    }
  }, [stack.emails, hydratedAttachments])

  const labelLookup = useMemo(() => {
    const map = new Map<string, FolderLabel>()
    for (const l of allLabels) map.set(l.id, l)
    return map
  }, [allLabels])

  const existingLabels = useMemo(() => {
    if (!currentEmail) return []
    return currentEmail.labelIds
      .map((id) => labelLookup.get(id))
      .filter((l): l is FolderLabel => Boolean(l))
  }, [currentEmail, labelLookup])

  const handleToggleBody = async () => {
    if (expandedBody) {
      setExpandedBody(false)
      return
    }
    setExpandedBody(true)
    if (!bodyText && currentEmail) {
      setLoadingBody(true)
      try {
        const fetched = await window.postal.fetchEmailBody(currentEmail.id)
        setBodyText(fetched)
      } catch {
        setBodyText(currentEmail.snippet)
      } finally {
        setLoadingBody(false)
      }
    }
  }

  const handleDragStart = () => {
    setIsDragging(true)
  }

  const handleDrag = (_event: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
    onDragMove(info.point)
  }

  const handleDragEnd = (_event: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
    setIsDragging(false)
    const dropped = onDragDrop(info.point)
    onDragMove(null)
    if (!dropped) {
      animate(x, 0, { type: 'spring', stiffness: 460, damping: 32 })
      animate(y, 0, { type: 'spring', stiffness: 460, damping: 32 })
    }
  }

  if (!currentEmail) return null

  const avatarBg = hashColor(currentEmail.fromEmail)
  const canExpandSender =
    !stack.isSenderExpanded &&
    stack.groupKind !== 'sender' &&
    stack.groupKind !== 'custom' &&
    senderTotalCount > stack.emails.length

  return (
    <div className="relative flex w-full max-w-[650px] flex-col items-center">
      {/* Physical paper stack layers peeking behind */}
      <div className="relative w-full">
        {stack.emails.length >= 3 && !isFlying && (
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 translate-y-3 rotate-[2.1deg] rounded-3xl border border-stone-900/8 bg-stone-100/90 shadow-sm transition-transform dark:border-white/7 dark:bg-zinc-800/75"
          />
        )}
        {stack.emails.length >= 2 && !isFlying && (
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 translate-y-1.5 -rotate-[1.6deg] rounded-3xl border border-stone-900/9 bg-stone-50 shadow-sm transition-transform dark:border-white/8 dark:bg-zinc-800/90"
          />
        )}

        {/* Active draggable & fly-animated email card */}
        <motion.div
          ref={cardRef}
          drag={!isFlying}
          dragElastic={0.85}
          dragMomentum={false}
          onDragStart={handleDragStart}
          onDrag={handleDrag}
          onDragEnd={handleDragEnd}
          style={{ x, y, rotate }}
          initial={{ opacity: 0, scale: 0.94 }}
          animate={
            isFlying && flyingOut
              ? {
                  x: flyingOut.dx,
                  y: flyingOut.dy,
                  scale: 0.25,
                  opacity: 0,
                  rotate: flyingOut.dx >= 0 ? 14 : -14
                }
              : { opacity: 1, scale: 1 }
          }
          transition={
            isFlying
              ? { duration: 0.28, ease: [0.22, 1, 0.36, 1] }
              : { type: 'spring', stiffness: 360, damping: 28 }
          }
          className={`relative z-10 w-full select-none rounded-3xl border border-stone-900/10 bg-white shadow-[0_22px_50px_-24px_rgba(28,25,23,0.28)] transition-shadow dark:border-white/10 dark:bg-[#1E1E22] dark:shadow-[0_24px_60px_-20px_rgba(0,0,0,0.65)] ${
            isDragging ? 'cursor-grabbing shadow-2xl ring-2 ring-[#D95D39]/35' : 'cursor-grab'
          }`}
        >
          {/* Visual flight stamp overlay when moving */}
          {isFlying && flyingOut && (
            <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center rounded-3xl bg-white/75 backdrop-blur-[2px] dark:bg-zinc-900/75">
              <div
                className="rounded-2xl border-2 px-5 py-2.5 text-lg font-bold tracking-tight shadow-lg"
                style={{
                  borderColor: flyingOut.color,
                  color: flyingOut.color,
                  backgroundColor: `${flyingOut.color}14`
                }}
              >
                {flyingOut.label}
              </div>
            </div>
          )}

          {/* Stack / Thread Header Ribbon (when 2+ emails) */}
          {isMulti && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-t-3xl border-b border-stone-900/7 bg-stone-50/90 px-5 py-2.5 dark:border-white/8 dark:bg-zinc-900/60">
              <div className="flex flex-wrap items-center gap-2">
                {isThread ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-500/12 px-2.5 py-0.5 text-xs font-semibold text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300">
                    <MessageSquare className="h-3.5 w-3.5" />
                    Thread · {stack.emails.length} messages
                  </span>
                ) : isSmartGroup ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-violet-500/12 px-2.5 py-0.5 text-xs font-semibold text-violet-700 dark:bg-violet-500/20 dark:text-violet-300">
                    <Sparkles className="h-3.5 w-3.5" />
                    {stack.groupBadgeLabel || 'Smart stack'} · {stack.emails.length}
                  </span>
                ) : isBrandGroup ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-teal-600/12 px-2.5 py-0.5 text-xs font-semibold text-teal-800 dark:bg-teal-500/20 dark:text-teal-300">
                    <Building2 className="h-3.5 w-3.5" />
                    {stack.groupBadgeLabel || stack.fromName} · {stack.emails.length}
                  </span>
                ) : isCustomGroup ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-[#D95D39]/14 px-2.5 py-0.5 text-xs font-semibold text-[#C24A27] dark:bg-[#D95D39]/25 dark:text-[#F28C6E]">
                    <SlidersHorizontal className="h-3.5 w-3.5" />
                    Custom Filter · {stack.emails.length}
                  </span>
                ) : isFromGroup ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-sky-600/12 px-2.5 py-0.5 text-xs font-semibold text-sky-800 dark:bg-sky-500/20 dark:text-sky-300">
                    <AtSign className="h-3.5 w-3.5" />
                    {stack.emails.length} from {stack.groupBadgeLabel || stack.fromName}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-[#D95D39]/12 px-2.5 py-0.5 text-xs font-semibold text-[#C24A27] dark:bg-[#D95D39]/20 dark:text-[#F28C6E]">
                    <Layers className="h-3.5 w-3.5" />
                    {stack.emails.length} similar emails
                  </span>
                )}
                {isThread && stack.participants && stack.participants.length > 1 ? (
                  <span
                    className="max-w-[180px] truncate text-[11px] text-stone-500 dark:text-stone-400"
                    title={stack.participants.join(', ')}
                  >
                    {stack.participants.join(', ')}
                  </span>
                ) : isMultiSender && stack.senderBreakdown ? (
                  <span
                    className="text-[11px] font-medium text-stone-500 dark:text-stone-400"
                    title={stack.senderBreakdown
                      .map((s) => `${s.fromName} (${s.count})`)
                      .join(', ')}
                  >
                    {stack.senderBreakdown.length} senders
                  </span>
                ) : (
                  <span className="text-[11px] text-stone-400 dark:text-stone-500">
                    {formatShortDate(stack.oldestTimestamp)} – {formatShortDate(stack.newestTimestamp)}
                  </span>
                )}
                {stackAttachmentSummary.emailCount > 0 && (
                  <button
                    type="button"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={() => {
                      const nextIdx =
                        stackAttachmentSummary.emailIndices.find((i) => i > safeIndex) ??
                        stackAttachmentSummary.emailIndices[0]
                      if (nextIdx !== undefined) onChangeIndex(nextIdx)
                    }}
                    className="inline-flex items-center gap-1 rounded-full bg-amber-100/90 px-2 py-0.5 text-[11px] font-medium text-amber-900 transition hover:bg-amber-200/80 dark:bg-amber-950/65 dark:text-amber-300 dark:hover:bg-amber-900/60"
                    title="Jump to message with attachments"
                  >
                    <Paperclip className="h-3 w-3" />
                    {stackAttachmentSummary.emailCount === stack.emails.length
                      ? `${stackAttachmentSummary.totalFiles} files`
                      : `${stackAttachmentSummary.emailCount} with files`}
                    {stackAttachmentSummary.totalBytes > 0 && (
                      <span className="opacity-75">
                        · {formatFileSize(stackAttachmentSummary.totalBytes)}
                      </span>
                    )}
                  </button>
                )}
              </div>

              {/* Stack/thread thumbing & outlier ejection controls */}
              <div className="flex items-center gap-1.5" onPointerDown={(e) => e.stopPropagation()}>
                <div className="flex items-center rounded-lg border border-stone-900/10 bg-white dark:border-white/10 dark:bg-zinc-800">
                  <button
                    type="button"
                    onClick={() =>
                      onChangeIndex((safeIndex - 1 + stack.emails.length) % stack.emails.length)
                    }
                    className="p-1 text-stone-500 transition hover:text-stone-900 dark:text-stone-400 dark:hover:text-white"
                    title={isThread ? 'Newer message in thread (←)' : 'Previous email in stack (←)'}
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                  </button>
                  <span className="min-w-[44px] text-center font-mono text-[11px] font-medium text-stone-600 dark:text-stone-300">
                    {safeIndex + 1}/{stack.emails.length}
                  </span>
                  <button
                    type="button"
                    onClick={() => onChangeIndex((safeIndex + 1) % stack.emails.length)}
                    className="p-1 text-stone-500 transition hover:text-stone-900 dark:text-stone-400 dark:hover:text-white"
                    title={isThread ? 'Older message in thread (→)' : 'Next email in stack (→)'}
                  >
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                </div>

                {!isThread && (
                  <button
                    type="button"
                    onClick={() => onEjectEmail(currentEmail.id)}
                    className="inline-flex items-center gap-1 rounded-lg border border-stone-900/10 bg-white px-2 py-1 text-[11px] font-medium text-stone-700 transition hover:border-amber-500/50 hover:bg-amber-50 hover:text-amber-900 dark:border-white/10 dark:bg-zinc-800 dark:text-stone-200 dark:hover:bg-amber-950/50 dark:hover:text-amber-200"
                    title="Pull this email out of the stack to review individually later (E)"
                  >
                    <Scissors className="h-3 w-3" />
                    Pull out
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setShowInspector((s) => !s)}
                  className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-medium transition ${
                    showInspector
                      ? 'border-stone-900 bg-stone-900 text-white dark:border-stone-200 dark:bg-stone-100 dark:text-stone-900'
                      : 'border-stone-900/10 bg-white text-stone-600 hover:text-stone-900 dark:border-white/10 dark:bg-zinc-800 dark:text-stone-300'
                  }`}
                  title={isThread ? 'View all messages in this thread' : 'Scan all subjects in this stack'}
                >
                  <ListFilter className="h-3 w-3" />
                  {showInspector ? 'Hide list' : isThread ? 'Messages' : 'Inspect'}
                </button>
              </div>
            </div>
          )}

          {/* Main Email Content */}
          <div className="p-6">
            {/* Sender & Date */}
            <div className="flex items-start justify-between gap-4">
              <div className="flex min-w-0 items-center gap-3">
                <div
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl text-sm font-bold text-white shadow-xs"
                  style={{ backgroundColor: avatarBg }}
                >
                  {getInitials(currentEmail.fromName)}
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="truncate text-[15px] font-semibold text-stone-900 dark:text-stone-100">
                      {currentEmail.fromName}
                    </span>
                    {currentEmail.isUnread && (
                      <span
                        className="h-2 w-2 shrink-0 rounded-full bg-[#D95D39]"
                        title="Unread"
                      />
                    )}
                    {(currentAttachments.length > 0 || currentEmail.hasAttachments) && (
                      <span
                        className="inline-flex items-center gap-1 rounded-full bg-amber-100/90 px-2 py-0.5 text-[10px] font-semibold text-amber-900 dark:bg-amber-950/65 dark:text-amber-300"
                        title={
                          currentAttachments.length > 0
                            ? currentAttachments
                                .map((a) => `${a.filename} (${formatFileSize(a.sizeBytes)})`)
                                .join('\n')
                            : 'Has attachments'
                        }
                      >
                        <Paperclip className="h-2.5 w-2.5" />
                        {currentAttachments.length > 0
                          ? `${currentAttachments.length} ${
                              currentAttachments.length === 1 ? 'attachment' : 'attachments'
                            }${
                              currentAttachmentsTotalBytes > 0
                                ? ` · ${formatFileSize(currentAttachmentsTotalBytes)}`
                                : ''
                            }`
                          : 'Attachment'}
                      </span>
                    )}
                  </div>
                  <div className="truncate text-xs text-stone-400 dark:text-stone-500">
                    {currentEmail.fromEmail}
                  </div>
                </div>
              </div>

              <div className="shrink-0 text-right">
                <div className="text-xs font-medium text-stone-500 dark:text-stone-400">
                  {formatShortDate(currentEmail.timestamp)}
                </div>
                {currentEmail.isStandalone && (
                  <span className="mt-1 inline-block rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-medium text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                    Pulled outlier
                  </span>
                )}
              </div>
            </div>

            {/* Existing Labels (kept intact when moving to a folder!) */}
            {existingLabels.length > 0 && (
              <div className="mt-3.5 flex flex-wrap items-center gap-1.5">
                <Tag className="h-3 w-3 text-stone-400" />
                {existingLabels.map((lbl) => (
                  <span
                    key={lbl.id}
                    className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium"
                    style={{
                      backgroundColor: `${lbl.color}18`,
                      color: lbl.color
                    }}
                  >
                    <span
                      className="h-1.5 w-1.5 rounded-full"
                      style={{ backgroundColor: lbl.color }}
                    />
                    {lbl.name}
                  </span>
                ))}
                <span className="text-[11px] text-stone-400 dark:text-stone-500">
                  (existing labels kept on move)
                </span>
              </div>
            )}

            {/* Subject */}
            <h2 className="mt-4 text-xl font-semibold leading-snug tracking-tight text-stone-950 dark:text-stone-50">
              {currentEmail.subject}
            </h2>

            {/* Snippet / Expandable Body */}
            <div
              className="mt-3 select-text"
              onPointerDown={(e) => e.stopPropagation()}
            >
              {expandedBody ? (
                <div className="postal-scroll max-h-52 overflow-y-auto rounded-2xl border border-stone-900/7 bg-stone-50/70 p-4 text-[13px] leading-relaxed whitespace-pre-wrap text-stone-700 dark:border-white/7 dark:bg-zinc-900/60 dark:text-stone-300">
                  {loadingBody ? 'Loading full message...' : bodyText || currentEmail.snippet}
                </div>
              ) : (
                <p className="line-clamp-4 text-[14px] leading-relaxed text-stone-600 dark:text-stone-300">
                  {currentEmail.snippet}
                </p>
              )}

              {/* Compact attachment file chips (filename + size) */}
              {currentAttachments.length > 0 && (
                <div className="mt-3 flex flex-wrap items-center gap-1.5">
                  {currentAttachments.slice(0, 3).map((att, idx) => (
                    <span
                      key={`${att.filename}-${idx}`}
                      className="inline-flex max-w-[260px] items-center gap-1.5 rounded-xl border border-stone-900/10 bg-stone-50/90 px-2.5 py-1 text-[11px] text-stone-700 dark:border-white/10 dark:bg-zinc-800/80 dark:text-stone-200"
                      title={`${att.filename} (${formatFileSize(att.sizeBytes)})`}
                    >
                      <span className="text-amber-600 dark:text-amber-400">
                        <AttachmentIcon mimeType={att.mimeType} filename={att.filename} />
                      </span>
                      <span className="truncate font-medium">{att.filename}</span>
                      {att.sizeBytes > 0 && (
                        <span className="shrink-0 font-mono text-[10px] text-stone-400 dark:text-stone-400">
                          {formatFileSize(att.sizeBytes)}
                        </span>
                      )}
                    </span>
                  ))}
                  {currentAttachments.length > 3 && (
                    <span className="rounded-xl bg-stone-100 px-2 py-1 text-[11px] font-medium text-stone-500 dark:bg-zinc-800 dark:text-stone-400">
                      +{currentAttachments.length - 3} more
                    </span>
                  )}
                </div>
              )}

              <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={handleToggleBody}
                  className="inline-flex items-center gap-1 text-xs font-medium text-stone-500 transition hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-100"
                >
                  {expandedBody ? (
                    <>
                      <ChevronUp className="h-3.5 w-3.5" />
                      Show less
                    </>
                  ) : (
                    <>
                      <ChevronDown className="h-3.5 w-3.5" />
                      Read more
                    </>
                  )}
                </button>

                {/* Expand to all emails from this sender (great for newsletters/promos with varying subjects) */}
                {(canExpandSender || stack.isSenderExpanded) && (
                  <button
                    type="button"
                    onClick={() => {
                      const targetSender =
                        stack.isSenderExpanded && stack.clusterKey.startsWith('sender::')
                          ? stack.clusterKey.slice('sender::'.length)
                          : stack.fromEmail
                      onToggleSenderExpand(targetSender)
                    }}
                    className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium transition ${
                      stack.isSenderExpanded
                        ? 'bg-stone-900 text-white dark:bg-stone-100 dark:text-stone-900'
                        : 'bg-stone-100 text-stone-600 hover:bg-stone-200 hover:text-stone-900 dark:bg-zinc-800 dark:text-stone-300 dark:hover:bg-zinc-700'
                    }`}
                    title="Group all inbox emails from this sender together (G)"
                  >
                    <Sparkles className="h-3 w-3" />
                    {stack.isSenderExpanded
                      ? `Grouped all ${stack.emails.length} from sender · Split back`
                      : `Group all ${senderTotalCount} from ${stack.fromName}`}
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Subtle drag affordance footer */}
          <div className="flex items-center justify-between rounded-b-3xl border-t border-stone-900/6 bg-stone-50/60 px-6 py-2.5 text-[11px] text-stone-400 dark:border-white/6 dark:bg-zinc-900/40 dark:text-stone-500">
            <span>
              {isThread
                ? `Say a folder name or drag to move this entire ${stack.emails.length}-message thread`
                : isMulti
                  ? `Say a folder name or drag to move all ${stack.emails.length} emails`
                  : 'Say a folder name, press a number key, or drag to a folder'}
            </span>
            <span className="hidden font-mono text-[10px] sm:inline">
              {isThread
                ? '←/→ messages · / pick · D trash'
                : isMulti
                  ? '←/→ thumb · E pull out · / pick'
                  : '/ pick · D trash · A archive'}
            </span>
          </div>
        </motion.div>
      </div>

      {/* Expandable Stack / Thread Inspector Drawer */}
      {isMulti && showInspector && (
        <motion.div
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          className="postal-scroll mt-3 max-h-44 w-full overflow-y-auto rounded-2xl border border-stone-900/10 bg-white/95 p-2 shadow-lg backdrop-blur-sm dark:border-white/10 dark:bg-zinc-900/95"
        >
          <div className="flex items-center justify-between px-2 py-1 text-[11px] font-medium text-stone-400">
            <span>
              {isThread
                ? `${stack.emails.length} messages in this thread (moved together)`
                : `All ${stack.emails.length} emails in this stack`}
            </span>
            <span>{isThread ? 'Click to preview message' : 'Click to preview · Scissors to pull out'}</span>
          </div>

          {/* Per-sender breakdown & 1-click sender pull-out for multi-sender Smart/Brand stacks */}
          {isMultiSender && !isThread && stack.senderBreakdown && (
            <div className="mt-1 flex flex-wrap items-center gap-1.5 border-b border-stone-900/7 px-2 pb-2 dark:border-white/8">
              {stack.senderBreakdown.map((sender) => (
                <div
                  key={sender.fromEmail}
                  className="inline-flex items-center overflow-hidden rounded-full border border-stone-900/10 bg-stone-50 text-[11px] dark:border-white/10 dark:bg-zinc-800"
                >
                  <button
                    type="button"
                    onClick={() => {
                      const firstIdx = stack.emails.findIndex(
                        (e) => e.fromEmail.toLowerCase() === sender.fromEmail.toLowerCase()
                      )
                      if (firstIdx >= 0) onChangeIndex(firstIdx)
                    }}
                    className="px-2 py-0.5 font-medium text-stone-700 transition hover:bg-stone-200/70 dark:text-stone-200 dark:hover:bg-zinc-700"
                    title={`Jump to ${sender.fromName} (${sender.fromEmail})`}
                  >
                    {sender.fromName}{' '}
                    <span className="font-mono text-[10px] opacity-60">({sender.count})</span>
                  </button>
                  {onExcludeSenderFromGroup && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation()
                        onExcludeSenderFromGroup(sender.fromEmail, sender.fromName)
                      }}
                      className="border-l border-stone-900/10 px-1.5 py-0.5 text-stone-400 transition hover:bg-amber-100 hover:text-amber-900 dark:border-white/10 dark:hover:bg-amber-950 dark:hover:text-amber-300"
                      title={`Pull all ${sender.count} emails from ${sender.fromName} out of this stack`}
                    >
                      <Scissors className="h-2.5 w-2.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}

          <div className="mt-1 space-y-0.5">
            {stack.emails.map((item, idx) => {
              const isSelected = idx === safeIndex
              const itemAttachments = getEmailAttachments(item)
              const itemAttBytes = itemAttachments.reduce((acc, a) => acc + a.sizeBytes, 0)
              return (
                <div
                  key={item.id}
                  onClick={() => onChangeIndex(idx)}
                  className={`group flex cursor-pointer items-center justify-between gap-2 rounded-xl px-2.5 py-1.5 text-xs transition ${
                    isSelected
                      ? 'bg-[#D95D39]/12 text-stone-950 dark:bg-[#D95D39]/22 dark:text-white'
                      : 'text-stone-600 hover:bg-stone-100 dark:text-stone-300 dark:hover:bg-zinc-800'
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="w-5 shrink-0 font-mono text-[10px] text-stone-400">
                      {idx + 1}
                    </span>
                    {isThread ? (
                      <span className="truncate">
                        <span className="font-semibold">{item.fromName}</span>
                        <span className="mx-1.5 opacity-40">·</span>
                        <span className="opacity-75">{item.snippet}</span>
                      </span>
                    ) : isMultiSender ? (
                      <span className="truncate">
                        <span className="font-semibold text-stone-500 dark:text-stone-400">
                          {item.fromName}
                        </span>
                        <span className="mx-1.5 opacity-40">·</span>
                        <span className="font-medium">{item.subject}</span>
                      </span>
                    ) : (
                      <span className="truncate font-medium">{item.subject}</span>
                    )}
                    {(itemAttachments.length > 0 || item.hasAttachments) && (
                      <span
                        className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-amber-100/90 px-1.5 py-0.5 text-[10px] font-medium text-amber-800 dark:bg-amber-950/65 dark:text-amber-300"
                        title={
                          itemAttachments.length > 0
                            ? itemAttachments
                                .map((a) => `${a.filename} (${formatFileSize(a.sizeBytes)})`)
                                .join(', ')
                            : 'Has attachment'
                        }
                      >
                        <Paperclip className="h-2.5 w-2.5" />
                        {itemAttachments.length > 0 ? itemAttachments.length : ''}
                        {itemAttBytes > 0 ? ` · ${formatFileSize(itemAttBytes)}` : ''}
                      </span>
                    )}
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <span className="text-[10px] text-stone-400">
                      {formatShortDate(item.timestamp)}
                    </span>
                    {!isThread && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation()
                          onEjectEmail(item.id)
                        }}
                        className="rounded-md p-1 text-stone-400 opacity-60 transition hover:bg-amber-100 hover:text-amber-800 hover:opacity-100 dark:hover:bg-amber-950 dark:hover:text-amber-300"
                        title="Pull this outlier out of the stack"
                      >
                        <Scissors className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        </motion.div>
      )}
    </div>
  )
}
