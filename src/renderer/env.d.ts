/// <reference types="vite/client" />
import type { PostalBridge } from '@shared/types'

declare global {
  interface Window {
    postal: PostalBridge
  }
}
