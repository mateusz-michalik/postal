import React from 'react'
import { Easing, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion'
import {
  AnimatedCursor,
  AppWindowFrame,
  DeskBackdrop,
  EmailCardStack,
  FloatingCallout,
  FolderRailColumn,
  PostalTopBar,
  VoiceActionBar,
  type ModeKey
} from '../components/PostalDeskUI'
import { COLORS } from '../theme'

const LOOSE_CARDS = [
  { item: 'USB-C 100W GaN Fast Charger', dx: -330, dy: -165, rot: -12 },
  { item: 'Anker MagGo Wireless Station', dx: 340, dy: -155, rot: 11 },
  { item: 'AeroPress Paper Micro-Filters', dx: -350, dy: 150, rot: -8 },
  { item: 'Logitech MX Master 3S Mouse', dx: 330, dy: 165, rot: 9 }
]

export const Scene2Stacking: React.FC = () => {
  const frame = useCurrentFrame()
  const { fps } = useVideoConfig()

  const enterOpacity = interpolate(frame, [0, 14], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp'
  })
  const exitOpacity = interpolate(frame, [163, 175], [1, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp'
  })

  // Loose cards magnetically collapse into the center stack between frames 16..52
  const collapse = spring({
    frame: frame - 18,
    fps,
    config: { damping: 14, stiffness: 110 }
  })

  // Smooth camera zoom up to the 4-Mode TopBar switcher (frames 64..158)
  const zoomIn = interpolate(frame, [66, 92], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: Easing.inOut(Easing.cubic)
  })
  const zoomOut = interpolate(frame, [150, 170], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: Easing.inOut(Easing.cubic)
  })
  const zoomFactor = Math.max(0, zoomIn - zoomOut)

  const cameraScale = 1 + zoomFactor * 0.56
  const cameraY = zoomFactor * 235
  const cameraX = zoomFactor * -40

  // Cycle active clustering mode as cursor clicks through Strict -> From -> Brand -> Smart
  let activeMode: ModeKey = 'strict'
  let badgeText = '28 similar · Shipping template'
  let badgeColor: string = COLORS.terracotta
  let stackCount = 3142
  if (frame >= 102 && frame < 118) {
    activeMode = 'sender'
    badgeText = '@ 32 from Amazon.com.au'
    badgeColor = COLORS.cobalt
    stackCount = 1890
  } else if (frame >= 118 && frame < 134) {
    activeMode = 'brand'
    badgeText = 'Amazon · Orders & Updates (41)'
    badgeColor = COLORS.violet
    stackCount = 1240
  } else if (frame >= 134) {
    activeMode = 'smart'
    badgeText = '✦ Shipping & Delivery · 148 emails'
    badgeColor = COLORS.terracotta
    stackCount = 412
  }

  // Cursor positions across the mode pills (in window-internal 1620x920 coordinates)
  const cursorX = interpolate(
    frame,
    [88, 100, 116, 132, 150],
    [840, 916, 996, 1076, 1076],
    { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }
  )
  const cursorY = interpolate(frame, [88, 100], [115, 32], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp'
  })
  const cursorOpacity = interpolate(frame, [84, 92, 150, 158], [0, 1, 1, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp'
  })

  const clickPulse = (hitFrame: number) =>
    frame >= hitFrame && frame < hitFrame + 14 ? (frame - hitFrame) / 14 : 0
  const clickProgress = Math.max(clickPulse(102), clickPulse(118), clickPulse(134))

  const calloutIn = spring({
    frame: frame - 78,
    fps,
    config: { damping: 16, stiffness: 140 }
  })

  return (
    <DeskBackdrop glowColor={COLORS.terracotta} glowOpacity={0.16}>
      <AppWindowFrame
        cameraScale={cameraScale}
        cameraX={cameraX}
        cameraY={cameraY}
        opacity={enterOpacity * exitOpacity}
      >
        <PostalTopBar
          remaining={37412}
          stacks={stackCount}
          sorted={0}
          progressPct={4}
          activeMode={activeMode}
        />

        <div style={{ flex: 1, display: 'flex', minHeight: 0, position: 'relative' }}>
          <FolderRailColumn side="left" />

          <div
            style={{
              flex: 1,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              position: 'relative'
            }}
          >
            {/* Loose cards collapsing magnetically into the stack */}
            {collapse < 0.99 &&
              LOOSE_CARDS.map((c, idx) => {
                const inv = 1 - collapse
                return (
                  <div
                    key={idx}
                    style={{
                      position: 'absolute',
                      transform: `translate(${c.dx * inv}px, ${c.dy * inv}px) rotate(${c.rot * inv}deg) scale(${0.78 + 0.22 * collapse})`,
                      opacity: Math.max(0, 1 - collapse * 1.15),
                      width: 480,
                      padding: '18px 22px',
                      borderRadius: 20,
                      backgroundColor: '#232329',
                      border: `1px solid ${COLORS.borderStrong}`,
                      boxShadow: '0 18px 40px rgba(0,0,0,0.45)',
                      pointerEvents: 'none'
                    }}
                  >
                    <div style={{ fontSize: 13, fontWeight: 700, color: COLORS.terracotta }}>
                      Amazon.com.au
                    </div>
                    <div style={{ fontSize: 16, fontWeight: 700, color: '#FFFFFF', marginTop: 4 }}>
                      Your Amazon.com.au order of “{c.item}” is on the way
                    </div>
                  </div>
                )
              })}

            {/* Main merged card stack */}
            <EmailCardStack
              badgeText={badgeText}
              badgeColor={badgeColor}
              attachmentSummary="1 with files · 1.6 MB"
              counterText="1/28"
              avatarInitials="AM"
              avatarColor={COLORS.terracotta}
              fromName="Amazon.com.au"
              fromEmail="ship-confirm@amazon.com.au"
              dateText="Today, 9:14 AM"
              subject='Your Amazon.com.au order of "USB-C 100W GaN Fast Charger" is on the way'
              snippet="Great news! Your package has left our Melbourne fulfilment centre and is scheduled to arrive tomorrow by 8:00 PM."
              style={{
                transform: `scale(${0.92 + 0.08 * collapse})`
              }}
            />
          </div>

          <FolderRailColumn side="right" />
        </div>

        <VoiceActionBar listening={false} frame={frame} />
        <AnimatedCursor
          x={cursorX}
          y={cursorY}
          clickProgress={clickProgress}
          opacity={cursorOpacity}
        />
      </AppWindowFrame>

      <FloatingCallout
        eyebrow="Smart Clustering"
        title="4-Mode Smart Stacking"
        subtitle="Switch anytime between Strict, From, Brand, and Smart intent buckets — turn 37,000 emails into a few hundred stacks."
        opacity={calloutIn * exitOpacity}
        translateY={(1 - calloutIn) * 26}
        position="bottom-left"
      />
    </DeskBackdrop>
  )
}
