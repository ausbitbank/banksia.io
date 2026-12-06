// Simple membership starters for the Vault settings page.
//
// These are display and defaults only. The creator can edit every field after
// applying one, and the normalized Vault settings remain the source of truth.

export const VAULT_TEMPLATE_IDS = ['simple', 'two-tier', 'three-tier']

const TEMPLATES = {
  simple: {
    id: 'simple',
    label: 'Simple',
    tagline: 'One membership, one price',
    description: 'Best for a first launch. Everyone gets the same members-only posts.',
    price: '5.000 HBD',
    title: 'Membership',
    summary: 'Get every members-only post, the full archive and the occasional behind-the-scenes note.',
    benefits: [
      'Every members-only post',
      'Full members-only archive',
      'Cancel anytime'
    ],
    plans: [
      { id: 'member', title: 'Membership', price: '5.000 HBD', benefits: [] }
    ]
  },
  'two-tier': {
    id: 'two-tier',
    label: 'Two tiers',
    tagline: 'Membership + Superfan',
    description: 'A familiar Patreon-style setup: one entry tier and one higher tier with extra sections.',
    price: '5.000 HBD',
    title: 'Membership',
    summary: 'Support the work and read every members-only post. Superfans also get extra sections and notes.',
    benefits: [
      'Every members-only post',
      'Full members-only archive',
      'Cancel anytime'
    ],
    plans: [
      { id: 'member', title: 'Membership', price: '5.000 HBD', benefits: [] },
      {
        id: 'superfan',
        title: 'Superfan',
        price: '15.000 HBD',
        benefits: [
          'Everything in the base tier',
          'Superfan-only post sections',
          'Monthly behind-the-scenes note'
        ]
      }
    ]
  },
  'three-tier': {
    id: 'three-tier',
    label: 'Three tiers',
    tagline: 'Membership + Superfan + VIP',
    description: 'For creators with a clear ladder: entry, extra sections and a small VIP group.',
    price: '5.000 HBD',
    title: 'Membership',
    summary: 'Join for every members-only post. Higher tiers unlock extra sections, early notes and the VIP shelf.',
    benefits: [
      'Every members-only post',
      'Full members-only archive',
      'Cancel anytime'
    ],
    plans: [
      { id: 'member', title: 'Membership', price: '5.000 HBD', benefits: [] },
      {
        id: 'superfan',
        title: 'Superfan',
        price: '15.000 HBD',
        benefits: [
          'Everything in the base tier',
          'Superfan-only post sections',
          'Monthly behind-the-scenes note'
        ]
      },
      {
        id: 'vip',
        title: 'VIP',
        price: '30.000 HBD',
        benefits: [
          'Everything in Superfan',
          'VIP-only post sections',
          'Early access to new work',
          'Name in the credits'
        ]
      }
    ]
  }
}

/** A copy of one starter template, or null. */
export function vaultTemplate (id) {
  const template = TEMPLATES[String(id || '').trim().toLowerCase()]
  if (!template) return null
  return {
    ...template,
    benefits: [...template.benefits],
    plans: template.plans.map(plan => ({
      ...plan,
      benefits: [...plan.benefits]
    }))
  }
}

/** All starter templates in display order. */
export function vaultTemplates () {
  return VAULT_TEMPLATE_IDS.map(id => vaultTemplate(id)).filter(Boolean)
}

/**
 * Apply a starter template to a settings object without publishing anything.
 *
 * Extra plans start unpublished, share the vault container and use monthly
 * renewal with 12 payments. The caller still runs `normalizeVaultSettings`.
 */
export function applyVaultTemplate (settings, id) {
  const template = vaultTemplate(id)
  if (!template) return null
  const source = settings && typeof settings === 'object' ? settings : {}
  const container = typeof source.container === 'string' && source.container
    ? source.container
    : 'banksia-vault'
  return {
    ...source,
    price: template.price,
    recurrence: 730,
    executions: 12,
    archive: 'all',
    productTitle: template.title,
    productDescription: template.summary,
    benefits: [...template.benefits],
    plans: template.plans.map(plan => ({
      id: plan.id,
      enabled: true,
      product: '',
      container,
      title: plan.title,
      description: plan.id === 'member' ? template.summary : '',
      price: plan.price,
      recurrence: 730,
      executions: 12,
      benefits: [...plan.benefits],
      archive: 'all'
    }))
  }
}
