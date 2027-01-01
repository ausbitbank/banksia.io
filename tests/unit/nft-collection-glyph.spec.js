import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import NftCollectionGlyph from '../../src/components/nft/NftCollectionGlyph.vue'

const zing = { creator: 'zingtoken', symbol: 'ZING', name: 'HoloZing' }

describe('NftCollectionGlyph', () => {
  it('shows known collection artwork with an accessible wrapper label', () => {
    const wrapper = mount(NftCollectionGlyph, { props: { type: zing, size: 'banner' } })
    const glyph = wrapper.find('.nft-glyph')
    expect(glyph.attributes('role')).toBe('img')
    expect(glyph.attributes('aria-label')).toBe('HoloZing artwork')
    expect(glyph.classes()).toContain('nft-glyph--banner')
    const img = wrapper.find('img')
    expect(img.exists()).toBe(true)
    expect(img.attributes('src')).toBe('https://holozing.com/haf-art/infurno.webp')
    expect(img.attributes('alt')).toBe('')
    expect(img.attributes('loading')).toBe('lazy')
    expect(img.attributes('referrerpolicy')).toBe('no-referrer')
  })

  it('falls back to a monogram for collections without confirmed art', () => {
    const wrapper = mount(NftCollectionGlyph, {
      props: {
        type: { creator: 'enrique89', symbol: 'BULLS', name: 'HiveBull Warriors' }
      }
    })
    expect(wrapper.find('img').exists()).toBe(false)
    expect(wrapper.find('.nft-glyph__monogram').text()).toBe('HW')
    expect(wrapper.find('.nft-glyph').attributes('aria-label')).toBe('HiveBull Warriors')
  })

  it('hides broken artwork and reveals the monogram without dropping the label', async () => {
    const wrapper = mount(NftCollectionGlyph, { props: { type: zing } })
    const img = wrapper.find('img')
    expect(img.exists()).toBe(true)
    await img.trigger('error')
    expect(wrapper.find('img').exists()).toBe(false)
    expect(wrapper.find('.nft-glyph__monogram').text()).toBe('HO')
    expect(wrapper.find('.nft-glyph').attributes('aria-label')).toBe('HoloZing')
  })
})
