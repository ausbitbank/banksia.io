<template>
  <div class="banksia-visual" :class="{ 'is-loading': !ready }">
    <div ref="host" class="banksia-visual__host" />
    <div v-if="error" class="banksia-visual__error" role="alert">
      <q-icon name="error_outline" size="18px" aria-hidden="true" />
      <span>{{ error }}</span>
    </div>
    <div
      v-if="inTable"
      class="banksia-visual__tablebar"
      role="toolbar"
      :aria-label="$t('visualEditor.tableActions')"
    >
      <span class="banksia-visual__tablebar-label">{{ $t('visualEditor.table') }}</span>
      <q-btn flat dense no-caps size="sm" icon="add" :label="$t('visualEditor.rowBelow')" @click="tableAction('addRowAfter')" />
      <q-btn flat dense no-caps size="sm" icon="add" :label="$t('visualEditor.columnRight')" @click="tableAction('addColumnAfter')" />
      <q-btn flat dense no-caps size="sm" icon="remove" :label="$t('visualEditor.row')" @click="tableAction('deleteRow')" />
      <q-btn flat dense no-caps size="sm" icon="remove" :label="$t('visualEditor.column')" @click="tableAction('deleteColumn')" />
      <q-btn flat dense no-caps size="sm" icon="delete_outline" :label="$t('visualEditor.deleteTable')" @click="tableAction('deleteTable')" />
    </div>
  </div>
</template>

<script>
import { markRaw } from 'vue'
import { t } from 'src/i18n'
import { Editor, generateJSON } from '@tiptap/vue-3'
import { StarterKit } from '@tiptap/starter-kit'
import { Image } from '@tiptap/extension-image'
import { TableKit } from '@tiptap/extension-table'
import { TaskList } from '@tiptap/extension-task-list'
import { TaskItem } from '@tiptap/extension-task-item'
import { Placeholder } from '@tiptap/extension-placeholder'
import { Markdown } from '@tiptap/markdown'
import { galleryMarkdown } from 'src/utils/gallery'
import { imageFilesFromTransfer } from 'src/utils/media'
import { convertHiveLinksInHtml, convertHiveLinksInText, hiveRelativePath } from 'src/utils/hiveLinks'
import {
  RawHtml,
  RawHtmlInline,
  Spacer,
  prepareHtmlForVisual,
  prepareMarkdownForVisual,
  restoreRawHtmlInDocumentHtml,
  restoreVisualRawsInJson
} from 'src/utils/visualMarkdown'

const EMIT_DELAY_MS = 180
const LINK_RE = /^(https?:\/\/|mailto:)/i
const CONTROL_CHARS_RE = /\p{Cc}/u

function safeLink (value) {
  const href = String(value || '').trim()
  if (!href || CONTROL_CHARS_RE.test(href)) return ''
  if (/^\/(?![/\\])/.test(href)) return href
  return LINK_RE.test(href) ? href : ''
}

