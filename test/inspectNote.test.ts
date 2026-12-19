import { describe, expect, it } from 'vitest'
import { inspectNote, noteFields, NoteFieldsError } from '../src/metabind/noteFields'
import { report } from '../src/metabind/report'
import { resolveMetaBind } from '../src/provider/capabilities'
import { fakeMetaBind, fence, inline, PATH, ports } from './fakeMetaBind'

function setup(saved: string) {
  const plugin = fakeMetaBind()
  const bridge = ports({ readNote: async () => saved }, plugin)
  const resolved = resolveMetaBind({ state: 'ready', plugin }, 'note_fields')
  if (!resolved.ok) throw new Error('Fake Meta Bind could not be resolved')
  return { bridge, ...resolved }
}

describe('inspectNote', () => {
  const button = fence('meta-bind-button', JSON.stringify({ id: 'go', hidden: true, action: { type: 'sleep', ms: 1 } }))
  const saved = [button, inline('BUTTON[go]'), inline('VIEW[{spent}][math:total]'), inline('INPUT[toggle:done]')].join('\n')

  it.each([
    ['saved note', { path: PATH }],
    ['draft', { path: PATH, text: button }],
    ['saved note from line', { path: PATH, fromLine: 5 }],
    ['excluded folder', { path: 'templates/Alpha.md' }],
  ])('renders the same output and evidence for %s', async (_name, args) => {
    const { bridge, parser, settings, math } = setup(saved)
    const inspection = await inspectNote(bridge, parser, settings, args, undefined, undefined, math)
    const result = await noteFields(bridge, parser, settings, args, undefined, math)
    expect(report(inspection.path, inspection.entries, inspection.draft, inspection.excluded, inspection.fromLine, inspection.scanned, inspection.emptyDraft)).toBe(result.text)
    expect(inspection.evidencePaths).toEqual(result.evidencePaths)
    expect(inspection.excludedBy).toBe(args.path.startsWith('templates/') ? 'templates' : undefined)
  })

  it('allows unlimited evidence while the model-facing limit remains in force', async () => {
    const markdown = Array.from({ length: 151 }, (_, i) => inline(`VIEW[{Source ${i}#key}]`)).join('\n')
    const { bridge, parser, settings } = setup(markdown)
    const inspection = await inspectNote(bridge, parser, settings, { path: PATH }, { maxEvidencePaths: Infinity })
    expect(inspection.entries).toHaveLength(151)
    expect(inspection.evidencePaths).toEqual([PATH, ...Array.from({ length: 151 }, (_, i) => `Projects/Source ${i}.md`)])
    await expect(noteFields(bridge, parser, settings, { path: PATH })).rejects.toMatchObject({ code: 'SOURCE_LIMIT' } satisfies Partial<NoteFieldsError>)
  })

  it('marks only an explicitly empty draft as empty', async () => {
    const { bridge, parser, settings } = setup('')
    for (const [text, expected] of [[undefined, false], ['', true], [' ', false], ['content', false]] as const) {
      const inspection = await inspectNote(bridge, parser, settings, { path: PATH, text })
      expect(inspection.emptyDraft).toBe(expected)
    }
  })
})
