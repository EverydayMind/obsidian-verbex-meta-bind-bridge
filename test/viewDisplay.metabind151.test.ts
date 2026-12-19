import { describe, expect, it } from 'vitest'
import fixture from './fixtures/metabind-1.5.1-view-display.json'
import { createBridgeRuntime } from '../src/provider/provider'
import { inline, PATH, ports } from './fakeMetaBind'

const unsupported = new Set(['VIEW[{tags} + 1]', 'VIEW[{tags} * 2]', 'VIEW[min({tags})]', 'VIEW[concat({owner}, "!")]', 'VIEW[{owner} ? 1 : 0]', 'VIEW[false and ({owner} + 1)]', 'VIEW[sin({owner})]', 'VIEW[+{owner}]', 'VIEW[{status} == "active"]'])
const unpack = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(unpack)
  if (value && typeof value === 'object') {
    const obj = value as Record<string, unknown>
    if (typeof obj.$number === 'string') return Number(obj.$number)
    return Object.fromEntries(Object.entries(obj).map(([key, item]) => [key, unpack(item)]))
  }
  return value
}
describe('Meta Bind 1.5.1 recorded displays', () => {
  for (const [index, group] of fixture.groups.entries()) {
    for (const item of group.cases) it(`${index}: ${item.view}`, async () => {
      const provider = createBridgeRuntime(ports({ frontmatter: () => unpack(group.frontmatter) }), '0.1.0').provider
      const result = await provider.callTool('note_fields', { path: PATH, text: inline(item.view) })
      const body = result.content[0].text
      if (unsupported.has(item.view)) {
        expect(body).toContain('Display: not computed:')
        expect(body).not.toContain('shows an error box here')
      } else if (item.view.endsWith('[link]')) expect(body).toContain('Display omitted:')
      else if (item.view.endsWith('[text]')) expect(body).toContain(`Display: ${item.text}`)
      else if (item.errorBox) {
        expect(body).toContain(item.text)
        expect(body).not.toContain('  Display:')
      } else {
        const line = body.match(/^  Display: (.*)$/m)?.[1]
        expect(line, body).toBeDefined()
        let shown = line!.split(' — shown as plain text:')[0].replace(/ \(\{.* has no value; Meta Bind passes an empty value, which arithmetic counts as 0\)$/, '').replace(/ \(\{.* have no value; Meta Bind passes empty values, which arithmetic counts as 0\)$/, '')
        if (shown === '(empty)') shown = ''
        else if (shown.startsWith('"')) shown = JSON.parse(shown)
        expect(shown).toBe(item.text)
      }
      if (item.view.includes('[math:w1]')) expect(body).toContain('writes this error text to w1')
      if (item.view.includes('[math:w2]')) expect(body).toContain('Meta Bind writes the text "a,b" to w2 in Projects/Alpha.md, not a list.')
      if (/\[math:w[3-6]\]/.test(item.view)) {
        expect(body).not.toContain('Meta Bind writes the text')
        expect(body).not.toContain('writes this error text')
      }
    })
  }
})
