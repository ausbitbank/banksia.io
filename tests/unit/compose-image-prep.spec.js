import { describe, expect, it, vi } from 'vitest'
import {
  canOptimizeImage,
  chooseTargetDimensions,
  isAnimatedImageBytes,
  optimizeImageFile,
  outputMimeType,
  prepareImageForUpload,
  preparedImageName
} from '../../src/services/imagePrep'

function makeFile (bytes = 1000, name = 'photo.jpeg', type = 'image/jpeg') {
  return new File([new Uint8Array(bytes)], name, { type, lastModified: 1000 })
}

function asciiBytes (text) {
  return Uint8Array.from(Array.from(text, char => char.charCodeAt(0)))
}

describe('image optimization helpers', () => {
  it('scales the longest side down to the target without upscaling', () => {
    expect(chooseTargetDimensions(4000, 3000)).toEqual({ width: 2048, height: 1536, scale: 2048 / 4000 })
    expect(chooseTargetDimensions(1200, 800)).toEqual({ width: 1200, height: 800, scale: 1 })
    expect(chooseTargetDimensions(800, 3000, { maxDimension: 1500 })).toMatchObject({ width: 400, height: 1500 })
  })

  it('detects animated or animation-capable formats and skips them', () => {
    expect(isAnimatedImageBytes(asciiBytes('GIF89a'))).toBe(true)
    expect(isAnimatedImageBytes(Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...asciiBytes('acTL')]))).toBe(true)
    expect(isAnimatedImageBytes(Uint8Array.from([...asciiBytes('RIFF'), ...asciiBytes('WEBP'), ...asciiBytes('ANIM')]))).toBe(true)
    expect(isAnimatedImageBytes(asciiBytes('RIFFxxxxWEBP'))).toBe(false)
    expect(canOptimizeImage(makeFile(10, 'photo.gif', 'image/gif'))).toBe(false)
    expect(canOptimizeImage(makeFile(10, 'drawing.svg', 'image/svg+xml'))).toBe(false)
    expect(canOptimizeImage(makeFile(10, 'photo.png', 'image/png'))).toBe(true)
  })

  it('re-encodes a smaller resized image and leaves the original untouched', async () => {
    const original = makeFile(1000)
    const close = vi.fn()
    const decode = vi.fn(async () => ({
      source: { id: 'bitmap' },
      width: 4000,
      height: 3000,
      close
    }))
    const render = vi.fn(() => ({ id: 'canvas' }))
    const encode = vi.fn(async () => new Blob([new Uint8Array(200)], { type: 'image/jpeg' }))
    const result = await optimizeImageFile(original, {
      bytes: asciiBytes('not-animated'),
      decode,
      render,
      encode
    })

    expect(result.optimized).toBe(true)
    expect(result.original).toBe(original)
    expect(result.originalSize).toBe(1000)
    expect(result.size).toBe(200)
    expect(result.width).toBe(2048)
    expect(result.height).toBe(1536)
    expect(result.mime).toBe('image/jpeg')
    expect(result.file).not.toBe(original)
    expect(result.file.name).toBe('photo.jpg')
    expect(result.file.size).toBe(200)
    expect(decode).toHaveBeenCalledWith(original)
    expect(render).toHaveBeenCalledWith({ id: 'bitmap' }, 2048, 1536, 'image/jpeg')
    expect(encode).toHaveBeenCalledWith({ id: 'canvas' }, 'image/jpeg', 0.86)
    expect(close).toHaveBeenCalledTimes(1)
    expect(original.size).toBe(1000)
  })

  it('keeps the original when optimization fails, is unsupported or is not smaller', async () => {
    const original = makeFile(1000)
    const decode = vi.fn(async () => ({ source: {}, width: 100, height: 100 }))
    const render = vi.fn(() => ({}))
    const encode = vi.fn(async () => new Blob([new Uint8Array(2000)], { type: 'image/jpeg' }))

    const notSmaller = await optimizeImageFile(original, { bytes: asciiBytes('jpeg'), decode, render, encode })
    expect(notSmaller.optimized).toBe(false)
    expect(notSmaller.reason).toBe('original-smaller')
    expect(notSmaller.file).toBe(original)
    expect(notSmaller.candidateSize).toBe(2000)

    const failed = await optimizeImageFile(original, {
      bytes: asciiBytes('jpeg'),
      decode: vi.fn(async () => { throw new Error('decode failed') }),
      render,
      encode
    })
    expect(failed.optimized).toBe(false)
    expect(failed.reason).toBe('error')
    expect(failed.file).toBe(original)

    const animatedFile = makeFile(8, 'anim.gif', 'image/gif')
    const animated = await optimizeImageFile(animatedFile, {
      bytes: asciiBytes('GIF89a'),
      decode: vi.fn(),
      render,
      encode
    })
    expect(animated.reason).toBe('unsupported')
    expect(animated.file).toBe(animatedFile)

    const animatedPhoto = makeFile(1000, 'anim.webp', 'image/webp')
    const webpAnimated = await optimizeImageFile(animatedPhoto, {
      bytes: Uint8Array.from([...asciiBytes('RIFF'), ...asciiBytes('ANIM')]),
      decode: vi.fn(),
      render,
      encode
    })
    expect(webpAnimated.reason).toBe('animated')
    expect(webpAnimated.file).toBe(animatedPhoto)
  })

  it('respects the opt-out and keeps output formatting predictable', async () => {
    const original = makeFile(1000)
    const disabled = await prepareImageForUpload(original, { optimize: false, bytes: asciiBytes('jpeg') })
    expect(disabled.optimized).toBe(false)
    expect(disabled.reason).toBe('disabled')
    expect(disabled.file).toBe(original)
    expect(outputMimeType(makeFile(1, 'photo.png', 'image/png'))).toBe('image/png')
    expect(outputMimeType(makeFile(1, 'photo.bmp', 'image/bmp'))).toBe('image/jpeg')
    expect(preparedImageName('photo.bmp', 'image/jpeg')).toBe('photo.jpg')
    expect(preparedImageName('photo.webp', 'image/webp')).toBe('photo.webp')
  })
})
