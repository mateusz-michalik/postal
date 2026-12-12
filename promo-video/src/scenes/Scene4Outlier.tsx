import React from 'react'
import { Easing, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion'
import { ShieldAlert } from 'lucide-react'
import {
  AnimatedCursor,
  AppWindowFrame,
  DeskBackdrop,
  EmailCardStack,
  FloatingCallout,
  FolderRailColumn,
  PostalTopBar,
  VoiceActionBar
} from '../components/PostalDeskUI'
import { COLORS, FONT_MONO } from '../theme'

export const Scene4Outlier: React.FC = () => {
  const frame = useCurrentFrame()
  const { fps } = useVideoConfig()

  const enterOpacity = interpolate(frame, [0, 12], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp'
  })
  const exitOpacity = interpolate(frame, [143, 155], [1, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp'
  })

  // Tight zoom onto the center card stack to showcase attachment badges & Pull Out (E)
  const zoomIn = interpolate(frame, [0, 20], [1.14, 1.44], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: Easing.out(Easing.cubic)
  })
  const zoomPullBack = interpolate(frame, [96, 118], [0, 0.24], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: Easing.inOut(Easing.cubic)
  })
  const cameraScale = zoomIn - zoomPullBack

  // Thumb from 1/28 -> 2/28 -> 3/28 (where Sony Warranty Tax Invoice appears at frame 24)
  const isOutlierVisible = frame >= 22

  // Cursor moves to "Pull out" button & clicks at frame 62
  const cursorX = interpolate(frame, [30, 58], [980, 1082], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp'
  })
  const cursorY = interpolate(frame, [30, 58], [430, 294], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp'
  })
  const cursorOpacity = interpolate(frame, [26, 34, 82, 92], [0, 1, 1, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp'
  })
  const clickProgress = frame >= 62 && frame < 76 ? (frame - 62) / 14 : 0

  // Outlier card glides safely aside (frames 66..96)
  const pullOutSpring = spring({
    frame: frame - 66,
    fps,
    config: { damping: 15, stiffness: 130 }
  })

  // Remaining 27 generic shipping updates launch down to Trash at frame 104
  const trashSpring = spring({
    frame: frame - 104,
    fps,
    config: { damping: 16, stiffness: 130 }
  })

  const remainingY = interpolate(trashSpring, [0, 1], [0, 440])
  const remainingScale = interpolate(trashSpring, [0, 1], [1, 0.28])
  const remainingOpacity = interpolate(trashSpring, [0, 0.85, 1], [1, 1, 0])

  const calloutIn = spring({
    frame: frame - 16,
    fps,
    config: { damping: 16, stiffness: 130 }
  })

  return (
    <DeskBackdrop glowColor={COLORS.amber} glowOpacity={0.14}>
      <AppWindowFrame
        cameraScale={cameraScale}
        cameraX={0}
        cameraY={-18}
        opacity={enterOpacity * exitOpacity}
      >
        <PostalTopBar
          remaining={37384}
          stacks={3141}
          sorted={28}
          progressPct={12}
          activeMode="strict"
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
            {/* Remaining 27 stack behind the outlier card */}
            {frame >= 64 && remainingOpacity > 0.01 && (
              <div
                style={{
                  position: 'absolute',
                  transform: `translateY(${remainingY}px) scale(${remainingScale})`,
                  opacity: remainingOpacity,
                  zIndex: 15
                }}
              >
                <EmailCardStack
                  badgeText="27 similar · Shipping Updates"
                  badgeColor={COLORS.terracotta}
                  counterText="1/27"
                  avatarInitials="AM"
                  avatarColor={COLORS.terracotta}
                  fromName="Amazon.com.au"
                  fromEmail="ship-confirm@amazon.com.au"
                  dateText="3 days ago"
                  subject='Your Amazon.com.au order of "OXO Good Grips Salad Spinner" was delivered'
                  snippet="Your parcel was left in a safe place near the front porch. Rate your delivery experience."
                  stackDepth={3}
                />
              </div>
            )}

            {/* Main card showing Sony Warranty outlier, peeling safely aside when Pull Out (E) is clicked */}
            <div
              style={{
                position: 'absolute',
                transform: `translate(${interpolate(pullOutSpring, [0, 1], [0, 390])}px, ${interpolate(pullOutSpring, [0, 1], [0, -175])}px) scale(${interpolate(pullOutSpring, [0, 1], [1, 0.52])}) rotate(${interpolate(pullOutSpring, [0, 1], [0, 4])}deg)`,
                opacity: interpolate(pullOutSpring, [0, 0.9, 1], [1, 0.96, 0.94]),
                zIndex: 30
              }}
            >
              <EmailCardStack
                badgeText={
                  frame >= 66
                    ? 'Saved aside · 1 standalone email'
                    : isOutlierVisible
                      ? '28 similar · Outlier detected'
                      : '28 similar · Amazon Shipping'
                }
                badgeColor={isOutlierVisible ? COLORS.amber : COLORS.terracotta}
                attachmentSummary={isOutlierVisible ? '2 attachments · 1.6 MB' : undefined}
                counterText={isOutlierVisible ? '3/28' : '1/28'}
                avatarInitials="AM"
                avatarColor={isOutlierVisible ? COLORS.ochre : COLORS.terracotta}
                fromName="Amazon.com.au"
                fromEmail="ship-confirm@amazon.com.au"
                dateText="12 Feb 2026"
                subject={
                  isOutlierVisible
                    ? 'Important: Warranty & Tax Invoice — Sony WH-1000XM5 Headphones'
                    : 'Your Amazon.com.au order of "Kinto Travel Tumbler" is on the way'
                }
                snippet={
                  isOutlierVisible
                    ? 'Please retain this 24-month extended warranty certificate and official GST tax invoice ($549.00 AUD) for future claims.'
                    : 'Great news! Your package is out for delivery with our courier partner today.'
                }
                attachments={
                  isOutlierVisible
                    ? [
                        { filename: 'Sony_WH1000XM5_TaxInvoice.pdf', size: '245 KB' },
                        { filename: 'Warranty_Certificate_24mo.pdf', size: '1.4 MB' }
                      ]
                    : []
                }
                highlightPullOut={frame >= 56 && frame < 80}
                highlightWarning={isOutlierVisible}
                stackDepth={frame >= 66 ? 1 : 3}
              />

              {/* Saved-aside confirmation badge */}
              {frame >= 74 && (
                <div
                  style={{
                    position: 'absolute',
                    top: -22,
                    right: 22,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 8,
                    padding: '8px 16px',
                    borderRadius: 999,
                    backgroundColor: '#064E3B',
                    border: `1.5px solid ${COLORS.emerald}`,
                    color: '#A7F3D0',
                    fontSize: 16,
                    fontWeight: 800,
                    boxShadow: '0 10px 30px rgba(16,185,129,0.4)'
                  }}
                >
                  <ShieldAlert size={18} />
                  Protected from bulk Trash
                </div>
              )}
            </div>

            {/* Keycap flash "E" */}
            {frame >= 62 && frame < 94 && (
              <div
                style={{
                  position: 'absolute',
                  top: 72,
                  left: 44,
                  padding: '8px 14px',
                  borderRadius: 12,
                  backgroundColor: '#18181B',
                  border: `1.5px solid ${COLORS.terracotta}`,
                  fontFamily: FONT_MONO,
                  fontSize: 15,
                  fontWeight: 800,
                  color: '#FFFFFF',
                  boxShadow: '0 8px 24px rgba(217,93,57,0.35)'
                }}
              >
                E · Pull out outlier
              </div>
            )}
          </div>

          <FolderRailColumn side="right" />
        </div>

        <VoiceActionBar
          listening={frame >= 96}
          transcript={frame >= 98 && frame < 138 ? 'Delete' : null}
          highlightTrash={frame >= 104 && frame < 142}
          frame={frame}
        />

        <AnimatedCursor
          x={cursorX}
          y={cursorY}
          clickProgress={clickProgress}
          opacity={cursorOpacity}
        />
      </AppWindowFrame>

      <FloatingCallout
        eyebrow="Attachments & Outlier Safety"
        title="Spot invoices. Pull them out."
        subtitle="Attachment sizes & filenames show right on the card — hit E to protect an outlier before sweeping the rest."
        opacity={calloutIn * exitOpacity}
        translateY={(1 - calloutIn) * 24}
        position="bottom-left"
      />
    </DeskBackdrop>
  )
}
