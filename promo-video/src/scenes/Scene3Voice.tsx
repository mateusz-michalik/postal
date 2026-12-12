import React from 'react'
import { Easing, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion'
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

export const Scene3Voice: React.FC = () => {
  const frame = useCurrentFrame()
  const { fps } = useVideoConfig()

  const enterOpacity = interpolate(frame, [0, 12], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp'
  })
  const exitOpacity = interpolate(frame, [173, 185], [1, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp'
  })

  // Gentle push-in centered on stack + voice bar + left Shopping pocket
  const camZoom = interpolate(frame, [0, 22], [1.0, 1.14], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: Easing.out(Easing.cubic)
  })

  // Voice activates at frame 20, says "Shopping" at frame 42, launches stack at frame 62
  const listening = frame >= 20
  const transcript = frame >= 42 && frame < 118 ? 'Shopping' : null

  const flyProgress = spring({
    frame: frame - 64,
    fps,
    config: { damping: 16, stiffness: 120, mass: 0.85 }
  })

  const stackX = interpolate(flyProgress, [0, 1], [0, -640])
  const stackY = interpolate(flyProgress, [0, 0.5, 1], [0, -145, -245])
  const stackScale = interpolate(flyProgress, [0, 1], [1, 0.24])
  const stackRot = interpolate(flyProgress, [0, 1], [0, -14])
  const stackOpacity = interpolate(flyProgress, [0, 0.82, 1], [1, 1, 0])

  // Shopping pocket springs when the stack lands (~frame 82)
  const hitSpring = spring({
    frame: frame - 80,
    fps,
    config: { damping: 10, stiffness: 220 }
  })
  const pocketHit = frame >= 78 && frame < 135
  const pocketScale = pocketHit ? 1 + Math.sin(Math.min(1, hitSpring) * Math.PI) * 0.08 : 1

  // Next stack ("Uber Receipts · 22 similar") sits underneath and rises immediately as Amazon launches
  const nextStackIn = spring({
    frame: frame - 66,
    fps,
    config: { damping: 15, stiffness: 140 }
  })

  // Undo toast slides up at frame 82
  const toastSpring = spring({
    frame: frame - 82,
    fps,
    config: { damping: 16, stiffness: 160 }
  })

  const movedYet = frame >= 82
  const calloutIn = spring({
    frame: frame - 16,
    fps,
    config: { damping: 16, stiffness: 130 }
  })

  return (
    <DeskBackdrop glowColor={COLORS.terracotta} glowOpacity={0.18}>
      <AppWindowFrame
        cameraScale={camZoom}
        cameraX={40}
        cameraY={-10}
        opacity={enterOpacity * exitOpacity}
      >
        <PostalTopBar
          remaining={movedYet ? 37384 : 37412}
          stacks={movedYet ? 3141 : 3142}
          sorted={movedYet ? 28 : 0}
          progressPct={movedYet ? 12 : 4}
          activeMode="strict"
        />

        <div style={{ flex: 1, display: 'flex', minHeight: 0, position: 'relative' }}>
          <FolderRailColumn
            side="left"
            highlightedId={pocketHit ? 'shopping' : null}
            pulseScale={pocketScale}
            countDelta={movedYet ? { shopping: 28 } : {}}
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
            {/* Next stack sitting underneath and rising to full scale as Amazon launches */}
            <div
              style={{
                position: 'absolute',
                opacity: 0.45 + 0.55 * nextStackIn,
                transform: `scale(${0.92 + 0.08 * nextStackIn}) translateY(${(1 - nextStackIn) * 18}px)`
              }}
            >
              <EmailCardStack
                badgeText="22 similar · Uber Receipts"
                badgeColor={COLORS.sage}
                counterText="1/22"
                avatarInitials="UR"
                avatarColor="#18181B"
                fromName="Uber Receipts"
                fromEmail="noreply@uber.com"
                dateText="Yesterday, 6:42 PM"
                subject="Your receipt from Uber - Trip to Melbourne Airport ($54.80)"
                snippet="Thanks for riding with Uber. Total charged: $54.80 AUD on Visa ending in 7712. Download your tax invoice inside."
              />
            </div>

            {/* Active Amazon stack launching into Shopping pocket */}
            {stackOpacity > 0.01 && (
              <div
                style={{
                  position: 'absolute',
                  transform: `translate(${stackX}px, ${stackY}px) rotate(${stackRot}deg) scale(${stackScale})`,
                  opacity: stackOpacity,
                  zIndex: 30
                }}
              >
                <EmailCardStack
                  badgeText="28 similar · Amazon Shipping"
                  badgeColor={COLORS.terracotta}
                  counterText="1/28"
                  avatarInitials="AM"
                  avatarColor={COLORS.terracotta}
                  fromName="Amazon.com.au"
                  fromEmail="ship-confirm@amazon.com.au"
                  dateText="Today, 9:14 AM"
                  subject='Your Amazon.com.au order of "USB-C 100W GaN Fast Charger" is on the way'
                  snippet="Great news! Your package has left our Melbourne fulfilment centre and is scheduled to arrive tomorrow by 8:00 PM."
                />
              </div>
            )}

            {/* Undo Toast */}
            {frame >= 80 && (
              <div
                style={{
                  position: 'absolute',
                  bottom: 24,
                  left: '50%',
                  transform: `translate(-50%, ${(1 - toastSpring) * 24}px)`,
                  opacity: toastSpring,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 14,
                  padding: '12px 20px',
                  borderRadius: 999,
                  backgroundColor: '#18181B',
                  border: `1px solid ${COLORS.borderStrong}`,
                  boxShadow: '0 16px 40px rgba(0,0,0,0.65)',
                  fontSize: 14,
                  fontWeight: 600,
                  color: '#FFFFFF',
                  zIndex: 50
                }}
              >
                <span
                  style={{
                    width: 10,
                    height: 10,
                    borderRadius: 99,
                    backgroundColor: COLORS.terracotta
                  }}
                />
                <span>Moved 28 emails → Shopping</span>
                <span
                  style={{
                    padding: '4px 10px',
                    borderRadius: 999,
                    backgroundColor: 'rgba(255,255,255,0.09)',
                    fontSize: 12,
                    fontFamily: FONT_MONO,
                    color: '#E4E4E7'
                  }}
                >
                  ⌘Z Undo
                </span>
              </div>
            )}
          </div>

          <FolderRailColumn side="right" />
        </div>

        <VoiceActionBar listening={listening} transcript={transcript} frame={frame} />
      </AppWindowFrame>

      <FloatingCallout
        eyebrow="100% Offline Voice"
        title="Just say the folder name."
        subtitle="Powered by local Whisper right on your machine. Zero audio ever leaves your computer."
        opacity={calloutIn * exitOpacity}
        translateY={(1 - calloutIn) * 24}
        position="bottom-right"
      />
    </DeskBackdrop>
  )
}