export default {
  name: 'VisualEditor',
  props: {
    modelValue: { type: String, default: '' },
    contentType: { type: String, default: 'markdown' },
    draftKey: { type: [String, Number], default: '' },
    convertHiveLinks: { type: Boolean, default: true }
  },
  emits: ['update:modelValue', 'upload', 'ready', 'error', 'hive-links-converted'],
  data () {
    return {
      editor: null,
      ready: false,
      error: '',
      dirty: false,
      emitTimer: null,
      lastValue: this.modelValue,
      lastContentType: this.contentType,
      inTable: false,
      canUndo: false,
      canRedo: false
    }
  },
  watch: {
    modelValue (value) {
      if (value === this.lastValue || !this.editor) return
      this.setContent(value, this.contentType)
    },
    contentType (value) {
      if (!this.editor) return
      if (value === this.lastContentType && this.modelValue === this.lastValue) return
      this.setContent(this.modelValue, value)
    },
    draftKey () {
      if (!this.editor) return
      this.setContent(this.modelValue, this.contentType)
    }
  },
  mounted () {
    this.createEditor()
  },
  beforeUnmount () {
    this.flush()
    if (this.editor) {
      this.editor.destroy()
      this.editor = null
    }
  },
  methods: {
    createEditor () {
      try {
        const extensions = [
          StarterKit.configure({
            link: {
              openOnClick: false,
              autolink: true,
              linkOnPaste: true,
              validate: href => Boolean(safeLink(href))
            },
            heading: { levels: [1, 2, 3, 4, 5, 6] }
          }),
          Image.configure({ inline: false, allowBase64: false }),
          TableKit,
          TaskList,
          TaskItem.configure({ nested: true }),
          Placeholder.configure({ placeholder: t('visualEditor.placeholder') }),
          Markdown.configure({ markedOptions: { gfm: true, breaks: false } }),
          RawHtml,
          RawHtmlInline,
          Spacer
        ]

        this.editor = markRaw(new Editor({
          element: this.$refs.host,
          extensions,
          content: '',
          editorProps: {
            attributes: {
              class: 'banksia-visual__content',
              role: 'textbox',
              'aria-multiline': 'true',
              'aria-label': t('visualEditor.bodyAria'),
              spellcheck: 'true'
            },
            handlePaste: (view, event) => this.handlePaste(event),
            handleDrop: (view, event) => this.handleDrop(event)
          },
          onUpdate: () => this.scheduleEmit(),
          onSelectionUpdate: () => this.syncSelectionState(),
          onTransaction: () => this.syncSelectionState()
        }))

        this.setContent(this.modelValue, this.contentType)
        this.ready = true
        this.$emit('ready')
      } catch (error) {
        this.error = error && error.message
          ? t('visualEditor.startErrorWithDetail', { message: error.message })
          : t('visualEditor.startError')
        this.$emit('error', error)
      }
    },
    setSource (value, contentType) {
      this.setContent(value, contentType)
    },
    setContent (value, contentType) {
      if (!this.editor) return
      try {
        if (contentType === 'html') {
          const prepared = prepareHtmlForVisual(value)
          this.editor.commands.setContent(prepared.html, { contentType: 'html', emitUpdate: false })
          const json = restoreVisualRawsInJson(this.editor.getJSON(), prepared.raws)
          this.editor.commands.setContent(json, { contentType: 'json', emitUpdate: false })
        } else {
          const manager = this.editor.markdown
          const lexer = manager && manager.instance
            ? source => manager.instance.lexer(source)
            : null
          const prepared = prepareMarkdownForVisual(value, lexer)
          const doc = manager.parse(prepared.markdown)
          const json = restoreVisualRawsInJson(doc, prepared.raws)
          this.editor.commands.setContent(json, { emitUpdate: false })
        }
        if (this.emitTimer) {
          clearTimeout(this.emitTimer)
          this.emitTimer = null
        }
        this.dirty = false
        this.lastValue = String(value || '')
        this.lastContentType = contentType
        this.error = ''
      } catch (error) {
        this.error = t('visualEditor.documentError')
        this.lastValue = String(value || '')
        this.lastContentType = contentType
        this.$emit('error', error)
      }
    },
    scheduleEmit () {
      if (!this.editor) return
      this.dirty = true
      if (this.emitTimer) clearTimeout(this.emitTimer)
      this.emitTimer = setTimeout(() => {
        this.emitTimer = null
        this.emit()
      }, EMIT_DELAY_MS)
    },
    emit () {
      if (!this.editor || !this.dirty) return
      try {
        const value = this.contentType === 'html' ? this.getHtml() : this.getMarkdown()
        this.dirty = false
        this.lastValue = value
        this.$emit('update:modelValue', value)
      } catch (error) {
        this.$emit('error', error)
      }
    },
    flush () {
      if (this.emitTimer) {
        clearTimeout(this.emitTimer)
        this.emitTimer = null
      }
      if (this.editor) this.emit()
    },
    getMarkdown () {
      return this.editor ? this.editor.getMarkdown() : ''
    },
    getHtml () {
      return this.editor ? restoreRawHtmlInDocumentHtml(this.editor.getHTML()) : ''
    },
    syncSelectionState () {
      if (!this.editor) return
      const inTable = this.editor.isActive('table')
      if (inTable !== this.inTable) this.inTable = inTable
      const canUndo = this.editor.can().undo()
      const canRedo = this.editor.can().redo()
      if (canUndo !== this.canUndo) this.canUndo = canUndo
      if (canRedo !== this.canRedo) this.canRedo = canRedo
    },
    insertPastedConversion (converted) {
      const single = converted.match(/^\[([^\]]*)\]\(([^)]+)\)$/)
      if (single && !single[1].includes('\n') && !single[2].includes('\n')) {
        this.editor.chain().focus().insertContent({
          type: 'text',
          text: single[1],
          marks: [{ type: 'link', attrs: { href: single[2] } }]
        }).run()
        this.scheduleEmit()
        return
      }
      this.insertMarkdown(converted)
    },
    handlePaste (event) {
      if (!event) return false
      const clipboard = event.clipboardData
      const files = imageFilesFromTransfer(clipboard)
      if (files.length) {
        event.preventDefault()
        this.$emit('upload', files)
        return true
      }
      if (!this.editor) return false
      if (this.convertHiveLinks && clipboard) {
        const text = clipboard.getData('text/plain') || ''
        const trimmed = text.trim()
        const relative = trimmed ? hiveRelativePath(trimmed) : ''
        if (relative) {
          const { from, to } = this.editor.state.selection
          if (from !== to) {
            event.preventDefault()
            this.editor.chain().focus().extendMarkRange('link').setLink({ href: relative }).run()
            this.scheduleEmit()
            this.$emit('hive-links-converted')
            return true
          }
        }
        const html = clipboard.getData('text/html') || ''
        if (!html && text) {
          const converted = convertHiveLinksInText(text)
          if (converted !== text) {
            event.preventDefault()
            this.insertPastedConversion(converted)
            this.$emit('hive-links-converted')
            return true
          }
        }
      }
      const rawHtml = clipboard && clipboard.getData('text/html')
      if (!rawHtml) return false
      const html = this.convertHiveLinks ? convertHiveLinksInHtml(rawHtml) : rawHtml
      try {
        event.preventDefault()
        const prepared = prepareHtmlForVisual(html)
        const json = restoreVisualRawsInJson(
          generateJSON(prepared.html, this.editor.extensionManager.extensions),
          prepared.raws
        )
        this.editor.chain().focus().insertContent(json).run()
        this.scheduleEmit()
        if (html !== rawHtml) this.$emit('hive-links-converted')
        return true
      } catch {
        return false
      }
    },
    handleDrop (event) {
      if (!event) return false
      const files = imageFilesFromTransfer(event.dataTransfer)
      if (!files.length) return false
      event.preventDefault()
      this.$emit('upload', files)
      return true
    },
    applyAction (action = {}) {
      if (!this.editor) return
      const chain = this.editor.chain().focus()
      switch (action.type) {
        case 'bold':
          chain.toggleBold().run()
          break
        case 'italic':
          chain.toggleItalic().run()
          break
        case 'underline':
          chain.toggleUnderline().run()
          break
        case 'strikethrough':
          chain.toggleStrike().run()
          break
        case 'heading1':
          chain.toggleHeading({ level: 1 }).run()
          break
        case 'heading2':
        case 'heading':
          chain.toggleHeading({ level: 2 }).run()
          break
        case 'heading3':
          chain.toggleHeading({ level: 3 }).run()
          break
        case 'quote':
          chain.toggleBlockquote().run()
          break
        case 'bulletList':
          chain.toggleBulletList().run()
          break
        case 'numberList':
          chain.toggleOrderedList().run()
          break
        case 'taskList':
          chain.toggleTaskList().run()
          break
        case 'inlineCode':
          chain.toggleCode().run()
          break
        case 'codeBlock':
          chain.toggleCodeBlock().run()
          break
        case 'divider':
          chain.setHorizontalRule().run()
          break
        case 'link':
          this.applyLink(action)
          break
        case 'image':
          if (action.url) chain.setImage({ src: String(action.url), alt: String(action.alt || '') }).run()
          break
        case 'table':
          chain.insertTable({
            rows: Math.max(2, Number(action.rows) || 3),
            cols: Math.max(1, Number(action.columns) || 3),
            withHeaderRow: true
          }).run()
          break
        case 'gallery': {
          const gallery = galleryMarkdown(action.images)
          if (gallery) this.insertMarkdown(gallery)
          break
        }
        case 'embed':
        case 'raw':
          this.insertRaw(String(action.markdown || action.text || ''))
          break
        case 'center':
          this.wrapSelection('<center>', '</center>')
          break
        case 'indent':
          chain.sinkListItem('listItem').run()
          break
        case 'outdent':
          chain.liftListItem('listItem').run()
          break
        default:
          break
      }
      this.scheduleEmit()
    },
    applyLink (action) {
      if (!this.editor) return
      const href = safeLink(action.url)
      if (!href) return
      const { from, to } = this.editor.state.selection
      if (from === to) {
        const text = String(action.label || href)
        this.editor.chain().focus().insertContent({
          type: 'text',
          text,
          marks: [{ type: 'link', attrs: { href } }]
        }).run()
        return
      }
      this.editor.chain().focus().extendMarkRange('link').setLink({ href }).run()
    },
    wrapSelection (before, after) {
      if (!this.editor) return
      const { state, view } = this.editor
      const { from, to } = state.selection
      const start = state.schema.nodes.rawHtmlInline.create({ html: before })
      const end = state.schema.nodes.rawHtmlInline.create({ html: after })
      if (from === to) {
        this.editor.chain().focus().insertContent([
          { type: 'rawHtmlInline', attrs: { html: before } },
          { type: 'text', text: ' ' },
          { type: 'rawHtmlInline', attrs: { html: after } }
        ]).run()
        return
      }
      const tr = state.tr.insert(from, start)
      tr.insert(tr.mapping.map(to), end)
      view.dispatch(tr)
      view.focus()
    },
    insertImages (images) {
      if (!this.editor || !Array.isArray(images) || !images.length) return
      const nodes = images
        .filter(image => image && image.url)
        .map(image => ({ type: 'image', attrs: { src: image.url, alt: image.alt || '' } }))
      if (!nodes.length) return
      this.editor.chain().focus().insertContent(nodes).run()
      this.scheduleEmit()
    },
    insertText (text) {
      if (!this.editor || !text) return
      this.editor.chain().focus().insertContent({ type: 'text', text: String(text) }).run()
      this.scheduleEmit()
    },
    insertMarkdown (markdown) {
      if (!this.editor || !markdown) return
      try {
        const manager = this.editor.markdown
        const lexer = manager && manager.instance
          ? source => manager.instance.lexer(source)
          : null
        const prepared = prepareMarkdownForVisual(markdown, lexer)
        const json = restoreVisualRawsInJson(manager.parse(prepared.markdown), prepared.raws)
        this.editor.chain().focus().insertContent(json.content || json).run()
        this.scheduleEmit()
      } catch {
        this.insertText(String(markdown))
      }
    },
    insertRaw (html) {
      if (!this.editor || !html) return
      this.editor.chain().focus().insertContent({ type: 'rawHtml', attrs: { html: String(html) } }).run()
      this.scheduleEmit()
    },
    tableAction (command) {
      if (!this.editor || typeof this.editor.chain().focus()[command] !== 'function') return
      this.editor.chain().focus()[command]().run()
      this.scheduleEmit()
    },
    undo () {
      if (this.editor) this.editor.chain().focus().undo().run()
    },
    redo () {
      if (this.editor) this.editor.chain().focus().redo().run()
    }
  }
}
</script>

