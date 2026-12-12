import React from 'react'
import { Img, staticFile } from 'remotion'
import {
  Archive,
  AtSign,
  Building2,
  Folder,
  Layers,
  Mic,
  Paperclip,
  RotateCcw,
  Scissors,
  SkipForward,
  SlidersHorizontal,
  Sparkles,
  Trash2
} from 'lucide-react'
import { COLORS, FONT_MONO, FONT_SANS, LEFT_FOLDERS, RIGHT_FOLDERS, type DemoFolder } from '../theme'

export type ModeKey = 'strict' | 'sender' | 'brand' | 'smart'

export const DeskBackdrop: React.FC<{
  children: React.ReactNode
  glowColor?: string
  glowOpacity?: number
}> = ({ children, glowColor = COLORS.terracotta, glowOpacity = 0.16 }) => {
  return (
    <div
      style={{
        width: 1920,
        height: 1080,
        position: 'relative',
        overflow: 'hidden',
        backgroundColor: COLORS.bg,
        fontFamily: FONT_SANS,
        color: COLORS.text,
        backgroundImage:
          'radial-gradient(rgba(255,255,255,0.065) 1.5px, transparent 1.5px)',
        backgroundSize: '28px 28px'
      }}
    >
      {/* Subtle warm ambient spotlight */}
      <div
        style={{
          position: 'absolute',
          inset: -200,
          background: `radial-gradient(circle at 50% 42%, ${glowColor}${Math.round(glowOpacity * 255)
            .toString(16)
            .padStart(2, '0')} 0%, transparent 56%)`,
          pointerEvents: 'none'
        }}
      />
      {children}
    </div>
  )
}

export const PostalTopBar: React.FC<{
  remaining: number
  stacks: number
  sorted: number
  progressPct: number
  activeMode?: ModeKey
  filterOpen?: boolean
  filterCount?: number
}> = ({
  remaining,
  stacks,
  sorted,
  progressPct,
  activeMode = 'strict',
  filterOpen = false,
  filterCount = 0
}) => {
  const modes: Array<{ key: ModeKey; label: string; icon: React.ReactNode }> = [
    { key: 'strict', label: 'Strict', icon: <Layers size={14} /> },
    { key: 'sender', label: 'From', icon: <AtSign size={14} /> },
    { key: 'brand', label: 'Brand', icon: <Building2 size={14} /> },
    { key: 'smart', label: 'Smart', icon: <Sparkles size={14} /> }
  ]

  return (
    <div
      style={{
        height: 60,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: '0 22px',
        backgroundColor: 'rgba(24, 24, 27, 0.92)',
        borderBottom: `1px solid ${COLORS.border}`,
        flexShrink: 0
      }}
    >
      {/* Left: Traffic lights + Brand + Progress */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
        <div style={{ display: 'flex', gap: 8, marginRight: 6 }}>
          <div style={{ width: 12, height: 12, borderRadius: 99, backgroundColor: '#FF5F56' }} />
          <div style={{ width: 12, height: 12, borderRadius: 99, backgroundColor: '#FFBD2E' }} />
          <div style={{ width: 12, height: 12, borderRadius: 99, backgroundColor: '#27C93F' }} />
        </div>
        <Img
          src={staticFile('postal-icon.png')}
          style={{
            width: 32,
            height: 32,
            borderRadius: 8,
            boxShadow: '0 2px 8px rgba(0,0,0,0.4)'
          }}
        />
        <span style={{ fontSize: 16, fontWeight: 700, letterSpacing: -0.3 }}>Postal</span>
        <span style={{ fontSize: 13, color: COLORS.textMuted, fontVariantNumeric: 'tabular-nums' }}>
          {remaining.toLocaleString()} left · {stacks.toLocaleString()} stacks
        </span>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginLeft: 8 }}>
          <div
            style={{
              width: 112,
              height: 6,
              borderRadius: 99,
              backgroundColor: 'rgba(255,255,255,0.09)',
              overflow: 'hidden'
            }}
          >
            <div
              style={{
                width: `${Math.max(0, Math.min(100, progressPct))}%`,
                height: '100%',
                borderRadius: 99,
                backgroundColor: progressPct >= 100 ? COLORS.emerald : COLORS.terracotta
              }}
            />
          </div>
          <span
            style={{
              fontSize: 12,
              color: COLORS.textMuted,
              fontVariantNumeric: 'tabular-nums'
            }}
          >
            {sorted.toLocaleString()} sorted
          </span>
        </div>
      </div>

      {/* Center: Mode switcher + Filter */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 2,
            padding: 3,
            borderRadius: 999,
            backgroundColor: '#27272A',
            border: `1px solid ${COLORS.border}`
          }}
        >
          {modes.map((m) => {
            const active = activeMode === m.key
            const isSmart = m.key === 'smart'
            return (
              <div
                key={m.key}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 5,
                  padding: '5px 12px',
                  borderRadius: 999,
                  fontSize: 12.5,
                  fontWeight: 600,
                  backgroundColor: active
                    ? isSmart
                      ? COLORS.terracotta
                      : '#3F3F46'
                    : 'transparent',
                  color: active ? '#FFFFFF' : COLORS.textMuted
                }}
              >
                {m.icon}
                {m.label}
              </div>
            )
          })}
        </div>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            padding: '6px 13px',
            borderRadius: 999,
            fontSize: 12.5,
            fontWeight: 600,
            backgroundColor:
              filterCount > 0 ? COLORS.terracotta : filterOpen ? '#3F3F46' : '#27272A',
            color: filterCount > 0 || filterOpen ? '#FFFFFF' : COLORS.textMuted,
            border: `1px solid ${filterCount > 0 ? COLORS.terracotta : COLORS.border}`
          }}
        >
          <SlidersHorizontal size={13} />
          <span>Filter</span>
          {filterCount > 0 && (
            <span
              style={{
                backgroundColor: 'rgba(255,255,255,0.25)',
                borderRadius: 99,
                padding: '1px 6px',
                fontSize: 11,
                fontFamily: FONT_MONO
              }}
            >
              {filterCount}
            </span>
          )}
        </div>
      </div>

      {/* Right: Synced Pill */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 7,
          padding: '6px 12px',
          borderRadius: 999,
          backgroundColor: '#27272A',
          border: `1px solid ${COLORS.border}`,
          fontSize: 12.5,
          fontWeight: 500,
          color: '#E4E4E7'
        }}
      >
        <div
          style={{
            width: 7,
            height: 7,
            borderRadius: 99,
            backgroundColor: COLORS.emerald
          }}
        />
        <span>you@gmail.com</span>
      </div>
    </div>
  )
}

