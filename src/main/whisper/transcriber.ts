import path from 'path'
import type { WhisperState } from '@shared/types'

const WHISPER_MODEL_ID = 'onnx-community/whisper-tiny.en'

type AsrPipeline = (
  audio: Float32Array,
  options?: Record<string, unknown>
) => Promise<{ text?: string } | Array<{ text?: string }>>

export class LocalWhisperTranscriber {
  private state: WhisperState = { status: 'idle' }
  private transcriber: AsrPipeline | null = null
  private initPromise: Promise<WhisperState> | null = null
  private transcribeQueue: Promise<unknown> = Promise.resolve()

  constructor(
    private userDataDir: string,
    private onStateChange: (state: WhisperState) => void
  ) {}

  getState(): WhisperState {
    return this.state
  }

  private setState(next: WhisperState): void {
    this.state = next
    this.onStateChange(next)
  }

  async init(): Promise<WhisperState> {
    if (this.transcriber && this.state.status === 'ready') {
      return this.state
    }
    if (this.initPromise) {
      return this.initPromise
    }

    this.initPromise = (async () => {
      try {
        this.setState({ status: 'downloading', progress: 0 })

        const transformers = await import('@huggingface/transformers')
        transformers.env.cacheDir = path.join(this.userDataDir, 'whisper-models')
        transformers.env.allowLocalModels = true
        transformers.env.allowRemoteModels = true

        const fileProgress = new Map<string, { loaded: number; total: number }>()

        const pipe = await transformers.pipeline('automatic-speech-recognition', WHISPER_MODEL_ID, {
          dtype: 'q8',
          device: 'cpu',
          progress_callback: (info: {
            status?: string
            file?: string
            progress?: number
            loaded?: number
            total?: number
          }) => {
            if (info.status === 'progress' && info.file) {
              if (typeof info.loaded === 'number' && typeof info.total === 'number' && info.total > 0) {
                fileProgress.set(info.file, { loaded: info.loaded, total: info.total })
                let sumLoaded = 0
                let sumTotal = 0
                for (const fp of fileProgress.values()) {
                  sumLoaded += fp.loaded
                  sumTotal += fp.total
                }
                const pct = Math.min(99, Math.round((sumLoaded / sumTotal) * 100))
                this.setState({ status: 'downloading', progress: pct, file: info.file })
              } else if (typeof info.progress === 'number') {
                this.setState({
                  status: 'downloading',
                  progress: Math.min(99, Math.round(info.progress)),
                  file: info.file
                })
              }
            } else if (info.status === 'ready') {
              this.setState({ status: 'loading' })
            }
          }
        })

        this.transcriber = pipe as unknown as AsrPipeline
        this.setState({ status: 'ready', model: WHISPER_MODEL_ID })
        return this.state
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err)
        this.setState({ status: 'error', message })
        this.initPromise = null
        return this.state
      }
    })()

    return this.initPromise
  }

  async transcribe(pcm16k: Float32Array): Promise<{ text: string; durationMs: number }> {
    const run = async (): Promise<{ text: string; durationMs: number }> => {
      if (!this.transcriber) {
        const st = await this.init()
        if (st.status !== 'ready' || !this.transcriber) {
          throw new Error(st.status === 'error' ? st.message : 'Whisper model is not ready')
        }
      }

      const start = Date.now()
      const output = await this.transcriber(pcm16k, {
        max_new_tokens: 20,
        chunk_length_s: 10
      })

      const text = Array.isArray(output) ? output[0]?.text || '' : output?.text || ''
      return {
        text: text.trim(),
        durationMs: Date.now() - start
      }
    }

    const next = this.transcribeQueue.then(run, run)
    this.transcribeQueue = next.catch(() => undefined)
    return next
  }
}
