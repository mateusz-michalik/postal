import path from 'path'
import type { WhisperState } from '@shared/types'
import { ensurePinnedModel, WHISPER_MANIFEST } from './pinnedModel'

const WHISPER_MODEL_ID = WHISPER_MANIFEST.modelId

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
    private onStateChange: (state: WhisperState) => void,
    /** Optional pre-verified model copy shipped with the installer. */
    private bundledModelsRoot?: string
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

        // Fetch (or reuse) the hash-verified copy of the pinned model revision.
        const totalBytes = WHISPER_MANIFEST.files.reduce((sum, f) => sum + f.size, 0)
        const fileProgress = new Map<string, number>()
        const modelsRoot = await ensurePinnedModel({
          bundledRoot: this.bundledModelsRoot,
          downloadRoot: path.join(this.userDataDir, 'whisper-models'),
          onProgress: ({ file, loaded }) => {
            fileProgress.set(file, loaded)
            let sum = 0
            for (const v of fileProgress.values()) sum += v
            this.setState({
              status: 'downloading',
              progress: Math.min(99, Math.round((sum / totalBytes) * 100)),
              file
            })
          }
        })
        this.setState({ status: 'loading' })

        const transformers = await import('@huggingface/transformers')
        // Load only the verified local files; never reach out to the Hub from here.
        transformers.env.allowRemoteModels = false
        transformers.env.allowLocalModels = true
        transformers.env.localModelPath = modelsRoot + path.sep
        transformers.env.useFSCache = false

        const pipe = await transformers.pipeline('automatic-speech-recognition', WHISPER_MODEL_ID, {
          dtype: 'q8',
          device: 'cpu',
          local_files_only: true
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