<style>
.banksia-visual {
  border: 1px solid var(--c-border);
  border-radius: var(--radius-md, 10px);
  background: var(--c-surface-1, transparent);
  overflow: hidden;
}

.banksia-visual__host {
  min-height: 340px;
  max-height: 70vh;
  overflow: auto;
}

.banksia-visual__content {
  min-height: 340px;
  padding: 0.9rem 1rem 1.4rem;
  outline: none;
  color: var(--c-text, inherit);
  font-size: var(--fs-md, 1rem);
  line-height: 1.7;
}

.banksia-visual__content:focus-visible {
  box-shadow: inset 0 0 0 2px var(--c-primary);
}

.banksia-visual__content > *:first-child {
  margin-top: 0;
}

.banksia-visual__content p.is-editor-empty:first-child::before {
  content: attr(data-placeholder);
  float: left;
  height: 0;
  color: var(--c-text-muted);
  pointer-events: none;
}

.banksia-visual__content p {
  margin: 0 0 0.9em;
}

.banksia-visual__content h1,
.banksia-visual__content h2,
.banksia-visual__content h3,
.banksia-visual__content h4,
.banksia-visual__content h5,
.banksia-visual__content h6 {
  margin: 1.2em 0 0.5em;
  line-height: 1.25;
}

.banksia-visual__content h1 { font-size: 1.9em; }
.banksia-visual__content h2 { font-size: 1.55em; }
.banksia-visual__content h3 { font-size: 1.3em; }
.banksia-visual__content h4 { font-size: 1.15em; }

