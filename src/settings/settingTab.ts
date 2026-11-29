import { PluginSettingTab, Setting, getLanguage, type SettingDefinitionItem } from 'obsidian'
import { agentSkillNames } from '../provider/agentSkills'
import { hostSupport, metaBindStatus, pickLocale } from '../provider/hostSupport'

const TEXT = {
  en: {
    host: 'Verbex support', supported: 'Verbex advertises host-capabilities-v1.',
    unsupported: 'Verbex is missing or needs an update.',
    metaBind: 'Meta Bind', missing: 'Turn on Meta Bind in Settings → Community plugins.',
    not_ready: 'Enabled, still starting', ready: 'Enabled', skills: 'Skills offered to Verbex',
  },
  ko: {
    host: 'Verbex 지원', supported: 'Verbex가 host-capabilities-v1을 알립니다.',
    unsupported: 'Verbex가 없거나 업데이트가 필요합니다.',
    metaBind: 'Meta Bind', missing: '꺼짐. 설정의 커뮤니티 플러그인에서 Meta Bind를 켜십시오.',
    not_ready: '켜짐, 준비 중', ready: '켜짐', skills: 'Verbex에 제공하는 Skill',
  },
}

export class BridgeSettingTab extends PluginSettingTab {
  override getSettingDefinitions(): SettingDefinitionItem[] {
    return this.statusRows()
  }

  private statusRows(): Array<{ name: string; desc: string }> {
    const locale = pickLocale(getLanguage())
    const t = TEXT[locale]
    const status = metaBindStatus(this.app)
    return [
      { name: t.host, desc: hostSupport(this.app) === 'supported' ? t.supported : t.unsupported },
      { name: t.metaBind, desc: `${t[status.state]}${status.version ? ` (${status.version})` : ''}` },
      { name: t.skills, desc: agentSkillNames(locale).join(', ') || '-' },
    ]
  }

  override display(): void {
    // The imperative display works on Obsidian 1.8.7. Newer versions also index the definitions.
    this.containerEl.empty()
    for (const { name, desc } of this.statusRows()) new Setting(this.containerEl).setName(name).setDesc(desc)
  }
}
