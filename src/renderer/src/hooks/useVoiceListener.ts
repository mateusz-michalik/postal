import { useCallback, useEffect, useRef, useState } from 'react'
import { matchVoiceCommand } from '@shared/voiceMatcher'
import type { FolderLabel, VoiceMatchResult, WhisperState } from '@shared/types'

const TARGET_SAMPLE_RATE = 16000
const PRE_ROLL_SAMPLES = Math.floor(TARGET_SAMPLE_RATE * 0.32) // 320ms pre-roll
const MIN_SPEECH_MS = 160
const SILENCE_HANGOVER_MS = 540
const MAX_UTTERANCE_MS = 4200

function resampleTo16k(input: Float32Array, inputRate: number): Float32Array {
  if (inputRate === TARGET_SAMPLE_RATE) return input
  const ratio = inputRate / TARGET_SAMPLE_RATE
  const outLength = Math.floor(input.length / ratio)
  const out = new Float32Array(outLength)
  for (let i = 0; i < outLength; i++) {
    const srcIdx = i * ratio
    const low = Math.floor(srcIdx)
    const high = Math.min(low + 1, input.length - 1)
    const frac = srcIdx - low
    out[i] = input[low] * (1 - frac) + input[high] * frac
  }
  return out
}

function concatFloat32(chunks: Float32Array[]): Float32Array {
  let total = 0
  for (const c of chunks) total += c.length
  const out = new Float32Array(total)
  let offset = 0
  for (const c of chunks) {
    out.set(c, offset)
    offset += c.length
  }
  return out
}

export interface UseVoiceListenerOptions {
  folders: FolderLabel[]
  enabled: boolean
  onCommand: (match: VoiceMatchResult) => void
}

