import React from 'react'
import { Composition } from 'remotion'
import { PostalShowreel } from './PostalShowreel'

export const RemotionRoot: React.FC = () => {
  return (
    <Composition
      id="PostalShowreel"
      component={PostalShowreel}
      durationInFrames={900}
      fps={30}
      width={1920}
      height={1080}
    />
  )
}
