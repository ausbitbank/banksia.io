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

describe('NftInstanceCard attributes', () => {
  const creature = {
    iid: 1,
    name: 'Infurno',
    type: 'Creature',
    color: 'Red',
    stats: { attack: 76910, health: 72997, agility: 84879, defense: 18125 },
    border: 'Regular',
    rarity: 'Rare',
    holomax: false,
    radiant: false,
    individualRarities: {
      attack: 'Rare',
      health: 'Rare',
      agility: 'Rare',
      defense: 'Uncommon'
    }
  }

  it('shows serial, type, rarity, stats bars and trait tiles for ZING creature data', () => {
    const wrapper = mountCard({
      instance: { data: JSON.stringify(creature) },
      collection: { creator: 'zingtoken', symbol: 'ZING', name: 'HoloZing' }
    })
    expect(wrapper.find('.nft-instance-card__serial').text()).toBe('#1')
    expect(wrapper.find('.nft-instance-card__type').text()).toBe('Creature')
    expect(wrapper.findAll('.nft-rarity-tag')[0].text()).toBe('Rare')

    const stats = wrapper.findAll('.nft-stat')
    expect(stats).toHaveLength(4)
    expect(stats[0].text()).toContain('Attack')
    expect(stats[0].text()).toContain('76,910')
    expect(stats[0].find('.nft-stat__bar').attributes('style')).toContain('width: 91%')
    expect(stats[3].text()).toContain('Uncommon')

    const traits = wrapper.find('.nft-instance-card__traits').text()
    expect(traits).toContain('Color')
    expect(traits).toContain('Red')
    expect(traits).toContain('Border')
    expect(traits).toContain('Regular')
    expect(traits).toContain('Holomax')
    expect(traits).toContain('No')
  })

  it('renders basic traits without inventing stats for sparse data', () => {
    const wrapper = mountCard({
      instance: {
        data: JSON.stringify({ name: 'Char', type: 'Fire', gen: 1, level: 7, power: 42 })
      },
      collection: { creator: 'omgomg', symbol: 'HERO', name: 'Hero' }
    })
    expect(wrapper.find('.nft-instance-card__stats').exists()).toBe(false)
    expect(wrapper.find('.nft-rarity-tag').exists()).toBe(false)
    const traits = wrapper.find('.nft-instance-card__traits').text()
    expect(traits).toContain('Gen')
    expect(traits).toContain('Level')
    expect(traits).toContain('Power')
    expect(traits).toContain('42')
  })
})
