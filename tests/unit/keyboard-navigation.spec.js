import { afterEach, describe, expect, it } from 'vitest'
import {
  GO_TARGETS,
  focusAdjacentPost,
  hasOpenDialog,
  isEditableTarget,
  primaryShortcutLabel
} from '../../src/config/keyboard'

afterEach(() => {
  document.body.innerHTML = ''
})

function card (id, extra = '') {
  const article = document.createElement('article')
  article.innerHTML = `
    <h3><a id="${id}" data-post-nav href="/post/${id}">Post ${id}</a></h3>
    <a id="${id}-author" href="/@author">@author</a>
    ${extra}
  `
  document.body.appendChild(article)
  return article
}

describe('keyboard destinations', () => {
  it('has a unique, routable path for every g chord', () => {
    const keys = Object.keys(GO_TARGETS)
    expect(new Set(keys).size).toBe(keys.length)
    for (const target of Object.values(GO_TARGETS)) {
      expect(target.path.startsWith('/')).toBe(true)
      expect(target.label.length).toBeGreaterThan(0)
    }
    expect(GO_TARGETS.b.path).toBe('/blocks')
    expect(GO_TARGETS.o.path).toBe('/communities')
    expect(GO_TARGETS.r.path).toBe('/recovery')
  })
})

describe('typing guard', () => {
  it('treats form fields and editable regions as typing targets', () => {
    const input = document.createElement('input')
    const textarea = document.createElement('textarea')
    const editor = document.createElement('div')
    editor.setAttribute('contenteditable', 'true')

    expect(isEditableTarget(input)).toBe(true)
    expect(isEditableTarget(textarea)).toBe(true)
    expect(isEditableTarget(editor)).toBe(true)
    expect(isEditableTarget(document.body)).toBe(false)
    expect(isEditableTarget(null)).toBe(false)
  })
})

describe('dialog guard', () => {
  it('detects an open dialog so global shortcuts stay behind it', () => {
    expect(hasOpenDialog()).toBe(false)
    const dialog = document.createElement('div')
    dialog.setAttribute('role', 'dialog')
    document.body.appendChild(dialog)
    expect(hasOpenDialog()).toBe(true)
  })
})

describe('feed post navigation', () => {
  it('moves forward and backward through the visible post links', () => {
    card('one')
    card('two')
    card('three')

    expect(document.activeElement).toBe(document.body)
    expect(focusAdjacentPost(1)?.id).toBe('one')
    expect(focusAdjacentPost(1)?.id).toBe('two')
    expect(focusAdjacentPost(-1)?.id).toBe('one')
  })

  it('stops at the first and last post instead of wrapping', () => {
    card('one')
    card('two')

    expect(focusAdjacentPost(1)?.id).toBe('one')
    expect(focusAdjacentPost(-1)?.id).toBe('one')
    expect(focusAdjacentPost(1)?.id).toBe('two')
    expect(focusAdjacentPost(1)?.id).toBe('two')
  })

  it('continues from the card that already has focus', () => {
    card('one')
    card('two')
    card('three')
    document.getElementById('two-author').focus()

    expect(focusAdjacentPost(1)?.id).toBe('three')
    expect(focusAdjacentPost(-1)?.id).toBe('two')
  })

  it('uses one stop per card even when it has several open controls', () => {
    card('one', '<button id="one-open" data-post-nav>Open</button>')
    card('two', '<button id="two-open" data-post-nav>Open</button>')

    expect(focusAdjacentPost(1)?.id).toBe('one')
    expect(focusAdjacentPost(1)?.id).toBe('two')
  })

  it('does nothing on a page without posts', () => {
    expect(focusAdjacentPost(1)).toBeNull()
  })
})

describe('shortcut labels', () => {
  it('uses the platform command key', () => {
    expect(primaryShortcutLabel('K', 'MacIntel')).toBe('⌘K')
    expect(primaryShortcutLabel('K', 'iPhone')).toBe('⌘K')
    expect(primaryShortcutLabel('K', 'Win32')).toBe('Ctrl K')
    expect(primaryShortcutLabel('K', 'Linux x86_64')).toBe('Ctrl K')
  })
})
