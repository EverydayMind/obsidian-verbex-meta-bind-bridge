import { expect, it } from 'vitest'
import { nestedBlocks } from '../src/metabind/nestedBlocks'
import { scanDeclarations } from '../src/metabind/scan'
import { checkAnswer } from '../src/metabind/answerCheck'
import { createBridgeRuntime } from '../src/provider/provider'
import { fence, inline, PATH, ports } from './fakeMetaBind'

const button = JSON.stringify({ id: 'go', label: 'Go', style: 'default', action: { type: 'sleep', ms: 1 } })
const example = ['````text', '```meta-bind-button', button, '```', '````'].join('\n')
it('reports nested examples without changing the scanner or answer checking', async () => {
  expect(scanDeclarations(example)).toEqual([])
  expect(checkAnswer({ text: example }, ports().metaBind, () => PATH)).toEqual({ version: 1, checked: 1, problems: [] })
  const { provider } = createBridgeRuntime(ports(), '0.1.0')
  const result = (await provider.callTool('note_fields', { path: PATH, text: example + '\n' + inline('BUTTON[go]') })).content[0].text
  expect(result).toContain('0 ok, 1 warnings, 1 errors')
  expect(result).toContain('Meta Bind shows this block as text, not a button: it is inside the ````text fence opened at L1, so it was not checked. To make it work, write it without the outer fence; if it is an example, leave it.')
  expect(result).toContain('only inside the ````text fence at L1 (shown as text).')
  expect(result).toContain('(lines 6)')
  const valid = (await provider.callTool('note_fields', { path: PATH, text: example + '\n' + fence('meta-bind-button', button) + '\n' + inline('BUTTON[go]') })).content[0].text
  expect(valid).not.toContain('only inside')
  const pathProvider = createBridgeRuntime(ports({ readNote: async () => example }), '0.1.0').provider
  expect((await pathProvider.callTool('note_fields', { path: PATH })).content[0].text).toContain('L2 warning button block')
})

it('uses the scanner fence and container rules for all four languages', () => {
  for (const language of ['meta-bind', 'meta-bind-button', 'meta-bind-js-view', 'meta-bind-embed']) {
    for (const prefix of ['', '> ', '- ']) {
      const continuation = prefix === '- ' ? '  ' : prefix
      const text = [`${prefix}~~~~`, `${continuation}\`\`\`${language}`, `${continuation}body`].join('\n')
      expect(nestedBlocks(text, false, JSON.parse).entries).toHaveLength(1)
    }
  }
  expect(nestedBlocks('```text\n```meta-bind\nx\n```\n```meta-bind-button\n{}\n```', false, JSON.parse).entries).toHaveLength(1)
  expect(nestedBlocks('```text\n```\n```meta-bind\nx\n```', false, JSON.parse).entries).toHaveLength(0)
})
