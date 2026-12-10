export type MediaServerProtocol = 'blossom' | 'nostrbuild'
export type ImagePurpose = 'post' | 'avatar' | 'banner'

export interface MediaServer {
  id: string
  url: string
  protocol: MediaServerProtocol
}

export interface ProcessedImage {
  blob: Blob
  mime: string
  width: number
  height: number
  sha256: string
}

export interface UploadedImage extends ProcessedImage {
  url: string
  size: number
}