export const FolderRailColumn: React.FC<{
  side: 'left' | 'right'
  folders?: DemoFolder[]
  highlightedId?: string | null
  pulseScale?: number
  countDelta?: Record<string, number>
}> = ({
  side,
  folders = side === 'left' ? LEFT_FOLDERS : RIGHT_FOLDERS,
  highlightedId = null,
  pulseScale = 1,
  countDelta = {}
}) => {
  return (
    <div
      style={{
        width: 244,
        padding: '20px 16px',
        display: 'flex',
        flexDirection: 'column',
        gap: 11,
        borderRight: side === 'left' ? `1px solid ${COLORS.border}` : undefined,
        borderLeft: side === 'right' ? `1px solid ${COLORS.border}` : undefined,
        backgroundColor: 'rgba(20, 20, 23, 0.55)'
      }}
    >
      <div
        style={{
          fontSize: 10.5,
          fontWeight: 700,
          letterSpacing: 1.1,
          color: COLORS.textDim,
          textTransform: 'uppercase',
          padding: '0 4px',
          display: 'flex',
          justifyContent: 'space-between'
        }}
      >
        <span>{side === 'left' ? 'Hotkeys 1–5' : 'More Folders'}</span>
        <span>Click # to bind</span>
      </div>

      {folders.map((folder) => {
        const isHit = highlightedId === folder.id
        const delta = countDelta[folder.id] || 0
        return (
          <div
            key={folder.id}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '12px 13px',
              borderRadius: 16,
              backgroundColor: isHit ? `${folder.color}26` : 'rgba(30, 30, 35, 0.85)',
              border: `1.5px solid ${isHit ? folder.color : COLORS.border}`,
              boxShadow: isHit ? `0 0 28px ${folder.color}55` : '0 2px 8px rgba(0,0,0,0.2)',
              transform: isHit ? `scale(${pulseScale})` : 'scale(1)'
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 11 }}>
              <div
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: 10,
                  backgroundColor: `${folder.color}24`,
                  border: `1px solid ${folder.color}55`,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: folder.color
                }}
              >
                <Folder size={17} />
              </div>
              <div>
                <div style={{ fontSize: 14, fontWeight: 600, color: COLORS.text }}>
                  {folder.name}
                </div>
                <div style={{ fontSize: 11.5, color: isHit ? '#FFFFFF' : COLORS.textDim }}>
                  {delta > 0 ? `+${delta} moved` : 'Say name or drop'}
                </div>
              </div>
            </div>
            {folder.hotkey && (
              <div
                style={{
                  width: 24,
                  height: 24,
                  borderRadius: 7,
                  backgroundColor: isHit ? folder.color : 'rgba(255,255,255,0.06)',
                  border: `1px solid ${isHit ? folder.color : COLORS.border}`,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: 11.5,
                  fontWeight: 700,
                  fontFamily: FONT_MONO,
                  color: isHit ? '#FFFFFF' : COLORS.textMuted
                }}
              >
                {folder.hotkey}
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}

export interface CardProps {
  badgeText: string
  badgeColor?: string
  attachmentSummary?: string
  counterText?: string
  avatarInitials: string
  avatarColor: string
  fromName: string
  fromEmail: string
  dateText: string
  labelTag?: { name: string; color: string }
  subject: string
  snippet: string
  attachments?: Array<{ filename: string; size: string }>
  stackDepth?: number
  highlightPullOut?: boolean
  highlightWarning?: boolean
  style?: React.CSSProperties
}

export const EmailCardStack: React.FC<CardProps> = ({
  badgeText,
  badgeColor = COLORS.terracotta,
  attachmentSummary,
  counterText = '1/28',
  avatarInitials,
  avatarColor,
  fromName,
  fromEmail,
  dateText,
  labelTag,
  subject,
  snippet,
  attachments = [],
  stackDepth = 3,
  highlightPullOut = false,
  highlightWarning = false,
  style
}) => {
  return (
    <div style={{ position: 'relative', width: 690, ...style }}>
      {/* Physical back-stack cards */}
      {stackDepth >= 3 && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            transform: 'translateY(16px) scale(0.94)',
            borderRadius: 28,
            backgroundColor: '#19191D',
            border: `1px solid ${COLORS.border}`,
            opacity: 0.65
          }}
        />
      )}
      {stackDepth >= 2 && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            transform: 'translateY(8px) scale(0.97)',
            borderRadius: 28,
            backgroundColor: '#1E1E23',
            border: `1px solid ${COLORS.border}`,
            opacity: 0.85
          }}
        />
      )}

      {/* Top active card */}
      <div
        style={{
          position: 'relative',
          borderRadius: 28,
          backgroundColor: '#1E1E23',
          border: `1.5px solid ${highlightWarning ? COLORS.amber : COLORS.borderStrong}`,
          boxShadow: highlightWarning
            ? `0 24px 64px rgba(0,0,0,0.6), 0 0 36px rgba(245,158,11,0.22)`
            : '0 24px 64px rgba(0,0,0,0.58)',
          overflow: 'hidden'
        }}
      >
        {/* Ribbon header */}
        <div
          style={{
            padding: '15px 24px',
            borderBottom: `1px solid ${COLORS.border}`,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            backgroundColor: 'rgba(255,255,255,0.02)'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span
              style={{
                padding: '5px 12px',
                borderRadius: 999,
                backgroundColor: `${badgeColor}28`,
                border: `1px solid ${badgeColor}66`,
                color: badgeColor === COLORS.terracotta ? '#FCA58C' : '#E4E4E7',
                fontSize: 13,
                fontWeight: 700
              }}
            >
              {badgeText}
            </span>
            {attachmentSummary && (
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                  padding: '5px 11px',
                  borderRadius: 999,
                  backgroundColor: COLORS.amberSoft,
                  border: '1px solid rgba(245,158,11,0.35)',
                  color: '#FCD34D',
                  fontSize: 12.5,
                  fontWeight: 600
                }}
              >
                <Paperclip size={12.5} />
                {attachmentSummary}
              </span>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span
              style={{
                padding: '5px 11px',
                borderRadius: 999,
                backgroundColor: 'rgba(255,255,255,0.05)',
                border: `1px solid ${COLORS.border}`,
                fontSize: 12.5,
                fontFamily: FONT_MONO,
                color: COLORS.textMuted
              }}
            >
              ‹ {counterText} ›
            </span>
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
                padding: '5px 12px',
                borderRadius: 999,
                backgroundColor: highlightPullOut ? COLORS.terracotta : 'rgba(255,255,255,0.06)',
                border: `1px solid ${highlightPullOut ? COLORS.terracotta : COLORS.borderStrong}`,
                fontSize: 12.5,
                fontWeight: 600,
                color: highlightPullOut ? '#FFFFFF' : COLORS.text,
                boxShadow: highlightPullOut ? '0 0 24px rgba(217,93,57,0.55)' : undefined
              }}
            >
              <Scissors size={12.5} />
              Pull out
            </span>
          </div>
        </div>

        {/* Body */}
        <div style={{ padding: '24px 26px 22px' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
              <div
                style={{
                  width: 44,
                  height: 44,
                  borderRadius: 14,
                  backgroundColor: avatarColor,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: 16,
                  fontWeight: 800,
                  color: '#FFFFFF'
                }}
              >
                {avatarInitials}
              </div>
              <div>
                <div style={{ fontSize: 17, fontWeight: 700, color: COLORS.text }}>{fromName}</div>
                <div style={{ fontSize: 13.5, color: COLORS.textMuted }}>{fromEmail}</div>
              </div>
            </div>
            <div style={{ fontSize: 13, color: COLORS.textDim }}>{dateText}</div>
          </div>

          {labelTag && (
            <div style={{ marginTop: 14, display: 'flex', alignItems: 'center', gap: 8 }}>
              <span
                style={{
                  padding: '3px 10px',
                  borderRadius: 999,
                  backgroundColor: `${labelTag.color}24`,
                  border: `1px solid ${labelTag.color}55`,
                  color: '#E4E4E7',
                  fontSize: 12,
                  fontWeight: 600
                }}
              >
                ● {labelTag.name}
              </span>
              <span style={{ fontSize: 12, color: COLORS.textDim }}>
                (existing labels kept on move)
              </span>
            </div>
          )}

          <div
            style={{
              marginTop: 16,
              fontSize: 22,
              fontWeight: 700,
              letterSpacing: -0.4,
              lineHeight: 1.25,
              color: '#FFFFFF'
            }}
          >
            {subject}
          </div>

          <div
            style={{
              marginTop: 10,
              fontSize: 15,
              lineHeight: 1.55,
              color: COLORS.textMuted
            }}
          >
            {snippet}
          </div>

          {attachments.length > 0 && (
            <div style={{ marginTop: 16, display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {attachments.map((att) => (
                <div
                  key={att.filename}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 7,
                    padding: '6px 12px',
                    borderRadius: 10,
                    backgroundColor: 'rgba(245, 158, 11, 0.1)',
                    border: '1px solid rgba(245, 158, 11, 0.32)',
                    fontSize: 12.5,
                    color: '#FDE68A',
                    fontWeight: 600
                  }}
                >
                  <Paperclip size={13} />
                  <span>{att.filename}</span>
                  <span style={{ opacity: 0.7, fontFamily: FONT_MONO }}>{att.size}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Card footer */}
        <div
          style={{
            padding: '13px 26px',
            borderTop: `1px solid ${COLORS.border}`,
            display: 'flex',
            justifyContent: 'space-between',
            fontSize: 12.5,
            color: COLORS.textDim,
            backgroundColor: 'rgba(0,0,0,0.16)'
          }}
        >
          <span>Say a folder name, press 1–9, or drag to move</span>
          <span style={{ fontFamily: FONT_MONO }}>←/→ thumb · E pull out · F filter</span>
        </div>
      </div>
    </div>
  )
}

export const VoiceActionBar: React.FC<{
  listening?: boolean
  transcript?: string | null
  frame: number
  highlightTrash?: boolean
}> = ({ listening = false, transcript = null, frame, highlightTrash = false }) => {
  const barHeights = [0.4, 0.85, 0.6, 1.0, 0.7, 0.9, 0.45]

  return (
    <div
      style={{
        height: 74,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 14,
        borderTop: `1px solid ${COLORS.border}`,
        backgroundColor: 'rgba(24, 24, 27, 0.94)',
        position: 'relative',
        flexShrink: 0
      }}
    >
      {/* Live voice transcript bubble */}
      {transcript && (
        <div
          style={{
            position: 'absolute',
            top: -50,
            left: '50%',
            transform: 'translateX(-50%)',
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            padding: '9px 18px',
            borderRadius: 999,
            backgroundColor: '#18181B',
            border: `1.5px solid ${COLORS.terracotta}`,
            boxShadow: '0 12px 32px rgba(217, 93, 57, 0.35)',
            fontSize: 15,
            fontWeight: 700,
            color: '#FFFFFF'
          }}
        >
          <span
            style={{
              width: 8,
              height: 8,
              borderRadius: 99,
              backgroundColor: COLORS.terracotta
            }}
          />
          <span>“{transcript}”</span>
          <span
            style={{
              fontSize: 11,
              fontWeight: 600,
              color: '#86EFAC',
              backgroundColor: 'rgba(16,185,129,0.16)',
              padding: '2px 8px',
              borderRadius: 99
            }}
          >
            Offline Whisper
          </span>
        </div>
      )}

      {/* Trash */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 7,
          padding: '10px 16px',
          borderRadius: 999,
          backgroundColor: highlightTrash ? 'rgba(225, 29, 72, 0.25)' : 'rgba(255,255,255,0.05)',
          border: `1.5px solid ${highlightTrash ? COLORS.rose : COLORS.border}`,
          color: highlightTrash ? '#FDA4AF' : COLORS.textMuted,
          fontSize: 13.5,
          fontWeight: 600,
          boxShadow: highlightTrash ? '0 0 28px rgba(225, 29, 72, 0.45)' : undefined
        }}
      >
        <Trash2 size={15} />
        Trash
      </div>

      {/* Archive */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 7,
          padding: '10px 16px',
          borderRadius: 999,
          backgroundColor: 'rgba(255,255,255,0.05)',
          border: `1px solid ${COLORS.border}`,
          color: COLORS.textMuted,
          fontSize: 13.5,
          fontWeight: 600
        }}
      >
        <Archive size={15} />
        Archive
      </div>

      {/* Center Whisper Mic Pill */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 11,
          padding: '10px 22px',
          borderRadius: 999,
          backgroundColor: listening ? COLORS.terracotta : '#27272A',
          border: `1.5px solid ${listening ? '#F0805E' : COLORS.borderStrong}`,
          boxShadow: listening ? '0 0 32px rgba(217, 93, 57, 0.5)' : undefined,
          color: '#FFFFFF',
          fontSize: 14,
          fontWeight: 700
        }}
      >
        <Mic size={16} />
        <span>{listening ? 'Listening' : 'Start Voice'}</span>
        {listening && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 3, height: 18 }}>
            {barHeights.map((base, idx) => {
              const wave = 0.35 + 0.65 * Math.abs(Math.sin(frame * 0.38 + idx * 1.15))
              const h = Math.round(4 + base * wave * 15)
              return (
                <div
                  key={idx}
                  style={{
                    width: 3,
                    height: h,
                    borderRadius: 99,
                    backgroundColor: '#FFFFFF'
                  }}
                />
              )
            })}
          </div>
        )}
      </div>

      {/* Skip */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 7,
          padding: '10px 16px',
          borderRadius: 999,
          backgroundColor: 'rgba(255,255,255,0.05)',
          border: `1px solid ${COLORS.border}`,
          color: COLORS.textMuted,
          fontSize: 13.5,
          fontWeight: 600
        }}
      >
        <SkipForward size={15} />
        Skip
      </div>

      {/* Undo */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 7,
          padding: '10px 16px',
          borderRadius: 999,
          backgroundColor: 'rgba(255,255,255,0.05)',
          border: `1px solid ${COLORS.border}`,
          color: COLORS.textMuted,
          fontSize: 13.5,
          fontWeight: 600
        }}
      >
        <RotateCcw size={15} />
        Undo
      </div>
    </div>
  )
}