.banksia-visual__content ul,
.banksia-visual__content ol {
  margin: 0 0 0.9em;
  padding-left: 1.4em;
}

.banksia-visual__content li > p {
  margin: 0.25em 0;
}

.banksia-visual__content ul[data-type='taskList'] {
  list-style: none;
  padding-left: 0.2em;
}

.banksia-visual__content ul[data-type='taskList'] li {
  display: flex;
  gap: 0.5em;
  align-items: flex-start;
}

.banksia-visual__content ul[data-type='taskList'] li > label {
  margin-top: 0.2em;
}

.banksia-visual__content blockquote {
  margin: 0 0 0.9em;
  padding-left: 0.9em;
  border-left: 3px solid var(--c-border);
  color: var(--c-text-muted, inherit);
}

.banksia-visual__content pre {
  margin: 0 0 0.9em;
  padding: 0.8em 0.9em;
  overflow: auto;
  border-radius: 8px;
  background: var(--c-surface-2);
  font-size: 0.88em;
}

.banksia-visual__content code {
  font-family: var(--font-mono, ui-monospace, monospace);
  font-size: 0.92em;
}

.banksia-visual__content :not(pre) > code {
  padding: 0.12em 0.32em;
  border-radius: 4px;
  background: var(--c-surface-2);
}

