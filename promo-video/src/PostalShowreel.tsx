import React from 'react'
import { AbsoluteFill, Sequence } from 'remotion'
import { Scene1Hook } from './scenes/Scene1Hook'
import { Scene2Stacking } from './scenes/Scene2Stacking'
import { Scene3Voice } from './scenes/Scene3Voice'
import { Scene4Outlier } from './scenes/Scene4Outlier'
import { Scene5FilterHotkeys } from './scenes/Scene5FilterHotkeys'
import { Scene6Outro } from './scenes/Scene6Outro'
import { COLORS } from './theme'

/**
 * 30-second (900 frames @ 30fps) Postal motion-graphics promo showreel.
 * Slight 5-frame cross-fade overlaps keep scene transitions smooth & cinematic.
 */
export const PostalShowreel: React.FC = () => {
  return (
    <AbsoluteFill style={{ backgroundColor: COLORS.bg }}>
      {/* 0:00.0 – 0:04.2 (125 frames) */}
      <Sequence from={0} durationInFrames={125}>
        <Scene1Hook />
      </Sequence>

      {/* 0:04.0 – 0:09.8 (175 frames) */}
      <Sequence from={120} durationInFrames={175}>
        <Scene2Stacking />
      </Sequence>

      {/* 0:09.7 – 0:15.8 (185 frames) */}
      <Sequence from={290} durationInFrames={185}>
        <Scene3Voice />
      </Sequence>

      {/* 0:15.7 – 0:20.8 (155 frames) */}
      <Sequence from={470} durationInFrames={155}>
        <Scene4Outlier />
      </Sequence>

      {/* 0:20.7 – 0:25.5 (145 frames) */}
      <Sequence from={620} durationInFrames={145}>
        <Scene5FilterHotkeys />
      </Sequence>

      {/* 0:25.3 – 0:30.0 (140 frames) */}
      <Sequence from={760} durationInFrames={140}>
        <Scene6Outro />
      </Sequence>
    </AbsoluteFill>
  )
}
