import React from 'react'
import { Easing, Img, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from 'remotion'
import { COLORS, FONT_MONO } from '../theme'
import { DeskBackdrop } from '../components/PostalDeskUI'

const CLUTTER_ITEMS = [
  { sender: 'Amazon.com.au', subj: 'Your order of USB-C Charger is on the way', x: 180, y: 180, rot: -5, delay: 4 },
  { sender: 'Uber Receipts', subj: 'Your Thursday evening trip ($24.80)', x: 1260, y: 150, rot: 4, delay: 8 },
  { sender: 'LinkedIn', subj: 'You appeared in 42 searches this week', x: 120, y: 740, rot: 3, delay: 12 },
  { sender: 'JB Hi-Fi Deals', subj: 'FLASH SALE: 48 Hours Only — 60% Off!', x: 1290, y: 760, rot: -4, delay: 15 },
  { sender: 'Aussie Broadband', subj: 'Invoice #ABB-2026-9901 is ready', x: 310, y: 840, rot: -2, delay: 19 },
  { sender: 'eBay Australia', subj: 'Dispatched: Mechanical Keyboard Switches', x: 1180, y: 270, rot: 6, delay: 22 },
  { sender: 'Security Alert', subj: 'Your 6-digit verification code is 849201', x: 210, y: 310, rot: -7, delay: 26 },
  { sender: 'Qantas Frequent Flyer', subj: 'Monthly points statement — March 2026', x: 1230, y: 630, rot: 3, delay: 29 }
]

export const Scene1Hook: React.FC = () => {
  const frame = useCurrentFrame()
  const { fps } = useVideoConfig()

  // Phase A (0..56): Inbox chaos counter accelerating to 37,412
  const countProgress = interpolate(frame, [0, 50], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: Easing.out(Easing.exp)
  })
  const unreadCount = Math.round(142 + countProgress * (37412 - 142))

  const chaosFadeOut = interpolate(frame, [50, 62], [1, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp'
  })
  const chaosScale = interpolate(frame, [50, 62], [1, 0.86], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp'
  })

  // Phase B (56..125): Postal mascot + kinetic headline slam in
  const logoSpring = spring({
    frame: frame - 56,
    fps,
    config: { damping: 13, stiffness: 170, mass: 0.9 }
  })
  const headlineSpring = spring({
    frame: frame - 66,
    fps,
    config: { damping: 16, stiffness: 150 }
  })
  const subSpring = spring({
    frame: frame - 78,
    fps,
    config: { damping: 18, stiffness: 130 }
  })

  const exitOpacity = interpolate(frame, [114, 125], [1, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp'
  })

  return (
    <DeskBackdrop
      glowColor={frame < 56 ? COLORS.rose : COLORS.terracotta}
      glowOpacity={frame < 56 ? 0.14 : 0.22}
    >
      <div style={{ width: '100%', height: '100%', opacity: exitOpacity, position: 'relative' }}>
        {/* Phase A: Inbox Chaos */}
        {chaosFadeOut > 0.01 && (
          <div
            style={{
              position: 'absolute',
              inset: 0,
              opacity: chaosFadeOut,
              transform: `scale(${chaosScale})`
            }}
          >
            {CLUTTER_ITEMS.map((item, idx) => {
              const s = spring({
                frame: frame - item.delay,
                fps,
                config: { damping: 14, stiffness: 140 }
              })
              return (
                <div
                  key={idx}
                  style={{
                    position: 'absolute',
                    left: item.x,
                    top: item.y,
                    transform: `scale(${0.7 + 0.3 * s}) rotate(${item.rot}deg)`,
                    opacity: s * 0.72,
                    padding: '13px 18px',
                    borderRadius: 16,
                    backgroundColor: 'rgba(28, 28, 33, 0.9)',
                    border: `1px solid ${COLORS.borderStrong}`,
                    boxShadow: '0 16px 36px rgba(0,0,0,0.45)',
                    maxWidth: 440
                  }}
                >
                  <div style={{ fontSize: 13, fontWeight: 700, color: '#E4E4E7' }}>
                    {item.sender}
                  </div>
                  <div style={{ fontSize: 13, color: COLORS.textMuted, marginTop: 2 }}>
                    {item.subj}
                  </div>
                </div>
              )
            })}

            {/* Center ticking unread counter */}
            <div
              style={{
                position: 'absolute',
                inset: 0,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center'
              }}
            >
              <div
                style={{
                  padding: '8px 18px',
                  borderRadius: 999,
                  backgroundColor: 'rgba(225, 29, 72, 0.16)',
                  border: '1px solid rgba(225, 29, 72, 0.45)',
                  color: '#FDA4AF',
                  fontSize: 15,
                  fontWeight: 700,
                  letterSpacing: 1.4,
                  textTransform: 'uppercase'
                }}
              >
                Gmail Inbox
              </div>
              <div
                style={{
                  marginTop: 14,
                  fontSize: 148,
                  fontWeight: 900,
                  letterSpacing: -5,
                  fontVariantNumeric: 'tabular-nums',
                  fontFamily: FONT_MONO,
                  color: '#FFFFFF',
                  textShadow: '0 12px 50px rgba(225, 29, 72, 0.35)'
                }}
              >
                {unreadCount.toLocaleString()}
              </div>
              <div style={{ fontSize: 28, fontWeight: 600, color: COLORS.textMuted, marginTop: -8 }}>
                emails waiting to be sorted...
              </div>
            </div>
          </div>
        )}

        {/* Phase B: Postal Hero Slam */}
        {frame >= 54 && (
          <div
            style={{
              position: 'absolute',
              inset: 0,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '0 120px',
              textAlign: 'center'
            }}
          >
            <div
              style={{
                transform: `scale(${0.35 + 0.65 * logoSpring})`,
                opacity: logoSpring,
                padding: 14,
                borderRadius: 38,
                backgroundColor: 'rgba(217, 93, 57, 0.14)',
                border: '1.5px solid rgba(217, 93, 57, 0.4)',
                boxShadow: '0 28px 80px rgba(217, 93, 57, 0.38)'
              }}
            >
              <Img
                src={staticFile('postal-icon.png')}
                style={{ width: 136, height: 136, borderRadius: 28, display: 'block' }}
              />
            </div>

            <div
              style={{
                marginTop: 34,
                fontSize: 78,
                fontWeight: 850,
                letterSpacing: -2.6,
                lineHeight: 1.06,
                color: '#FFFFFF',
                opacity: headlineSpring,
                transform: `translateY(${(1 - headlineSpring) * 34}px)`
              }}
            >
              Stop going <span style={{ color: COLORS.terracotta }}>postal</span> over your inbox.
            </div>

            <div
              style={{
                marginTop: 20,
                fontSize: 28,
                fontWeight: 500,
                color: COLORS.textMuted,
                opacity: subSpring,
                transform: `translateY(${(1 - subSpring) * 20}px)`
              }}
            >
              Meet <strong style={{ color: '#FFFFFF' }}>Postal</strong> — the local-first,
              voice-powered Gmail sorting desk.
            </div>
          </div>
        )}
      </div>
    </DeskBackdrop>
  )
}