export const AnimatedCursor: React.FC<{
  x: number
  y: number
  clickProgress?: number // 0 = no click, 0..1 = expanding click ring
  opacity?: number
}> = ({ x, y, clickProgress = 0, opacity = 1 }) => {
  return (
    <div
      style={{
        position: 'absolute',
        left: x,
        top: y,
        opacity,
        pointerEvents: 'none',
        zIndex: 100
      }}
    >
      {clickProgress > 0 && clickProgress < 1 && (
        <div
          style={{
            position: 'absolute',
            left: -24 * clickProgress,
            top: -24 * clickProgress,
            width: 48 * clickProgress,
            height: 48 * clickProgress,
            borderRadius: 999,
            border: `2.5px solid ${COLORS.terracotta}`,
            opacity: 1 - clickProgress
          }}
        />
      )}
      <svg
        width="30"
        height="34"
        viewBox="0 0 24 28"
        fill="none"
        style={{ filter: 'drop-shadow(0 4px 10px rgba(0,0,0,0.6))' }}
      >
        <path
          d="M2.5 2L2.5 23L8 17.8L12 25.5L15.2 23.8L11.2 16.2L18.8 15.8L2.5 2Z"
          fill="#FFFFFF"
          stroke="#18181B"
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
      </svg>
    </div>
  )
}

