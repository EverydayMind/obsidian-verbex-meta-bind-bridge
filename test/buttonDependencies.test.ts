import { describe, expect, it } from 'vitest'
import { dependencyAvailable, jsDependency } from '../src/metabind/dependencies'
import { pluginLoaded } from '../src/provider/hostSupport'
import { createBridgeRuntime } from '../src/provider/provider'
import { fakeMetaBind, fence, PATH, ports } from './fakeMetaBind'

describe('plugin dependencies', () => {
  it('checks loaded instances and numeric versions', () => {
    const loaded = (version?: string) => () => version ? { version } : undefined
    expect(dependencyAvailable(loaded(), 'x', '2.2.3')).toBe(false)
    expect(dependencyAvailable(loaded('2.2.2'), 'x', '2.2.3')).toBe(false)
    expect(dependencyAvailable(loaded('v2.2.3-beta'), 'x', '2.2.3')).toBe(true)
    expect(pluginLoaded({ plugins: { plugins: { x: { manifest: { version: '1' } } }, enabledPlugins: new Set() } }, 'x')).toEqual({ version: '1' })
    expect(jsDependency(false, loaded())?.effect).toContain('JavaScript setting, which is off')
    expect(jsDependency(true, loaded('0.3.4'))?.effect).toContain('JS Engine')
    expect(jsDependency(true, loaded('0.3.5'))).toBeUndefined()
  })
  it('warns about missing Templater and JavaScript views', async () => {
    const plugin = fakeMetaBind()
    const { provider } = createBridgeRuntime(ports({}, plugin), '1')
    const text = [fence('meta-bind-button', JSON.stringify({ label: 'T', style: 'default', action: { type: 'templaterCreateNote', templateFile: 'a' } })), fence('meta-bind-js-view', '---\nreturn 1')].join('\n')
    const result = await provider.callTool('note_fields', { path: PATH, text })
    expect(result.content[0].text).toContain('uses Templater, which is not loaded')
    expect(result.content[0].text).toContain('this view shows an error')
  })
  it('reports button dependencies and the createNote hint', async () => {
    const plugin = fakeMetaBind()
    const button = (action: object) => fence('meta-bind-button', JSON.stringify({ label: 'T', style: 'default', action }))
    const text = [button({ type: 'createNote', fileName: 'A', templateFile: 'T' }), button({ type: 'inlineJS', code: '1' })].join('\n')
    const runtime = createBridgeRuntime(ports({}, plugin), '1')
    const off = (await runtime.provider.callTool('note_fields', { path: PATH, text })).content[0].text
    expect(off).toContain('(Templater is not loaded in this vault)')
    expect(off).toContain("needs Meta Bind's JavaScript setting, which is off")
    expect(off).not.toContain('uses JS Engine, which is not loaded')
    plugin.settings.enableJs = true
    const on = (await runtime.provider.callTool('note_fields', { path: PATH, text })).content[0].text
    expect(on).toContain('uses JS Engine, which is not loaded')
  })
})
