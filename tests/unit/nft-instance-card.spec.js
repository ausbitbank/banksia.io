import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import NftInstanceCard from '../../src/components/nft/NftInstanceCard.vue'

const RouterLink = {
  props: ['to'],
  template: '<a :href="to"><slot /></a>'
}

const QBadge = {
  template: '<span><slot /></span>'
}

function mountCard ({ instance = {}, collection = null } = {}) {
  return mount(NftInstanceCard, {
    props: {
      instance: {
        id: '123456789012345678901234567890',
        holder: 'alice',
        data: '{}',
        tags: [],
        soulbound: false,
        ...instance
      },
      collection
    },
    global: {
      stubs: {
        RouterLink,
        'q-badge': QBadge
      }
    }
  })
}

describe('NftInstanceCard media', () => {
  it('renders Holozing artwork and the item name for a known ZING instance', () => {
    const wrapper = mountCard({
      instance: { data: JSON.stringify({ name: 'Infurno', type: 'Creature' }) },
      collection: { creator: 'zingtoken', symbol: 'ZING', name: 'HoloZing' }
    })
    const img = wrapper.find('figure.nft-instance-card__media img')
    expect(img.exists()).toBe(true)
    expect(img.attributes('src')).toBe('https://holozing.com/haf-art/infurno.webp')
    expect(img.attributes('alt')).toBe('Infurno')
    expect(img.attributes('loading')).toBe('lazy')
    expect(img.attributes('referrerpolicy')).toBe('no-referrer')
    expect(wrapper.find('.nft-instance-card__name').text()).toBe('Infurno')
    expect(wrapper.find('.nft-instance-card__collection').text()).toBe('HoloZing')
  })

  it('renders an explicit image URL from instance data', () => {
    const wrapper = mountCard({
      instance: { data: JSON.stringify({ name: 'Fox', image: 'https://cdn.example/fox.png' }) }
    })
    const img = wrapper.find('img')
    expect(img.attributes('src')).toBe('https://cdn.example/fox.png')
    expect(img.attributes('alt')).toBe('Fox')
  })

  it('omits the media block when no picture is available', () => {
    const wrapper = mountCard({
      instance: { data: JSON.stringify({ name: 'Char', type: 'Fire' }) },
      collection: { creator: 'omgomg', symbol: 'HERO' }
    })
    expect(wrapper.find('figure').exists()).toBe(false)
    expect(wrapper.find('.nft-instance-card--media').exists()).toBe(false)
    expect(wrapper.find('.nft-instance-card__name').text()).toBe('Char')
  })

  it('hides a broken picture without removing the rest of the card', async () => {
    const wrapper = mountCard({
      instance: { data: JSON.stringify({ name: 'Infurno' }) },
      collection: { creator: 'zingtoken', symbol: 'ZING' }
    })
    const img = wrapper.find('img')
    expect(img.exists()).toBe(true)
    await img.trigger('error')
    expect(wrapper.find('img').exists()).toBe(false)
    expect(wrapper.find('.nft-instance-card__name').text()).toBe('Infurno')
    expect(wrapper.text()).toContain('alice')
  })
})
