import { ItemView, Notice, TFile, getLanguage, type Editor, type Plugin, type WorkspaceLeaf } from 'obsidian'
import { inspectNote, type NoteInspection } from '../metabind/noteFields'
import { bannerFor, checkModel, copyText, helpModel, relocateLine, runCheck, selectionLines } from './model'
import { resolveMetaBind } from '../provider/capabilities'
import { pickLocale } from '../provider/hostSupport'
import type { BridgePorts } from '../provider/provider'
import { CONTENT, type TopicId } from '../guide/content'
import { readGuideEnvironment } from '../guide/environment'
import { checkExampleVerdict, type ExampleVerdict } from '../guide/examples'
import { TEXT } from './text'

const TYPE = 'verbex-meta-bind-bridge-check'
const labels = () => TEXT[pickLocale(getLanguage())]
const syntax = (text: string) => /\b(?:INPUT|VIEW|BUTTON)\[|(?:```|~~~)meta-bind\b/i.test(text)
type State = { path?: string; tab: 'check' | 'help'; lines?: [number, number]; topic?: TopicId; name?: string }
type Job = { state: State; text?: string }

export class CheckView extends ItemView {
  private state: State = { tab: 'check' }
  private result?: NoteInspection
  private source = ''
  private draft?: string
  private request = 0
  private banner?: 'changed' | 'deleted' | 'renamed' | 'boundChanged'
  private checking = false
  private evidence = new Set<string>()
  private stop?: () => void
  private shown = 100
  private showOk = false
  constructor(leaf: WorkspaceLeaf, private ports: BridgePorts) { super(leaf) }
  override getViewType() { return TYPE }
  override getDisplayText() { return labels().viewName }
  override getIcon() { return 'list-checks' }
  override getState() { return this.state }
  override async setState(state: State, result: import('obsidian').ViewStateResult) {
    this.request++
    this.checking = false
    this.stop?.()
    this.state = { ...state, tab: state.tab === 'help' ? 'help' : 'check' }
    this.result = undefined
    await super.setState(state, result)
    this.render()
  }
  override async onOpen() { this.render() }
  override async onClose() { this.request++; this.stop?.() }
  async start(job: Job) {
    this.state = job.state
    this.draft = job.text
    if (job.state.tab === 'help') { this.request++; this.render(); return }
    await this.check()
  }
  private async check() {
    const request = ++this.request
    const path = this.state.path ?? this.app.workspace.getActiveFile()?.path
    if (!path) { new Notice(labels().notMarkdown); return }
    this.state.path = path
    this.stop?.()
    this.banner = undefined
    this.checking = true
    this.render()
    this.evidence = new Set([path])
    const modified = new Set<string>()
    const refs = [this.app.vault.on('modify', f => {
      if (!(f instanceof TFile)) return
      const changedPath = f.path
      if (changedPath === this.state.path && this.draft !== undefined) {
        void this.app.vault.cachedRead(f).then(text => {
          if (request === this.request && bannerFor({ kind: 'modify', path: changedPath }, { notePath: this.state.path ?? path, evidence: this.evidence, draft: this.draft, savedText: text })) { modified.add(changedPath); this.banner = 'changed'; this.render() }
        })
      } else {
        modified.add(changedPath)
        const banner = bannerFor({ kind: 'modify', path: changedPath }, { notePath: this.state.path ?? path, evidence: this.evidence }); if (banner) { this.banner = banner; this.render() }
      }
    }), this.app.vault.on('rename', (f, old) => {
      if (f instanceof TFile && bannerFor({ kind: 'rename', path: f.path, oldPath: old }, { notePath: path, evidence: this.evidence })) { this.state.path = f.path; this.evidence.add(f.path); this.banner = 'renamed'; this.render() }
    }), this.app.vault.on('delete', f => {
      if (f instanceof TFile && bannerFor({ kind: 'delete', path: f.path }, { notePath: this.state.path ?? path, evidence: this.evidence })) { this.banner = 'deleted'; this.render() }
    })]
    this.stop = () => refs.forEach(ref => this.app.vault.offref(ref))
    const resolved = resolveMetaBind(this.ports.metaBind(), 'note_fields')
    if (!resolved.ok) { this.result = undefined; this.checking = false; this.render(); return }
    try {
      const source = this.draft ?? await this.ports.readNote(path)
      await runCheck(() => inspectNote(this.ports, resolved.parser, resolved.settings, { path, ...(this.draft === undefined ? {} : { text: source }) }, { maxEvidencePaths: Infinity }, undefined, resolved.math), request, () => this.request, result => {
      this.source = source
      this.result = result
      this.evidence = new Set(result.evidencePaths)
      if (!this.banner) { const changed = result.evidencePaths.find(p => modified.has(p)); if (changed) this.banner = changed === path ? 'changed' : 'boundChanged' }
      this.checking = false
      this.shown = 100
      this.showOk = false
      this.render()
      })
    } catch { if (request === this.request) { this.result = undefined; this.checking = false; this.render() } }
  }
  private button(parent: HTMLElement, text: string, action: () => void) {
    const button = parent.createEl('button', { text })
    button.addEventListener('click', action)
    return button
  }
  private render() {
    const root = this.contentEl
    root.empty()
    root.addClass('verbex-meta-bind-bridge-view')
    const t = labels()
    const tabs = root.createDiv({ cls: 'verbex-meta-bind-bridge-tabs' })
    this.button(tabs, t.tabCheck, () => { this.state.tab = 'check'; this.render() })
    this.button(tabs, t.tabHelp, () => { this.state.tab = 'help'; this.render() })
    const resolved = resolveMetaBind(this.ports.metaBind(), 'note_fields')
    if (!resolved.ok) { root.createEl('p', { text: resolved.problem === 'disabled' ? t.metaBindOff : resolved.problem === 'not_ready' ? t.metaBindStarting : t.metaBindChanged }); return }
    if (this.state.tab === 'help') { this.renderHelp(); return }
    if (this.checking) { root.createEl('p', { text: t.checking }); this.button(root, t.check, () => {}).disabled = true; return }
    if (!this.result) { root.createEl('p', { text: t.notChecked }); this.button(root, t.check, () => { void this.recheck() }); return }
    const model = checkModel({ inspection: this.result, lines: this.state.lines, banner: this.banner, shown: this.shown, showOk: this.showOk, checking: this.checking, labels: t })
    const name = root.createEl('p', { text: model.name }); name.title = model.path
    root.createEl('h3', { text: model.summary })
    if (model.scope) root.createEl('p', { text: model.scope })
    if (model.excluded) root.createEl('p', { text: model.excluded })
    if (model.banner) { const banner = root.createDiv({ cls: 'verbex-meta-bind-bridge-banner' }); banner.createSpan({ text: model.banner.text + ' ' }); if (model.banner.again) this.button(banner, t.checkAgain, () => { void this.recheck() }) }
    if (!model.banner) this.button(root, t.checkAgain, () => { void this.recheck() })
    this.button(root, t.copyResult, () => { void navigator.clipboard.writeText(copyText(model)).then(() => new Notice(t.copied)) })
    if (model.empty) root.createEl('p', { text: model.empty })
    if (model.toCheckHeading) root.createEl('h4', { text: model.toCheckHeading })
    for (const entry of model.rows) {
      const row = root.createDiv({ cls: `verbex-meta-bind-bridge-row verbex-meta-bind-bridge-row-${entry.level}` })
      const button = this.button(row, entry.label, () => { void this.navigate(entry.line) }); button.title = entry.title
      for (const problem of entry.problems) { row.createEl('p', { text: problem.text }); if (problem.frame) row.createEl('pre', { cls: 'verbex-meta-bind-bridge-frame', text: problem.frame }) }
      if (entry.facts.length) { const details = row.createEl('details'); details.createEl('summary', { text: t.details }); for (const fact of entry.facts) details.createEl('p', { text: fact }) }
    }
    if (model.showMore) this.button(root, model.showMore.text, () => { this.shown += 100; this.render() })
    if (model.okFolded) this.button(root, model.okFolded.text, () => { this.showOk = true; this.render() })
  }
  private markdownLeaf(path: string) {
    return this.app.workspace.getLeavesOfType('markdown').find(leaf => (leaf.view as { file?: TFile | null }).file?.path === path)
  }
  private async recheck() {
    if (this.state.lines && this.state.path) {
      const leaf = this.markdownLeaf(this.state.path)
      if (leaf && 'editor' in leaf.view) this.draft = (leaf.view.editor as Editor).getValue()
      else { const file = this.app.vault.getAbstractFileByPath(this.state.path); this.draft = file instanceof TFile ? await this.app.vault.cachedRead(file) : undefined }
    }
    await this.check()
  }
  private async navigate(line: number) {
    const path = this.state.path
    const file = path && this.app.vault.getAbstractFileByPath(path)
    if (!(file instanceof TFile)) return
    const leaf = this.markdownLeaf(file.path)
    const current = leaf && 'editor' in leaf.view ? (leaf.view.editor as Editor).getValue() : await this.app.vault.cachedRead(file)
    const found = relocateLine(this.source.split(/\r?\n/), current.split(/\r?\n/), line)
    if (!found) { new Notice(labels().lineMissing); return }
    await (leaf ?? this.app.workspace.getLeaf(false)).openFile(file, { eState: { line: found - 1 } })
  }
  private renderHelp() {
    const root = this.contentEl, t = labels(), locale = pickLocale(getLanguage())
    const resolved = resolveMetaBind(this.ports.metaBind(), 'meta_bind_guide')
    if (!resolved.ok) return
    const env = readGuideEnvironment(this.ports, resolved), structured = new Map<import('../guide/content').Example, ExampleVerdict | undefined>()
    for (const topic of Object.values(CONTENT)) for (const block of topic.blocks) if (block.kind === 'example') structured.set(block.example, checkExampleVerdict(block.example, resolved.parser, this.ports, env))
    const model = helpModel({ topic: this.state.topic ?? 'overview', name: this.state.name, env, verdicts: structured, locale, labels: t })
    root.createEl('h3', { text: t.helpTopics })
    const current = this.state.topic ?? 'overview'
    for (const topic of model.topics) this.button(root, topic.text, () => { this.state.topic = topic.id; this.state.name = undefined; this.render() }).toggleClass('mod-cta', topic.id === current && !this.state.name)
    const search = root.createEl('input', { cls: 'verbex-meta-bind-bridge-search', attr: { type: 'search', placeholder: t.helpSearch, 'aria-label': t.helpSearch } })
    search.value = this.state.name ?? ''
    search.addEventListener('change', () => { this.state.name = search.value.trim() || undefined; this.render() })
    const environment = root.createEl('table'); environment.createEl('caption', { text: t.environment })
    for (const item of model.environment) { const tr = environment.createEl('tr'); tr.createEl('th', { text: item.name }); tr.createEl('td', { text: item.value }) }
    for (const block of model.blocks) {
      if (block.kind === 'missing') { root.createEl('p', { text: block.text }); if (block.closest.length) { const group = root.createDiv(); group.createSpan({ text: t.helpClosest }); for (const name of block.closest) this.button(group, name, () => { this.state.name = name; this.render() }) }; continue }
      if (block.kind !== 'example') { root.createDiv({ cls: 'verbex-meta-bind-bridge-guide', text: block.text }); continue }
      if (block.caption) root.createEl('p', { text: block.caption })
      root.createEl('pre').createEl('code', { text: block.text })
      if (block.verdict) root.createEl('p', { text: block.verdict })
      this.button(root, t.copy, () => { void navigator.clipboard.writeText(block.text).then(() => new Notice(t.copied)) })
    }
  }
}

export function installHumanView(plugin: Plugin, ports: BridgePorts) {
  plugin.registerView(TYPE, leaf => new CheckView(leaf, ports))
  let latest = 0
  const open = async (job: Job) => {
    const request = ++latest, workspace = plugin.app.workspace
    const leaf = workspace.getLeavesOfType(TYPE)[0] ?? workspace.getRightLeaf(false)
    if (!leaf) { new Notice(labels().noViewSpace); return }
    await leaf.loadIfDeferred()
    if (request !== latest) return
    if (leaf.view.getViewType() !== TYPE) await leaf.setViewState({ type: TYPE, active: true })
    if (request !== latest || !(leaf.view instanceof CheckView)) return
    void leaf.view.start(job)
    await workspace.revealLeaf(leaf)
  }
  const usable = () => resolveMetaBind(ports.metaBind(), 'note_fields').ok
  const file = () => plugin.app.workspace.getActiveFile()
  const note = (f = file()) => { if (f) void open({ state: { tab: 'check', path: f.path } }) }
  const selection = (editor: Editor, f = file()) => {
    if (!f) return
    const from = editor.getCursor('from'), to = editor.getCursor('to')
    void open({ state: { tab: 'check', path: f.path, lines: selectionLines(from, to) }, text: editor.getValue() })
  }
  plugin.addCommand({ id: 'check-current-note', name: labels().commandCheckNote, checkCallback: checking => { const yes = usable() && file()?.extension.toLowerCase() === 'md'; if (yes && !checking) note(); return !!yes } })
  plugin.addCommand({ id: 'check-selection', name: labels().commandCheckSelection, editorCheckCallback: (checking, editor) => { const yes = usable() && !!file() && !!editor.getSelection() && syntax(editor.getValue()); if (yes && !checking) selection(editor); return yes } })
  plugin.addCommand({ id: 'open-guide', name: labels().commandOpenGuide, callback: () => { void open({ state: { tab: 'help' } }) } })
  plugin.registerEvent(plugin.app.workspace.on('editor-menu', (menu, editor, info) => {
    const editorFile = info.file
    if (!usable() || !syntax(editor.getValue()) || !editorFile) return
    menu.addItem(item => item.setTitle(labels().menuCheckNote).setIcon('list-checks').onClick(() => note(editorFile)))
    if (editor.getSelection()) menu.addItem(item => item.setTitle(labels().menuCheckSelection).setIcon('list-checks').onClick(() => selection(editor, editorFile)))
  }))
}
