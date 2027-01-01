import { describe, expect, it } from 'vitest'
import {
  HOLOZING_ART_BASE,
  isNftImageKey,
  nftCollectionMonogram,
  nftCollectionTone,
  normalizeNftImageUrl,
  resolveNftCollectionMedia,
  resolveNftMedia
} from '../../src/services/hive/nftMedia'

const zing = { creator: 'zingtoken', symbol: 'ZING', name: 'HoloZing' }

function instanceWithData (data) {
  return {
    id: '1',
    holder: 'alice',
    data: typeof data === 'string' ? data : JSON.stringify(data)
  }
}

describe('normalizeNftImageUrl', () => {
  it('accepts https, ipfs and protocol-relative image references', () => {
    expect(normalizeNftImageUrl('https://cdn.example/art.png')).toBe('https://cdn.example/art.png')
    expect(normalizeNftImageUrl('ipfs://QmHash/art.png')).toBe('https://ipfs.io/ipfs/QmHash/art.png')
    expect(normalizeNftImageUrl('ipfs://ipfs/QmHash/art.png')).toBe('https://ipfs.io/ipfs/QmHash/art.png')
    expect(normalizeNftImageUrl('//cdn.example/art.png')).toBe('https://cdn.example/art.png')
  })

  it('rejects insecure and non-https image references', () => {
    for (const value of [
      '',
      '   ',
      'http://cdn.example/art.png',
      'javascript:alert(1)',
      'data:image/png;base64,AAAA',
      'ftp://cdn.example/art.png',
      'https://user:secret@cdn.example/art.png',
      'https://cdn.example/art\n.png',
      'ipfs://',
      null,
      42
    ]) {
      expect(normalizeNftImageUrl(value)).toBe('')
    }
  })

  it('rejects oversized references', () => {
    expect(normalizeNftImageUrl('https://cdn.example/' + 'a'.repeat(2100))).toBe('')
  })
})

describe('resolveNftMedia', () => {
  it('reads a top-level image URL from instance data', () => {
    const media = resolveNftMedia(instanceWithData({
      name: 'Hive Fox',
      image: 'https://cdn.example/fox.png'
    }))
    expect(media).toEqual({
      url: 'https://cdn.example/fox.png',
      name: 'Hive Fox',
      alt: 'Hive Fox'
    })
  })

  it('finds nested and object-shaped image fields and prefers stronger image keys', () => {
    const nested = resolveNftMedia(instanceWithData({
      icon: 'https://cdn.example/icon.png',
      media: { thumbnail_url: 'https://cdn.example/thumb.png' }
    }))
    expect(nested.url).toBe('https://cdn.example/thumb.png')

    const nestedArray = resolveNftMedia(instanceWithData({
      assets: [{ picture: { url: 'https://cdn.example/asset.png' } }]
    }))
    expect(nestedArray.url).toBe('https://cdn.example/asset.png')

    const preferred = resolveNftMedia(instanceWithData({
      icon: 'https://cdn.example/icon.png',
      image: 'https://cdn.example/full.png'
    }))
    expect(preferred.url).toBe('https://cdn.example/full.png')
  })

  it('skips unsafe image values and falls through to a valid one', () => {
    const media = resolveNftMedia(instanceWithData({
      image: 'javascript:alert(1)',
      thumbnail: 'https://cdn.example/safe.png'
    }))
    expect(media.url).toBe('https://cdn.example/safe.png')
  })

  it('falls back to Holozing art for known ZING item names', () => {
    expect(resolveNftMedia(instanceWithData({ name: 'Infurno', type: 'Creature' }), zing)).toEqual({
      url: HOLOZING_ART_BASE + 'infurno.webp',
      name: 'Infurno',
      alt: 'Infurno'
    })
    expect(resolveNftMedia(instanceWithData({ name: 'Healer Food' }), zing).url)
      .toBe(HOLOZING_ART_BASE + 'food.webp')
    expect(resolveNftMedia(instanceWithData({ name: 'Startergloves', type: 'Glove' }), zing).url)
      .toBe(HOLOZING_ART_BASE + 'forest-gloves-epic.webp')
    expect(resolveNftMedia(instanceWithData({ name: 'Startergloves' }), 'zingtoken/ZING').url)
      .toBe(HOLOZING_ART_BASE + 'forest-gloves-epic.webp')
  })

  it('does not invent Holozing art for other collections or unknown items', () => {
    expect(resolveNftMedia(instanceWithData({ name: 'Infurno' }), { creator: 'other', symbol: 'ZING' }).url).toBe('')
    expect(resolveNftMedia(instanceWithData({ name: 'Infurno' }), { creator: 'zingtoken', symbol: 'OTHER' }).url).toBe('')
    expect(resolveNftMedia(instanceWithData({ name: 'Unknown' }), zing).url).toBe('')
  })

  it('prefers an explicit image URL over the Holozing fallback', () => {
    const media = resolveNftMedia(instanceWithData({
      name: 'Infurno',
      image: 'https://cdn.example/custom.png'
    }), zing)
    expect(media.url).toBe('https://cdn.example/custom.png')
  })

  it('uses a meaningful alt fallback and tolerates missing or malformed data', () => {
    const collection = { creator: 'a', symbol: 'B', name: 'Collection' }
    expect(resolveNftMedia({ id: '1', data: '{broken' }, collection))
      .toMatchObject({ url: '', name: '', alt: 'Collection NFT' })
    expect(resolveNftMedia({ id: '1' })).toMatchObject({ url: '', name: '', alt: 'NFT instance' })
    expect(resolveNftMedia({ id: '1', data: JSON.stringify({ title: 'Title Only' }) }))
      .toMatchObject({ url: '', name: 'Title Only', alt: 'Title Only' })
  })
})

describe('collection artwork helpers', () => {
  it('distinguishes image fields from other data keys', () => {
    expect(isNftImageKey('image')).toBe(true)
    expect(isNftImageKey('imageUrl')).toBe(true)
    expect(isNftImageKey('thumbnail_url')).toBe(true)
    expect(isNftImageKey('name')).toBe(false)
    expect(isNftImageKey('imageCount')).toBe(false)
  })

  it('resolves collection artwork only for known collections', () => {
    expect(resolveNftCollectionMedia(zing)).toEqual({
      url: HOLOZING_ART_BASE + 'infurno.webp',
      alt: 'HoloZing collection artwork'
    })
    expect(resolveNftCollectionMedia('zingtoken/ZING')).toEqual({
      url: HOLOZING_ART_BASE + 'infurno.webp',
      alt: 'zingtoken/ZING collection artwork'
    })
    expect(resolveNftCollectionMedia({ creator: 'enrique89', symbol: 'BULLS', name: 'HiveBull Warriors' }))
      .toEqual({ url: '', alt: '' })
    expect(resolveNftCollectionMedia(null)).toEqual({ url: '', alt: '' })
  })

  it('builds monograms and deterministic tone buckets for glyphs', () => {
    expect(nftCollectionMonogram({ creator: 'c', symbol: 'ZING', name: 'HoloZing' })).toBe('HO')
    expect(nftCollectionMonogram({ creator: 'enrique89', symbol: 'BULLS', name: 'HiveBull Warriors' })).toBe('HW')
    expect(nftCollectionMonogram({ creator: 'c', symbol: 'TEST' })).toBe('TE')
    expect(nftCollectionMonogram(null)).toBe('?')

    const first = nftCollectionTone(zing)
    expect(Number.isInteger(first)).toBe(true)
    expect(first).toBeGreaterThanOrEqual(0)
    expect(first).toBeLessThan(6)
    expect(nftCollectionTone(zing)).toBe(first)
  })
})
