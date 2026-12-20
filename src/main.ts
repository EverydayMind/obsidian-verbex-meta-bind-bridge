import { Notice, Plugin, TFile, getLanguage, parseYaml } from 'obsidian'
import { createBridgeRuntime, type BridgeRuntime } from './provider/provider'
import { contractSupport, hostSupport, metaBindStatus, pickLocale, pluginLoaded, verbexNeedsUpdate } from './provider/hostSupport'
import { ANSWER_CHECK_CONTRACT } from '../contracts/agentinterop/answer-check-v1/protocol'
import { SAVED_NOTE_HINT_CONTRACT } from '../contracts/agentinterop/saved-note-hint-v1/protocol'
import { AGENT_CAPABILITY_PROVIDER, PROVIDERS_CHANGED_EVENT } from './provider/protocol'
import { BridgeSettingTab } from './settings/settingTab'
import { installHumanView } from './human/checkView'
import type { BridgePorts } from './provider/provider'

const NEEDS_NEWER_VERBEX = {
  en: 'Verbex Meta Bind Bridge needs a newer Verbex.',
  ko: 'Verbex Meta Bind Bridge가 동작하려면 Verbex를 업데이트해야 합니다.',
}

function obsidianLocale(): 'ko' | 'en' {
  try {
    return pickLocale(getLanguage())
  } catch {
    return 'en'
  }
}

export default class VerbexMetaBindBridge extends Plugin {
  private runtime?: BridgeRuntime
  private lastSupported = false
  private lastMembers = ''
  private noticeShown = false
  private noticeTimer?: number

  override async onload(): Promise<void> {
    const app = this.app
    const markdownFile = (path: string): TFile | undefined => {
      const file = app.vault.getAbstractFileByPath(path)
      return file instanceof TFile && file.extension.toLowerCase() === 'md' ? file : undefined
    }
    const ports: BridgePorts = {
      hostSupported: () => hostSupport(app) === 'supported',
      answerCheckSupported: () => contractSupport(app, ANSWER_CHECK_CONTRACT) === 'supported',
      savedNoteHintSupported: () => contractSupport(app, SAVED_NOTE_HINT_CONTRACT) === 'supported',
      membersChanged: () => this.syncHost(false),
      anyNotePath: () => app.vault.getMarkdownFiles()[0]?.path,
      metaBind: () => metaBindStatus(app),
      pluginLoaded: (id) => pluginLoaded(app, id),
      locale: obsidianLocale,
      noteExists: (path) => markdownFile(path) !== undefined,
      findNotesByBasename: (name) => app.vault.getMarkdownFiles()
        .filter((file) => file.extension.toLowerCase() === 'md' && file.basename.toLowerCase() === name)
        .map((file) => file.path),
      readNote: async (path) => {
        const file = markdownFile(path)
        if (!file) throw new Error('Note no longer exists')
        return app.vault.cachedRead(file)
      },
      frontmatter: (path) => {
        const file = app.vault.getAbstractFileByPath(path)
        return file instanceof TFile ? app.metadataCache.getFileCache(file)?.frontmatter : undefined
      },
      parseYaml,
      resolveLink: (link, source) => {
        const name = link.split('#', 1)[0]
        return name ? app.metadataCache.getFirstLinkpathDest(name, source)?.path : undefined
      },
    }
    this.runtime = createBridgeRuntime(ports, this.manifest.version)
    installHumanView(this, ports)
    Object.defineProperty(this, AGENT_CAPABILITY_PROVIDER, {
      value: this.runtime.provider, configurable: true, enumerable: false, writable: false,
    })
    this.addSettingTab(new BridgeSettingTab(app, this))
    this.lastSupported = this.runtime.syncHostMembers()
    this.lastMembers = this.hostMembers()
    this.registerEvent(
      (app.workspace as unknown as { on(name: string, callback: () => void): ReturnType<typeof app.workspace.on> }).on(
        PROVIDERS_CHANGED_EVENT, () => this.syncHost(false),
      ),
    )
    app.workspace.onLayoutReady(() => {
      if (!this.runtime) return
      this.syncHost(true)
      this.noticeTimer = window.setTimeout(() => this.maybeNotice(), 3000)
    })
  }

  private syncHost(forceEvent: boolean): void {
    const supported = this.runtime?.syncHostMembers() ?? false
    const members = this.hostMembers()
    if (supported !== this.lastSupported || members !== this.lastMembers || forceEvent) {
      this.lastSupported = supported
      this.lastMembers = members
      this.app.workspace.trigger(PROVIDERS_CHANGED_EVENT)
    }
  }

  private hostMembers(): string {
    const provider = this.runtime?.provider
    return ['describeAssets', 'readAsset', 'toolAvailability', 'answerCheck']
      .filter((member) => provider && Object.hasOwn(provider, member)).join(',')
  }

  private maybeNotice(): void {
    this.noticeTimer = undefined
    if (this.noticeShown || !verbexNeedsUpdate(this.app)) return
    this.noticeShown = true
    new Notice(NEEDS_NEWER_VERBEX[obsidianLocale()])
  }

  override onunload(): void {
    if (this.noticeTimer !== undefined) window.clearTimeout(this.noticeTimer)
    this.runtime?.dispose()
    this.runtime = undefined
    Reflect.deleteProperty(this, AGENT_CAPABILITY_PROVIDER)
    this.app.workspace.trigger(PROVIDERS_CHANGED_EVENT)
  }
}