export function useVoiceListener({ folders, enabled, onCommand }: UseVoiceListenerOptions) {
  const [whisperState, setWhisperState] = useState<WhisperState>({ status: 'idle' })
  const [micActive, setMicActive] = useState(false)
  const [isSpeaking, setIsSpeaking] = useState(false)
  const [isTranscribing, setIsTranscribing] = useState(false)
  const [audioLevel, setAudioLevel] = useState(0)
  const [lastResult, setLastResult] = useState<(VoiceMatchResult & { timestamp: number }) | null>(null)
  const [micError, setMicError] = useState<string | null>(null)

  const foldersRef = useRef(folders)
  const onCommandRef = useRef(onCommand)
  foldersRef.current = folders
  onCommandRef.current = onCommand

  const audioCtxRef = useRef<AudioContext | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const processorRef = useRef<ScriptProcessorNode | null>(null)
  const activeSessionRef = useRef(0)

  // Subscribe to main-process Whisper download/load status
  useEffect(() => {
    let mounted = true
    window.postal.getWhisperStatus().then((st) => {
      if (mounted) setWhisperState(st)
    })
    const unsub = window.postal.onWhisperStatus((st) => {
      if (mounted) setWhisperState(st)
    })
    return () => {
      mounted = false
      unsub()
    }
  }, [])

  const stopAudio = useCallback(() => {
    activeSessionRef.current++
    if (processorRef.current) {
      try {
        processorRef.current.disconnect()
      } catch {
        // ignore
      }
      processorRef.current = null
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => undefined)
      audioCtxRef.current = null
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) track.stop()
      streamRef.current = null
    }
    setMicActive(false)
    setIsSpeaking(false)
    setAudioLevel(0)
  }, [])

  useEffect(() => {
    if (!enabled) {
      stopAudio()
      return
    }

    const sessionId = ++activeSessionRef.current
    setMicError(null)

    const start = async () => {
      try {
        // 1. Initialize offline Whisper model first (downloads once on first use)
        const st = await window.postal.initWhisper()
        if (activeSessionRef.current !== sessionId) return
        if (st.status === 'error') {
          setMicError(st.message)
          return
        }

        // 2. Open microphone
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            channelCount: 1,
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true
          }
        })
        if (activeSessionRef.current !== sessionId) {
          stream.getTracks().forEach((t) => t.stop())
          return
        }
        streamRef.current = stream

        const audioCtx = new AudioContext()
        audioCtxRef.current = audioCtx
        const source = audioCtx.createMediaStreamSource(stream)
        // 2048 samples at 48kHz ~= 42ms frames — snappy VAD without excess CPU
        const processor = audioCtx.createScriptProcessor(2048, 1, 1)
        processorRef.current = processor

        // VAD state kept inside closure for zero React re-render overhead per frame
        let noiseFloor = 0.008
        let speaking = false
        let speechStartMs = 0
        let lastVoiceMs = 0
        let preRoll = new Float32Array(0)
        let speechChunks: Float32Array[] = []
        let lastUiLevelTs = 0

        const finalizeUtterance = async (pcm: Float32Array) => {
          if (activeSessionRef.current !== sessionId) return
          // Require meaningful energy in final clip
          setIsTranscribing(true)
          try {
            const folderNames = foldersRef.current.map((f) => f.name)
            const { text } = await window.postal.transcribeAudio(pcm, folderNames)
            if (activeSessionRef.current !== sessionId) return
            const match = matchVoiceCommand(text, foldersRef.current)
            if (match.normalizedTranscript) {
              setLastResult({ ...match, timestamp: Date.now() })
            }
            if (match.matched) {
              onCommandRef.current(match)
            }
          } catch (err) {
            console.error('Local Whisper transcription failed:', err)
          } finally {
            if (activeSessionRef.current === sessionId) {
              setIsTranscribing(false)
            }
          }
        }

        processor.onaudioprocess = (event) => {
          if (activeSessionRef.current !== sessionId) return
          const rawChannel = event.inputBuffer.getChannelData(0)
          const pcm16 = resampleTo16k(rawChannel, audioCtx.sampleRate)

          // Compute RMS amplitude
          let sumSq = 0
          for (let i = 0; i < pcm16.length; i++) {
            sumSq += pcm16[i] * pcm16[i]
          }
          const rms = Math.sqrt(sumSq / Math.max(1, pcm16.length))
          const now = performance.now()

          // Throttle UI meter updates to ~20fps
          if (now - lastUiLevelTs > 50) {
            lastUiLevelTs = now
            setAudioLevel(Math.min(1, rms * 11))
          }

          const onsetThreshold = Math.max(0.014, noiseFloor * 2.7)
          const continueThreshold = Math.max(0.01, noiseFloor * 1.9)

          if (!speaking) {
            // Adapt ambient noise floor slowly during silence
            noiseFloor = noiseFloor * 0.96 + Math.min(rms, 0.04) * 0.04

            // Maintain rolling 320ms pre-roll buffer
            const combined = new Float32Array(preRoll.length + pcm16.length)
            combined.set(preRoll, 0)
            combined.set(pcm16, preRoll.length)
            if (combined.length > PRE_ROLL_SAMPLES) {
              preRoll = combined.slice(combined.length - PRE_ROLL_SAMPLES)
            } else {
              preRoll = combined
            }

            if (rms > onsetThreshold) {
              speaking = true
              speechStartMs = now
              lastVoiceMs = now
              speechChunks = [preRoll.slice(), pcm16.slice()]
              setIsSpeaking(true)
            }
          } else {
            speechChunks.push(pcm16.slice())
            if (rms > continueThreshold) {
              lastVoiceMs = now
            }

            const utteranceMs = now - speechStartMs
            const silenceMs = now - lastVoiceMs

            if (silenceMs >= SILENCE_HANGOVER_MS || utteranceMs >= MAX_UTTERANCE_MS) {
              speaking = false
              setIsSpeaking(false)
              const spokenDuration = lastVoiceMs - speechStartMs
              const clip = concatFloat32(speechChunks)
              speechChunks = []
              preRoll = new Float32Array(0)

              if (spokenDuration >= MIN_SPEECH_MS) {
                void finalizeUtterance(clip)
              }
            }
          }
        }

        // Connect through a muted gain node so ScriptProcessor fires without audio feedback
        const silentGain = audioCtx.createGain()
        silentGain.gain.value = 0
        source.connect(processor)
        processor.connect(silentGain)
        silentGain.connect(audioCtx.destination)

        setMicActive(true)
      } catch (err) {
        if (activeSessionRef.current !== sessionId) return
        const msg = err instanceof Error ? err.message : String(err)
        setMicError(
          msg.toLowerCase().includes('denied') || msg.toLowerCase().includes('permission')
            ? 'Microphone access was denied. Enable it in System Settings → Privacy & Security → Microphone.'
            : msg
        )
        stopAudio()
      }
    }

    void start()
    return () => stopAudio()
  }, [enabled, stopAudio])

  return {
    whisperState,
    micActive,
    isSpeaking,
    isTranscribing,
    audioLevel,
    lastResult,
    micError
  }
}
