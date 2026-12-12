import React from 'react'
import { Easing, Img, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from 'remotion'
import { CheckCircle2, Github, HardDrive, Mic, ShieldCheck } from 'lucide-react'
import {
  AppWindowFrame,
  DeskBackdrop,
  FolderRailColumn,
  PostalTopBar,
  VoiceActionBar
} from '../components/PostalDeskUI'
import { COLORS, FONT_MONO } from '../theme'

export const Scene6Outro: React.FC = () => {
  const frame = useCurrentFrame()
  const { fps } = useVideoConfig()

  // Phase A (0..66): Full desk races to Inbox Zero!
  const enterOpacity = interpolate(frame, [0, 10], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp'
  })
  const progressRamp = interpolate(frame, [0, 26], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: Easing.out(Easing.cubic)
  })
  const remaining = Math.round(interpolate(progressRamp, [0, 1], [1842, 0]))
  const sorted = 37412 - remaining
  const pct = Math.round(interpolate(progressRamp, [0, 1], [94, 100]))

  const zeroSpring = spring({
    frame: frame - 22,
    fps,
    config: { damping: 13, stiffness: 150 }
  })

  const deskFadeOut = interpolate(frame, [58, 72], [1, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp'
  })
  const deskScale = interpolate(frame, [58, 72], [1, 0.92], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp'
  })

  // Phase B (66..140): Clean end card lockup
  const endLogoSpring = spring({
    frame: frame - 68,
    fps,
    config: { damping: 14, stiffness: 150 }
  })
  const endTextSpring = spring({
    frame: frame - 78,
    fps,
    config: { damping: 16, stiffness: 140 }
  })
  const endBadgesSpring = spring({
    frame: frame - 88,
    fps,
    config: { damping: 17, stiffness: 130 }
  })
  const endUrlSpring = spring({
    frame: frame - 98,
    fps,
    config: { damping: 17, stiffness: 130 }
  })

  return (
    <DeskBackdrop
      glowColor={frame < 66 ? COLORS.emerald : COLORS.terracotta}
      glowOpacity={frame < 66 ? 0.16 : 0.22}
    >
      {/* Phase A: Inbox Zero Celebration inside Postal window */}
      {deskFadeOut > 0.01 && (
        <AppWindowFrame cameraScale={deskScale} opacity={enterOpacity * deskFadeOut}>
          <PostalTopBar
            remaining={remaining}
            stacks={remaining > 0 ? Math.max(1, Math.round(remaining / 12)) : 0}
            sorted={sorted}
            progressPct={pct}
            activeMode="strict"
          />
          <div style={{ flex: 1, display: 'flex', minHeight: 0 }}>
            <FolderRailColumn side="left" />
            <div
              style={{
                flex: 1,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center'
              }}
            >
              <div
                style={{
                  transform: `scale(${0.75 + 0.25 * zeroSpring})`,
                  opacity: zeroSpring,
                  padding: '48px 64px',
                  borderRadius: 32,
                  backgroundColor: 'rgba(24, 24, 28, 0.94)',
                  border: `1.5px solid rgba(16, 185, 129, 0.45)`,
                  boxShadow: '0 30px 90px rgba(16, 185, 129, 0.22)',
                  textAlign: 'center',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center'
                }}
              >
                <div
                  style={{
                    width: 72,
                    height: 72,
                    borderRadius: 22,
                    backgroundColor: 'rgba(16, 185, 129, 0.16)',
                    border: `1.5px solid rgba(16, 185, 129, 0.45)`,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: COLORS.emerald
                  }}
                >
                  <CheckCircle2 size={38} />
                </div>
                <div
                  style={{
                    marginTop: 22,
                    fontSize: 44,
                    fontWeight: 900,
                    letterSpacing: -1.4,
                    color: '#FFFFFF'
                  }}
                >
                  Inbox Zero!
                </div>
                <div style={{ marginTop: 8, fontSize: 18, color: COLORS.textMuted }}>
                  37,412 emails triaged &amp; synced cleanly to Gmail.
                </div>
              </div>
            </div>
            <FolderRailColumn side="right" />
          </div>
          <VoiceActionBar listening={false} frame={frame} />
        </AppWindowFrame>
      )}

      {/* Phase B: Hero Outro Lockup */}
      {frame >= 66 && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            textAlign: 'center'
          }}
        >
          <div
            style={{
              transform: `scale(${0.5 + 0.5 * endLogoSpring})`,
              opacity: endLogoSpring,
              padding: 16,
              borderRadius: 42,
              backgroundColor: 'rgba(217, 93, 57, 0.14)',
              border: '1.5px solid rgba(217, 93, 57, 0.42)',
              boxShadow: '0 28px 90px rgba(217, 93, 57, 0.4)'
            }}
          >
            <Img
              src={staticFile('postal-icon.png')}
              style={{ width: 148, height: 148, borderRadius: 30, display: 'block' }}
            />
          </div>

          <div
            style={{
              marginTop: 30,
              fontSize: 84,
              fontWeight: 900,
              letterSpacing: -3,
              color: '#FFFFFF',
              opacity: endTextSpring,
              transform: `translateY(${(1 - endTextSpring) * 24}px)`
            }}
          >
            Postal
          </div>

          <div
            style={{
              marginTop: 8,
              fontSize: 28,
              fontWeight: 500,
              color: COLORS.textMuted,
              opacity: endTextSpring,
              transform: `translateY(${(1 - endTextSpring) * 18}px)`
            }}
          >
            Stop going postal over your inbox.
          </div>

          {/* Trust pills */}
          <div
            style={{
              marginTop: 34,
              display: 'flex',
              alignItems: 'center',
              gap: 16,
              opacity: endBadgesSpring,
              transform: `translateY(${(1 - endBadgesSpring) * 18}px)`
            }}
          >
            {[
              { icon: <HardDrive size={18} />, label: '100% Local SQLite' },
              { icon: <Mic size={18} />, label: 'Offline Whisper Voice' },
              { icon: <ShieldCheck size={18} />, label: 'Open Source · MIT' }
            ].map((pill) => (
              <div
                key={pill.label}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 9,
                  padding: '12px 22px',
                  borderRadius: 999,
                  backgroundColor: 'rgba(28, 28, 33, 0.92)',
                  border: `1px solid ${COLORS.borderStrong}`,
                  fontSize: 17,
                  fontWeight: 600,
                  color: '#E4E4E7'
                }}
              >
                <span style={{ color: COLORS.terracotta, display: 'flex' }}>{pill.icon}</span>
                {pill.label}
              </div>
            ))}
          </div>

          {/* GitHub repo pill */}
          <div
            style={{
              marginTop: 34,
              display: 'inline-flex',
              alignItems: 'center',
              gap: 12,
              padding: '14px 28px',
              borderRadius: 999,
              backgroundColor: COLORS.terracotta,
              boxShadow: '0 14px 40px rgba(217, 93, 57, 0.45)',
              fontFamily: FONT_MONO,
              fontSize: 21,
              fontWeight: 700,
              color: '#FFFFFF',
              opacity: endUrlSpring,
              transform: `translateY(${(1 - endUrlSpring) * 16}px)`
            }}
          >
            <Github size={22} />
            github.com/mateusz-michalik/postal
          </div>
        </div>
      )}
    </DeskBackdrop>
  )
}
