const NETSCAPE_APPLICATION = new TextEncoder().encode('NETSCAPE2.0')

export interface SanitizedGif {
  bytes: Uint8Array<ArrayBuffer>
  width: number
  height: number
  animated: boolean
}

export function stripGifMetadata(bytes: Uint8Array): SanitizedGif {
  if (
    bytes.length < 14 ||
    !['GIF87a', 'GIF89a'].includes(readAscii(bytes, 0, 6))
  ) {
    throw new Error('El archivo GIF está incompleto o dañado.')
  }

  const width = bytes[6] | (bytes[7] << 8)
  const height = bytes[8] | (bytes[9] << 8)
  let offset = 13
  const screenPacked = bytes[10]
  if (screenPacked & 0x80) {
    offset += 3 * 2 ** ((screenPacked & 0x07) + 1)
  }
  if (offset > bytes.length) {
    throw new Error('El archivo GIF está incompleto o dañado.')
  }

  const retainedBlocks: Uint8Array[] = [bytes.subarray(0, offset)]
  let frameCount = 0
  let hasTrailer = false

  while (offset < bytes.length) {
    const start = offset
    const introducer = bytes[offset]
    offset += 1

    if (introducer === 0x3b) {
      retainedBlocks.push(bytes.subarray(start, offset))
      hasTrailer = true
      break
    }

    if (introducer === 0x2c) {
      if (offset + 9 > bytes.length) {
        throw new Error('El archivo GIF está incompleto o dañado.')
      }
      frameCount += 1
      const packed = bytes[offset + 8]
      offset += 9
      if (packed & 0x80) {
        offset += 3 * 2 ** ((packed & 0x07) + 1)
      }
      if (offset >= bytes.length) {
        throw new Error('El archivo GIF está incompleto o dañado.')
      }
      offset += 1
      offset = readSubBlocks(bytes, offset)
      retainedBlocks.push(bytes.subarray(start, offset))
      continue
    }

    if (introducer !== 0x21 || offset >= bytes.length) {
      throw new Error('El archivo GIF está incompleto o dañado.')
    }

    const label = bytes[offset]
    offset += 1
    const extensionStart = offset
    const firstBlockSize = bytes[offset]
    const isNetscapeApplication =
      label === 0xff &&
      firstBlockSize === NETSCAPE_APPLICATION.length &&
      matchesBytes(bytes, offset + 1, NETSCAPE_APPLICATION)
    offset = readSubBlocks(bytes, offset)

    if (label !== 0xfe && (label !== 0xff || isNetscapeApplication)) {
      retainedBlocks.push(bytes.subarray(start, offset))
    } else if (offset <= extensionStart) {
      throw new Error('El archivo GIF está incompleto o dañado.')
    }
  }

  if (!hasTrailer || frameCount === 0) {
    throw new Error('El archivo GIF está incompleto o dañado.')
  }

  const totalLength = retainedBlocks.reduce((sum, block) => sum + block.length, 0)
  const cleaned = new Uint8Array(totalLength)
  let writeOffset = 0
  for (const block of retainedBlocks) {
    cleaned.set(block, writeOffset)
    writeOffset += block.length
  }

  return { bytes: cleaned, width, height, animated: frameCount > 1 }
}

function readSubBlocks(bytes: Uint8Array, start: number): number {
  let offset = start
  while (offset < bytes.length) {
    const length = bytes[offset]
    offset += 1
    if (length === 0) return offset
    offset += length
    if (offset > bytes.length) break
  }
  throw new Error('El archivo GIF está incompleto o dañado.')
}

function readAscii(bytes: Uint8Array, offset: number, length: number): string {
  return String.fromCharCode(...bytes.subarray(offset, offset + length))
}

function matchesBytes(
  bytes: Uint8Array,
  offset: number,
  expected: Uint8Array,
): boolean {
  if (offset + expected.length > bytes.length) return false
  return expected.every((byte, index) => bytes[offset + index] === byte)
}