export const FloatingCallout: React.FC<{
  eyebrow: string
  title: string
  subtitle: string
  opacity: number
  translateY?: number
  position?: 'bottom-left' | 'bottom-right' | 'top-left'
}> = ({ eyebrow, title, subtitle, opacity, translateY = 0, position = 'bottom-left' }) => {
  const posStyle: React.CSSProperties =
    position === 'bottom-left'
      ? { left: 56, bottom: 52 }
      : position === 'bottom-right'
        ? { right: 56, bottom: 52 }
        : { left: 56, top: 48 }

  return (
    <div
      style={{
        position: 'absolute',
        ...posStyle,
        opacity,
        transform: `translateY(${translateY}px)`,
        padding: '18px 24px',
        borderRadius: 20,
        backgroundColor: 'rgba(18, 18, 22, 0.88)',
        border: `1px solid ${COLORS.borderStrong}`,
        boxShadow: '0 20px 50px rgba(0,0,0,0.65)',
        backdropFilter: 'blur(14px)',
        maxWidth: 480,
        zIndex: 80
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          fontSize: 12,
          fontWeight: 700,
          letterSpacing: 1.2,
          textTransform: 'uppercase',
          color: '#FCA58C'
        }}
      >
        <span
          style={{
            width: 7,
            height: 7,
            borderRadius: 99,
            backgroundColor: COLORS.terracotta
          }}
        />
        {eyebrow}
      </div>
      <div
        style={{
          marginTop: 6,
          fontSize: 26,
          fontWeight: 800,
          letterSpacing: -0.6,
          color: '#FFFFFF'
        }}
      >
        {title}
      </div>
      <div style={{ marginTop: 4, fontSize: 15, color: COLORS.textMuted, lineHeight: 1.4 }}>
        {subtitle}
      </div>
    </div>
  )
}

export const AppWindowFrame: React.FC<{
  children: React.ReactNode
  cameraScale?: number
  cameraX?: number
  cameraY?: number
  opacity?: number
}> = ({ children, cameraScale = 1, cameraX = 0, cameraY = 0, opacity = 1 }) => {
  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        opacity,
        transform: `translate(${cameraX}px, ${cameraY}px) scale(${cameraScale})`,
        transformOrigin: '50% 50%'
      }}
    >
      <div
        style={{
          width: 1620,
          height: 920,
          borderRadius: 24,
          backgroundColor: COLORS.desk,
          border: `1.5px solid ${COLORS.borderStrong}`,
          boxShadow: '0 40px 120px rgba(0,0,0,0.8), 0 0 0 1px rgba(255,255,255,0.04)',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          position: 'relative',
          backgroundImage:
            'radial-gradient(rgba(255,255,255,0.055) 1.2px, transparent 1.2px)',
          backgroundSize: '22px 22px'
        }}
      >
        {children}
      </div>
    </div>
  )
}
