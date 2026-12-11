import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import {
  QBadge,
  QBanner,
  QBtn,
  QCard,
  QCardSection,
  QIcon,
  QInput,
  QSelect,
  QSeparator,
  QToggle,
  Quasar
} from 'quasar'
import { createPinia } from 'pinia'
import VaultSettings from '../../src/components/blog/VaultSettings.vue'
import { defaultVaultSettings } from '../../src/services/vault/vaultSettings'

function mountSettings (canEdit) {
  return mount(VaultSettings, {
    props: {
      account: { name: 'alice' },
      modelValue: defaultVaultSettings('alice'),
      canEdit
    },
    global: {
      plugins: [[Quasar, {}], createPinia()],
      components: {
        QBadge,
        QBanner,
        QBtn,
        QCard,
        QCardSection,
        QIcon,
        QInput,
        QSelect,
        QSeparator,
        QToggle
      },
      mocks: {
        $q: { notify: () => {}, dialog: () => ({ onOk: () => ({ onCancel: () => {} }) }) }
      }
    }
  })
}

function button (wrapper, label) {
  return wrapper.findAllComponents(QBtn).find(item => item.props('label') === label)
}

describe('Vault settings controls', () => {
  it('enables owner actions when the signed-in account can edit', () => {
    const wrapper = mountSettings(true)
    expect(wrapper.props('canEdit')).toBe(true)
    expect(wrapper.vm.busy).toBe('')
    expect(button(wrapper, 'Publish product & container').props('disable')).toBe(false)
    expect(button(wrapper, 'Save Vault settings').props('disable')).toBe(false)
    const toggle = wrapper.findAllComponents(QToggle).find(item => item.props('label') === 'Enable members-only content')
    expect(toggle.props('disable')).toBe(false)
    const price = wrapper.findAllComponents(QInput).find(item => item.props('label') === 'Monthly price')
    expect(price.props('disable')).toBe(false)

    wrapper.vm.priceInput = '0.500'
    wrapper.vm.commitPrice()
    const updates = wrapper.emitted('update:modelValue') || []
    expect(updates.at(-1)[0].price).toBe('0.500 HBD')

    wrapper.vm.benefitsText = 'Weekly notes\nFull archive'
    wrapper.vm.commitBenefits()
    const benefitUpdate = (wrapper.emitted('update:modelValue') || []).at(-1)[0]
    expect(benefitUpdate.benefits).toEqual(['Weekly notes', 'Full archive'])
  })

  it('applies a starter template with example tiers', async () => {
    const wrapper = mountSettings(true)
    const cards = wrapper.findAll('.vault-template')
    expect(cards).toHaveLength(3)
    await cards[1].trigger('click')

    const update = (wrapper.emitted('update:modelValue') || []).at(-1)[0]
    expect(update.enabled).toBe(false)
    expect(update.plans.map(plan => plan.id)).toEqual(['member', 'superfan'])
    expect(update.plans[1].price).toBe('15.000 HBD')
    expect(update.plans[1].benefits).toContain('Superfan-only post sections')
    expect(wrapper.text()).toContain('Template ready with 2 tiers')
  })

  it('keeps every action disabled for a read-only viewer', () => {
    const wrapper = mountSettings(false)
    expect(button(wrapper, 'Publish product & container').props('disable')).toBe(true)
    expect(button(wrapper, 'Save Vault settings').props('disable')).toBe(true)
  })

  it('enables backup import and export after the stored vault passphrase is entered', async () => {
    const wrapper = mountSettings(true)
    wrapper.vm.vaultStored = true
    await wrapper.vm.$nextTick()
    expect(button(wrapper, 'Export vault').props('disable')).toBe(true)
    expect(button(wrapper, 'Import vault').props('disable')).toBe(true)

    wrapper.vm.passphrase = 'correct horse battery staple'
    await wrapper.vm.$nextTick()
    expect(button(wrapper, 'Export vault').props('disable')).toBe(false)
    expect(button(wrapper, 'Import vault').props('disable')).toBe(false)
    const input = wrapper.findAllComponents(QInput).find(item => item.props('label') === 'Vault passphrase')
    expect(input).toBeTruthy()
  })
})
