import React from 'react'
import { Easing, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion'
import { Paperclip, Search, SlidersHorizontal, Sparkles } from 'lucide-react'
import {
  AppWindowFrame,
  DeskBackdrop,
  EmailCardStack,
  FloatingCallout,
  FolderRailColumn,
  PostalTopBar,
  VoiceActionBar
} from '../components/PostalDeskUI'
import { COLORS, FONT_MONO } from '../theme'

export const Scene5FilterHotkeys: React.FC = () => {
  const frame = useCurrentFrame()
  const { fps } = useVideoConfig()

  const enterOpacity = interpolate(frame, [0, 12], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp'
  })
  const exitOpacity = interpolate(frame, [133, 145], [1, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp'
  })

  // Filter bar slides down smoothly in frames 6..24
  const filterSlide = spring({
    frame: frame - 6,
    fps,
    config: { damping: 16, stiffness: 150 }
  })

  // Camera zooms gently toward the FilterBar + left Finances [2] pocket without clipping edges
  const camScale = interpolate(frame, [8, 30, 88, 112], [1.0, 1.11, 1.11, 1.04], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: Easing.inOut(Easing.cubic)
  })
  const camY = interpolate(frame, [8, 30, 88, 112], [0, 56, 56, 12], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: Easing.inOut(Easing.cubic)
  })

  // Typewriter effect for filter inputs
  const queryText = 'invoice, statement'
  const typedQuery = queryText.slice(
    0,
    Math.round(interpolate(frame, [18, 42], [0, queryText.length], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }))
  )
  const excludeText = 'promo'
  const typedExclude = excludeText.slice(
    0,
    Math.round(interpolate(frame, [44, 58], [0, excludeText.length], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }))
  )
  const filesActive = frame >= 60

  // Hotkey [2] press animation at frame 82 -> custom stack launches into Finances [2]
  const keyPress = frame >= 82 && frame < 98
  const flySpring = spring({
    frame: frame - 86,
    fps,
    config: { damping: 15, stiffness: 125 }
  })

  const stackX = interpolate(flySpring, [0, 1], [0, -640])
  const stackY = interpolate(flySpring, [0, 0.5, 1], [0, -80, -140])
  const stackScale = interpolate(flySpring, [0, 1], [1, 0.25])
  const stackRot = interpolate(flySpring, [0, 1], [0, -11])
  const stackOpacity = interpolate(flySpring, [0, 0.85, 1], [1, 1, 0])

  const hitSpring = spring({
    frame: frame - 102,
    fps,
    config: { damping: 10, stiffness: 220 }
  })
  const financesHit = frame >= 100
  const pocketScale = financesHit ? 1 + Math.sin(Math.min(1, hitSpring) * Math.PI) * 0.08 : 1

  const calloutIn = spring({
    frame: frame - 14,
    fps,
    config: { damping: 16, stiffness: 130 }
  })

  return (
    <DeskBackdrop glowColor={COLORS.sage} glowOpacity={0.18}>
      <AppWindowFrame
        cameraScale={camScale}
        cameraX={0}
        cameraY={camY}
        opacity={enterOpacity * exitOpacity}
      >
        <PostalTopBar
          remaining={financesHit ? 37315 : 37357}
          stacks={financesHit ? 3098 : 1}
          sorted={financesHit ? 97 : 55}
          progressPct={financesHit ? 24 : 15}
          activeMode="strict"
          filterOpen
          filterCount={filesActive ? 3 : typedExclude ? 2 : typedQuery ? 1 : 0}
        />

        {/* Visual Filter Bar sliding down */}
        <div
          style={{
            height: 76 * filterSlide,
            opacity: filterSlide,
            overflow: 'hidden',
            borderBottom: `1px solid ${COLORS.border}`,
            backgroundColor: 'rgba(28, 28, 33, 0.96)',
            padding: '0 24px',
            display: 'flex',
            alignItems: 'center',
            gap: 12,
            flexShrink: 0
          }}
        >
          {/* Has keywords */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              padding: '9px 14px',
              borderRadius: 12,
              backgroundColor: '#141417',
              border: `1.5px solid ${typedQuery ? COLORS.terracotta : COLORS.border}`,
              minWidth: 260,
              fontSize: 13.5
            }}
          >
            <Search size={14} color={COLORS.textMuted} />
            <span style={{ color: COLORS.textDim, fontSize: 12, fontWeight: 700 }}>HAS</span>
            <span style={{ color: '#FFFFFF', fontWeight: 600 }}>{typedQuery || 'keywords...'}</span>
          </div>

          {/* Exclude keywords */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              padding: '9px 14px',
              borderRadius: 12,
              backgroundColor: '#141417',
              border: `1.5px solid ${typedExclude ? COLORS.rose : COLORS.border}`,
              minWidth: 185,
              fontSize: 13.5
            }}
          >
            <span style={{ color: '#FDA4AF', fontSize: 12, fontWeight: 700 }}>EXCLUDE</span>
            <span style={{ color: '#FFFFFF', fontWeight: 600 }}>{typedExclude || 'words...'}</span>
          </div>

          {/* Files filter */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 7,
              padding: '9px 14px',
              borderRadius: 12,
              backgroundColor: filesActive ? COLORS.amberSoft : '#141417',
              border: `1.5px solid ${filesActive ? COLORS.amber : COLORS.border}`,
              color: filesActive ? '#FCD34D' : COLORS.textMuted,
              fontSize: 13,
              fontWeight: 700
            }}
          >
            <Paperclip size={14} />
            {filesActive ? 'With files' : 'Any files'}
          </div>

          {/* 1 Stack toggle */}
          <div
            style={{
              marginLeft: 'auto',
              display: 'flex',
              alignItems: 'center',
              gap: 10
            }}
          >
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                padding: '7px 14px',
                borderRadius: 999,
                backgroundColor: 'rgba(139, 92, 246, 0.2)',
                border: `1.5px solid ${COLORS.violet}`,
                color: '#DDD6FE',
                fontSize: 13,
                fontWeight: 700
              }}
            >
              <Sparkles size={13} />
              1 Custom Stack · 42 matches
            </span>
          </div>
        </div>

        <div style={{ flex: 1, display: 'flex', minHeight: 0, position: 'relative' }}>
          <FolderRailColumn
            side="left"
            highlightedId={financesHit ? 'finances' : null}
            pulseScale={pocketScale}
            countDelta={financesHit ? { shopping: 28, finances: 42 } : { shopping: 28 }}
          />

          <div
            style={{
              flex: 1,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              position: 'relative'
            }}
          >
            {stackOpacity > 0.01 && (
              <div
                style={{
                  transform: `translate(${stackX}px, ${stackY}px) rotate(${stackRot}deg) scale(${stackScale})`,
                  opacity: stackOpacity
                }}
              >
                <EmailCardStack
                  badgeText="✦ Custom Filter · 42 emails"
                  badgeColor={COLORS.violet}
                  attachmentSummary="42 with files · 11.4 MB"
                  counterText="1/42"
                  avatarInitials="AB"
                  avatarColor={COLORS.sage}
                  fromName="Aussie Broadband"
                  fromEmail="billing@aussiebroadband.com.au"
                  dateText="4 days ago"
                  labelTag={{ name: 'tax-2025', color: COLORS.teal }}
                  subject="Invoice #ABB-2026-9901 for your NBN 100/20 service"
                  snippet="Your monthly tax invoice of $89.00 AUD has been paid via AutoPay. PDF invoice attached."
                  attachments={[{ filename: 'ABB-2026-9901.pdf', size: '142 KB' }]}
                />
              </div>
            )}

            {/* Tactile Hotkey [2] press indicator positioned cleanly on left side */}
            {frame >= 74 && frame < 118 && (
              <div
                style={{
                  position: 'absolute',
                  bottom: 34,
                  left: 34,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 14,
                  padding: '12px 18px',
                  borderRadius: 18,
                  backgroundColor: '#18181B',
                  border: `1.5px solid ${keyPress ? COLORS.sage : COLORS.borderStrong}`,
                  boxShadow: keyPress
                    ? '0 0 34px rgba(46, 125, 107, 0.55)'
                    : '0 14px 36px rgba(0,0,0,0.55)'
                }}
              >
                <div
                  style={{
                    width: 44,
                    height: 44,
                    borderRadius: 11,
                    backgroundColor: keyPress ? COLORS.sage : '#27272A',
                    border: `1.5px solid ${keyPress ? '#6EE7B7' : COLORS.borderStrong}`,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontFamily: FONT_MONO,
                    fontSize: 22,
                    fontWeight: 900,
                    color: '#FFFFFF',
                    transform: keyPress ? 'translateY(3px) scale(0.94)' : 'translateY(0)'
                  }}
                >
                  2
                </div>
                <div>
                  <div style={{ fontSize: 15, fontWeight: 700, color: '#FFFFFF' }}>
                    Move 42 → Finances
                  </div>
                  <div style={{ fontSize: 12, color: COLORS.textMuted }}>
                    Custom 1–9 folder hotkeys
                  </div>
                </div>
              </div>
            )}
          </div>

          <FolderRailColumn side="right" />
        </div>

        <VoiceActionBar listening={false} frame={frame} />
      </AppWindowFrame>

      <FloatingCallout
        eyebrow="Filter Bar (F) + Hotkeys"
        title="Custom stacks in seconds."
        subtitle="Include, exclude, filter by files or age — then file all 42 matching emails with a single keypress."
        opacity={calloutIn * exitOpacity}
        translateY={(1 - calloutIn) * 24}
        position="bottom-right"
      />
    </DeskBackdrop>
  )
}