.banksia-visual__content img {
  max-width: 100%;
  height: auto;
  border-radius: 6px;
}

.banksia-visual__content hr {
  margin: 1.2em 0;
  border: 0;
  border-top: 1px solid var(--c-border);
}

.banksia-visual__content table {
  width: 100%;
  margin: 0 0 1em;
  border-collapse: collapse;
  table-layout: fixed;
}

.banksia-visual__content th,
.banksia-visual__content td {
  border: 1px solid var(--c-border);
  padding: 0.4em 0.55em;
  vertical-align: top;
}

.banksia-visual__content th {
  background: var(--c-surface-2);
  font-weight: 600;
}

.banksia-visual-raw,
.banksia-visual-raw-inline {
  display: inline-flex;
  gap: 0.35em;
  align-items: center;
  max-width: 100%;
  padding: 0.15em 0.4em;
  border: 1px dashed var(--c-border);
  border-radius: 6px;
  background: var(--c-surface-2);
  color: var(--c-text-muted, inherit);
  font-size: 0.78em;
  vertical-align: middle;
}

.banksia-visual-raw {
  display: flex;
  margin: 0.5em 0;
  padding: 0.55em 0.7em;
}

.banksia-visual-raw__label {
  flex: none;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.04em;
}

.banksia-visual-raw__code {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-family: var(--font-mono, ui-monospace, monospace);
}

.banksia-visual-spacer {
  height: 1.4em;
  border-top: 1px dashed transparent;
}

.banksia-visual-spacer:hover {
  border-top-color: var(--c-border);
}

.banksia-visual__error {
  display: flex;
  gap: 0.45em;
  align-items: center;
  padding: 0.65em 0.8em;
  border-top: 1px solid var(--c-border);
  color: var(--c-negative);
  font-size: var(--fs-sm, 0.9rem);
}

.banksia-visual__tablebar {
  display: flex;
  flex-wrap: wrap;
  gap: 0.15em;
  align-items: center;
  padding: 0.35em 0.5em;
  border-top: 1px solid var(--c-border);
  background: var(--c-surface-2);
}

.banksia-visual__tablebar-label {
  margin-right: 0.35em;
  color: var(--c-text-muted, inherit);
  font-size: var(--fs-xs, 0.8rem);
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.05em;
}

@media (max-width: 599px) {
  .banksia-visual__host,
  .banksia-visual__content {
    min-height: 340px;
  }

  .banksia-visual__content {
    padding: 0.75rem 0.8rem 1.2rem;
  }
}
</style>
