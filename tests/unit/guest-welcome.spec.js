import { describe, expect, it, vi, afterEach } from 'vitest'
import { mount } from '@vue/test-utils'
import { Quasar } from 'quasar'
import GuestWelcome from '../../src/components/onboarding/GuestWelcome.vue'
import { setLocale } from '../../src/i18n'

afterEach(() => setLocale('en'))

function makeWrapper ({ signedIn = false, hidden = false, dismissed = false } = {}) {
  const storageSet = vi.fn()
  const wrapper = mount(GuestWelcome, {
    props: { signedIn, hidden },
    global: {
      plugins: [[Quasar, {}]],
      mocks: {
        $q: {
          localStorage: {
            getItem: vi.fn(() => dismissed),
            set: storageSet
          }
        }
      },
      stubs: {
        'q-icon': true,
        RouterLink: {
          props: ['to'],
          template: '<a :href="to"><slot /></a>'
        }
      }
    }
  })
  return { wrapper, storageSet }
}

describe('GuestWelcome', () => {
  it('explains Hive and links to the about and join pages', () => {
    const { wrapper } = makeWrapper()
    expect(wrapper.get('.guest-welcome__title').text()).toBe('New to Hive?')
    expect(wrapper.get('a[href="/about"]').text()).toBe('See how it works')
    expect(wrapper.get('a[href="/join"]').text()).toBe('Create a free account')
    expect(wrapper.findAll('h1')).toHaveLength(0)
    expect(wrapper.findAll('h2')).toHaveLength(1)
  })

  it('is hidden for a signed-in visitor or while the dashboard is being edited', () => {
    expect(makeWrapper({ signedIn: true }).wrapper.find('.guest-welcome').exists()).toBe(false)
    expect(makeWrapper({ hidden: true }).wrapper.find('.guest-welcome').exists()).toBe(false)
  })

  it('stays dismissed after the visitor chooses Not now', async () => {
    const { wrapper, storageSet } = makeWrapper()
    await wrapper.get('.guest-welcome__dismiss').trigger('click')
    expect(storageSet).toHaveBeenCalledWith('banksia_guest_welcome_v1', true)
    expect(wrapper.find('.guest-welcome').exists()).toBe(false)
  })

  it('does not return when the dismissal was already stored', async () => {
    const { wrapper } = makeWrapper({ dismissed: true })
    await wrapper.vm.$nextTick()
    expect(wrapper.find('.guest-welcome').exists()).toBe(false)
  })

  it('renders the Spanish copy and language tag when Spanish is selected', async () => {
    await setLocale('es')
    const { wrapper } = makeWrapper()
    expect(wrapper.get('.guest-welcome').attributes('lang')).toBe('es')
    expect(wrapper.get('.guest-welcome__title').text()).toBe('¿Eres nuevo en Hive?')
    expect(wrapper.get('a[href="/about"]').text()).toBe('Ver cómo funciona')
    expect(wrapper.get('a[href="/join"]').text()).toBe('Crear una cuenta gratis')
    expect(wrapper.get('.guest-welcome__dismiss').text()).toBe('Ahora no')
  })
})
