import { describe, expect, it } from 'vitest'
import { scanDeclarations } from '../src/metabind/scan'
import { fence, inline } from './fakeMetaBind'

describe('scanDeclarations', () => {
  it('preserves line numbers, skips frontmatter and other fences, and accepts CRLF and tildes', () => {
    const note = [
      '---', 'example: ' + inline('INPUT[text:skip]'), '---',
      'Text ' + inline('INPUT[text:title]'), '````text', inline('INPUT[text:skip]'), '```',
      '```` not a closer', '`````', '~~~meta-bind', 'INPUT[select:choice]', '~~~~', '',
      fence('meta-bind-button', 'label: Run'), fence('meta-bind-js-view', 'code'), fence('meta-bind-embed', '[[Beta]]'),
    ].join('\r\n')
    expect(scanDeclarations(note).map(({ line, kind, inline }) => [line, kind, inline])).toEqual([
      [4, 'INPUT', true], [10, 'INPUT', false], [14, 'button block', false], [17, 'JS view', false], [20, 'embed', false],
    ])
  })

  it('pairs exact backtick counts and skips unmatched and escaped delimiters', () => {
    const text = '``` unmatched `INPUT[text:a]` and `` INPUT[text:`b`] `` and \\`VIEW[{bad}]`\n\n`INPUT[text:c]\n`'
    const items = scanDeclarations(text)
    expect(items.map((x) => x.source)).toEqual(['INPUT[text:a]', 'INPUT[text:`b`]', 'VIEW[{bad}]`', 'INPUT[text:c] '])
    expect(items.map((x) => Boolean(x.problem))).toEqual([false, false, true, true])
  })

  it('reports nearly valid syntax and accepts percent signs outside the span', () => {
    const items = scanDeclarations([
      inline('VIEW[{spent}][math]%'), inline('VIEW[{spent}]') + '%', 'BUTTON[go]', inline('BIND[x]'),
      inline('input[x]'), inline('INPUT[date:due'), fence('meta-bind', 'INPUT[text:a]\nVIEW[{b}]'),
    ].join('\n'))
    expect(items.map(({ kind, problem }) => [kind, Boolean(problem)])).toEqual([
      ['VIEW', true], ['VIEW', false], ['BUTTON', true], ['unknown', true], ['INPUT', true], ['INPUT', true], ['INPUT', true],
    ])
    expect(items.at(-1)?.problem).toMatch(/one declaration/)
  })

  it('keeps an unclosed code fence through EOF', () => {
    expect(scanDeclarations('~~~text\n```\n' + inline('INPUT[text:a]'))).toEqual([])
  })

  it('tracks fences in blockquotes and nested list items without parsing their contents as inline code', () => {
    const note = [
      '> ~~~text', '> ' + inline('INPUT[text:skip]'), '> ~~~',
      '- First item', '  - Second item', '    ```meta-bind', '    INPUT[select:choice]', '    ```',
      '~~~text', '> ' + inline('INPUT[text:skip]'), '~~~', inline('INPUT[toggle:a]'),
    ].join('\n')
    expect(scanDeclarations(note).map(({ line, kind, inline }) => [line, kind, inline])).toEqual([
      [6, 'INPUT', false], [12, 'INPUT', true],
    ])
  })
})
