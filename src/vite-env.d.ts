/// <reference types="vite/client" />

interface VideoFrameCallbackMetadata {
  mediaTime: number;
  presentedFrames: number;
}

interface HTMLVideoElement {
  requestVideoFrameCallback(callback: (now: number, meta: VideoFrameCallbackMetadata) => void): number;
  cancelVideoFrameCallback(handle: number): void;
}
