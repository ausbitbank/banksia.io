import { describe, expect, it } from 'vitest'
import {
  extractNftAttributes,
  rarityTone,
  summarizeNftAttributes
} from '../../src/services/hive/nftAttributes'

function instanceWithData (data) {
  return {
    id: '1',
    holder: 'alice',
    data: typeof data === 'string' ? data : JSON.stringify(data)
  }
}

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

describe('rarityTone', () => {
  it('maps known rarity labels to tones, checking uncommon before common', () => {
    expect(rarityTone('Common')).toBe('common')
    expect(rarityTone('Uncommon')).toBe('uncommon')
    expect(rarityTone('Rare')).toBe('rare')
    expect(rarityTone('Epic')).toBe('epic')
    expect(rarityTone('Legendary')).toBe('legendary')
    expect(rarityTone('Mythic')).toBe('mythic')
    expect(rarityTone('Event')).toBe('')
    expect(rarityTone('')).toBe('')
  })
})

describe('extractNftAttributes', () => {
  it('extracts ZING creature stats, rarities, traits and issue number', () => {
    const attributes = extractNftAttributes(instanceWithData(creature))
    expect(attributes).toMatchObject({
      name: 'Infurno',
      serial: '1',
      type: 'Creature',
      rarity: 'Rare',
      rarityTone: 'rare',
      hasAttributes: true
    })

    const stats = attributes.stats
    expect(stats).toHaveLength(4)
    expect(stats[0]).toMatchObject({
      key: 'attack',
      label: 'Attack',
      display: '76,910',
      rarity: 'Rare',
      rarityTone: 'rare'
    })
    expect(stats.find(stat => stat.key === 'agility')).toMatchObject({ percent: 100 })
    expect(stats.find(stat => stat.key === 'defense')).toMatchObject({
      rarity: 'Uncommon',
      rarityTone: 'uncommon'
    })

    expect(attributes.traits).toEqual(expect.arrayContaining([
      expect.objectContaining({ label: 'Color', value: 'Red', tone: 'red' }),
      expect.objectContaining({ label: 'Border', value: 'Regular' }),
      expect.objectContaining({ label: 'Holomax', value: 'No' }),
      expect.objectContaining({ label: 'Radiant', value: 'No' })
    ]))
  })

  it('keeps image fields and nested objects out of traits', () => {
    const attributes = extractNftAttributes(instanceWithData({
      name: 'Fox',
      image: 'https://cdn.example/fox.png',
      thumbnail: { url: 'https://cdn.example/thumb.png' },
      metadata: { nested: true },
      level: 7
    }))
    expect(attributes.traits).toEqual([
      { key: 'level', label: 'Level', value: '7', tone: '' }
    ])
  })

  it('reads generic OpenSea-style attributes and ignores malformed data', () => {
    const attributes = extractNftAttributes(instanceWithData({
      name: 'Fox',
      attributes: [
        { trait_type: 'Element', value: 'Fire' },
        { trait_type: 'Power', value: 42 },
        { trait_type: 'Broken' }
      ]
    }))
    expect(attributes.traits).toEqual([
      { key: 'attribute-element', label: 'Element', value: 'Fire', tone: 'red' },
      { key: 'attribute-power', label: 'Power', value: '42', tone: '' }
    ])
    expect(attributes.type).toBe('')
    expect(attributes.rarity).toBe('')

    const malformed = extractNftAttributes({ data: '{broken' })
    expect(malformed).toMatchObject({
      name: '',
      serial: '',
      type: '',
      rarity: '',
      stats: [],
      traits: [],
      hasAttributes: false
    })
    expect(extractNftAttributes(null)).toMatchObject({ stats: [], traits: [], hasAttributes: false })
  })

  it('keeps individual rarities for stats that are absent from the stats block', () => {
    const attributes = extractNftAttributes(instanceWithData({
      name: 'Glove',
      individualRarities: { attack: 'Epic' }
    }))
    expect(attributes.traits).toContainEqual({
      key: 'rarity-attack',
      label: 'Attack rarity',
      value: 'Epic',
      tone: ''
    })
  })
})

describe('summarizeNftAttributes', () => {
  it('counts types and rarities across loaded rows only', () => {
    const summary = summarizeNftAttributes([
      instanceWithData({ type: 'Creature', rarity: 'Rare' }),
      instanceWithData({ type: 'Creature', rarity: 'Uncommon' }),
      instanceWithData({ type: 'Item', rarity: 'Rare' })
    ])
    expect(summary).toEqual({
      total: 3,
      types: [
        { label: 'Creature', count: 2 },
        { label: 'Item', count: 1 }
      ],
      rarities: [
        { label: 'Rare', count: 2, tone: 'rare' },
        { label: 'Uncommon', count: 1, tone: 'uncommon' }
      ]
    })
    expect(summarizeNftAttributes(null)).toEqual({ total: 0, types: [], rarities: [] })
  })
})
