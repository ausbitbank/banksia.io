import { beforeEach, describe, expect, it, vi } from 'vitest'
import { buildSpeechDocument, SpeechReader } from '../../src/services/tts/reading'

function article (html) {
  const root = document.createElement('div')
  root.className = 'postbody'
  root.innerHTML = html
  document.body.appendChild(root)
  return root
}

describe('speech reading document', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  it('normalizes whitespace and maps words back to the article', () => {
    const root = article('<p>Hello   <strong>Hive</strong>, this is a post.</p><p>Second paragraph.</p>')
    const doc = buildSpeechDocument(root)

    expect(doc.text).toBe('Hello Hive, this is a post. Second paragraph.')
    expect(doc.text.slice(6, 10)).toBe('Hive')
    expect(doc.text.slice(22, 26)).toBe('post')
  })

  it('skips code, scripts, hidden blocks and loading placeholders', () => {
    const root = article(
      '<p>Readable.</p>' +
      '<pre><code>const secret = 1</code></pre>' +
      '<script>alert("x")</script>' +
      '<div aria-hidden="true">Hidden helper</div>' +
      '<span class="postbody-loading">Loading skeleton</span>' +
      '<p>Still readable.</p>'
    )
    expect(buildSpeechDocument(root).text).toBe('Readable. Still readable.')
  })

  it('adds block separation without mangling inline punctuation', () => {
    const root = article('<p>One<br>Two</p><h2>Heading</h2><ul><li>Alpha</li><li>Beta</li></ul>')
    expect(buildSpeechDocument(root).text).toBe('One Two Heading Alpha Beta')
  })

  it('keeps inline words together when the markup did not include a space', () => {
    const root = article('<p>Use <strong>Hive</strong>wallet.</p>')
    expect(buildSpeechDocument(root).text).toBe('Use Hivewallet.')
  })
})

describe('speech reader highlight', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  it('wraps the current word and removes the previous mark', () => {
    const root = article('<p>Hello Hive, this is a post.</p>')
    const reader = new SpeechReader({ window })
    reader.setRoot(root)

    expect(reader.show(6, 10)).toBe(1)
    expect(root.querySelectorAll('mark.reader-speech-word')).toHaveLength(1)
    expect(root.querySelector('mark.reader-speech-word').textContent).toBe('Hive')

    expect(reader.show(22, 26)).toBe(1)
    const marks = root.querySelectorAll('mark.reader-speech-word')
    expect(marks).toHaveLength(1)
    expect(marks[0].textContent).toBe('post')
  })

  it('wraps a word split across inline elements in more than one mark', () => {
    const root = article('<p>High<strong>light</strong>ing works.</p>')
    const reader = new SpeechReader({ window })
    reader.setRoot(root)
    expect(reader.show(0, 12)).toBe(3)
    expect([...root.querySelectorAll('mark.reader-speech-word')].map(mark => mark.textContent).join('')).toBe('Highlighting')
  })

  it('ignores ranges outside the article text', () => {
    const root = article('<p>Short.</p>')
    const reader = new SpeechReader({ window })
    reader.setRoot(root)
    expect(reader.show(50, 60)).toBe(0)
    expect(root.querySelectorAll('mark.reader-speech-word')).toHaveLength(0)
  })

  it('snaps a whitespace boundary to the next word', () => {
    const root = article('<p>Hello Hive.</p>')
    const reader = new SpeechReader({ window })
    reader.setRoot(root)
    expect(reader.show(5, 6)).toBe(1)
    expect(root.querySelector('mark.reader-speech-word').textContent).toBe('Hive.')
  })

  it('highlights a one-character word whose boundary ends on a space', () => {
    const root = article('<p>I am here.</p>')
    const reader = new SpeechReader({ window })
    reader.setRoot(root)
    expect(reader.show(0, 1)).toBe(1)
    expect(root.querySelector('mark.reader-speech-word').textContent).toBe('I')
  })

  it('scrolls only when the highlighted word leaves the reading band', () => {
    const root = article('<p>Hello Hive.</p>')
    const reader = new SpeechReader({ window })
    reader.setRoot(root)
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
    reader.reveal({ getBoundingClientRect: () => ({ top: 400, bottom: 420, height: 20 }) })
    expect(scrollTo).not.toHaveBeenCalled()

    reader.reveal({ getBoundingClientRect: () => ({ top: 700, bottom: 720, height: 20 }) })
    expect(scrollTo).toHaveBeenCalledWith(expect.objectContaining({ behavior: 'smooth' }))
    scrollTo.mockRestore()
  })

  it('skips auto-scroll when follow is turned off', () => {
    const root = article('<p>Hello Hive.</p>')
    const reader = new SpeechReader({ window })
    reader.setRoot(root)
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
    const marks = vi.spyOn(reader, 'reveal')

    reader.show(6, 10, { follow: false })
    expect(marks).not.toHaveBeenCalled()
    expect(scrollTo).not.toHaveBeenCalled()
    scrollTo.mockRestore()
  })
})
