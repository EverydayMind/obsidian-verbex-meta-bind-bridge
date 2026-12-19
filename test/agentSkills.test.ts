import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import generated from '../src/provider/agent-assets.generated.json'
import pluginManifest from '../manifest.json'
import config from '../agent-skills/config.json'
import { agentSkillNames, describeAgentAssets, readAgentAsset } from '../src/provider/agentSkills'
import { createBridgeRuntime } from '../src/provider/provider'
import { ports } from './fakeMetaBind'

const ID = 'obsidian-meta-bind'
const locales = ['ko', 'en'] as const
const sha = (bytes: Buffer | string) => createHash('sha256').update(bytes).digest('hex')

describe('generated agent assets', () => {
  it('matches the bilingual source and the declared tool', () => {
    expect(config).toEqual({ pluginId: pluginManifest.id, out: 'src/provider/agent-assets.generated.json' })
    expect(generated.generator).toBe('verbex-plugin-skills@1')
    expect(generated.pluginId).toBe(pluginManifest.id)
    expect(generated.assets.skills).toHaveLength(2)
    expect(Object.keys(generated.sources).sort()).toEqual([ID + '/en', ID + '/ko'])
    for (const locale of locales) {
      const key = `${ID}/${locale}` as const
      const source = readFileSync(path.resolve(__dirname, '../agent-skills', ID, locale, 'SKILL.md'))
      expect(source.includes(13)).toBe(false)
      expect(generated.sources[key]).toBe(sha(source))
      const text = source.toString('utf8')
      const match = /^---\s*\n[\s\S]*?\n---\s*\n?/.exec(text)!
      const body = text.slice(match[0].length)
      expect(generated.bodies[key]).toBe(body)
      expect(body).toContain('note_fields')
      expect(body).toContain('meta_bind_guide')
      const asset = generated.assets.skills.find((item) => item.id === ID && item.locale === locale)!
      expect(asset.bodySha256).toBe(sha(body))
      expect(asset.bodyTokens).toBeLessThanOrEqual(4000)
      expect(asset.frontmatter['preferred-tools']).toEqual(['plg__verbex-meta-bind-bridge__note_fields', 'plg__verbex-meta-bind-bridge__meta_bind_guide'])
      expect(asset.frontmatter['required-plugins']).toEqual([pluginManifest.id, 'obsidian-meta-bind-plugin'])
    }
  })

  it('returns independent descriptors and validates exact asset requests', () => {
    const first = describeAgentAssets()
    expect(first).toEqual(generated.assets)
    first.skills.length = 0
    expect(describeAgentAssets().skills).toHaveLength(2)
    const valid = { kind: 'skill', id: ID, locale: 'en' }
    expect(readAgentAsset(valid)).toEqual({ body: generated.bodies['obsidian-meta-bind/en'] })
    for (const bad of [null, [], 'x', { ...valid, extra: 1 }, { ...valid, id: '__proto__' }, { ...valid, kind: 'tool' }, { ...valid, locale: 'fr' }]) {
      expect(() => readAgentAsset(bad)).toThrow()
    }
    expect(agentSkillNames('en')).toEqual(['Obsidian Meta Bind Guide'])
  })

  it('exposes Skill members only when the host advertises the contract', () => {
    const { provider } = createBridgeRuntime(ports(), '0.1.0')
    expect(provider.describeAssets?.()).toEqual(generated.assets)
    expect(provider.readAsset?.({ kind: 'skill', id: ID, locale: 'ko' })).toEqual({ body: generated.bodies['obsidian-meta-bind/ko'] })
    const absent = createBridgeRuntime(ports({ hostSupported: () => false }), '0.1.0')
    expect('describeAssets' in absent.provider).toBe(false)
    expect('readAsset' in absent.provider).toBe(false)
  })
})
