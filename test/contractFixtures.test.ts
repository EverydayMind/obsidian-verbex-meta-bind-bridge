import { createHash } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import fixtures from '../contracts/agentinterop/host-capabilities-v1/fixtures.json'
import hostManifest from '../contracts/agentinterop/host-capabilities-v1/manifest.json'
import { buildToolAvailability } from '../src/provider/availability'
import { fakeMetaBind } from './fakeMetaBind'
import answerManifest from '../contracts/agentinterop/answer-check-v1/manifest.json'
import savedNoteManifest from '../contracts/agentinterop/saved-note-hint-v1/manifest.json'
import answerFixtures from '../contracts/agentinterop/answer-check-v1/fixtures.json'
import { ANSWER_CHECK_CODES } from '../contracts/agentinterop/answer-check-v1/protocol'
import { checkAnswer as check } from '../src/metabind/answerCheck'
import { createBridgeRuntime } from '../src/provider/provider'
import { ports, PATH } from './fakeMetaBind'

const checkAnswer = (request: unknown, status: Parameters<typeof check>[1]) => check(request, status, () => PATH)

/** Verbex owns host-capabilities-v1. Keep the contract copies byte-identical. */
const hostRoot = path.resolve(__dirname, '../contracts/agentinterop/host-capabilities-v1')
const sorted = (keys: Iterable<string>) => [...keys].sort()

describe('host-capabilities-v1 contract copy', () => {
  it('matches the Verbex manifest (LF-normalized SHA-256) and lists every file', () => {
    for (const file of hostManifest.files) {
      const text = readFileSync(path.join(hostRoot, file.path), 'utf8').replace(/\r\n/g, '\n')
      expect({ path: file.path, sha256: createHash('sha256').update(text, 'utf8').digest('hex') }).toEqual({
        path: file.path,
        sha256: file.sha256,
      })
    }
    expect(sorted(hostManifest.files.map((f) => f.path))).toEqual(
      sorted(readdirSync(hostRoot).filter((name) => name !== 'manifest.json')),
    )
  })

  it('names the contract this plugin detects on the host advertisement', () => {
    expect(hostManifest.protocol).toBe('agentinterop')
    expect(hostManifest.contractVersion).toMatch(/^host-capabilities-v1-/)
  })

  it('emits the availability fixture envelope synchronously with provider-local names', () => {
    const fixture = fixtures.find(({ scope, kind, name }) => scope === 'contract' && kind === 'toolAvailability' && name === 'valid-empty')
    expect(fixture?.value).toBeDefined()
    expect(buildToolAvailability(() => ({ state: 'ready', plugin: fakeMetaBind() }), () => 'en')).toEqual(fixture?.value)
    const hidden = buildToolAvailability(() => ({ state: 'missing' }), () => 'en')
    expect(hidden).toEqual({ version: 1, unavailable: ['note_fields', 'meta_bind_guide'].map(name => ({ name, reason: 'Meta Bind is turned off' })) })
  })
})

describe('answer-check-v1 contract copy', () => {
  it('scans examples and synchronizes the optional member', () => {
    const text = ['intro', '````text', '`INPUT[toggle:done]`', '```meta-bind', 'INPUT[select:p]', '```', '`VIEW[{a}]%`', '````', '`INPUT[...]`', 'INPUT[toggle:x]'].join('\n')
    const status = () => ({ state: 'ready' as const, plugin: fakeMetaBind() })
    expect(checkAnswer({ text }, status)).toEqual({ version: 1, checked: 3, problems: [{ line: 7, code: 'not_closed' }] })
    expect(checkAnswer({ text: 'x'.repeat(20001) }, status).checked).toBe(0)
    expect(checkAnswer(null, status).checked).toBe(0)
    let enabled = false
    const runtime = createBridgeRuntime(ports({ answerCheckSupported: () => enabled }), '1')
    const original = runtime.provider.describeAssets
    expect(runtime.provider.answerCheck).toBeUndefined()
    enabled = true
    runtime.syncHostMembers()
    expect(Object.getOwnPropertyDescriptor(runtime.provider, 'answerCheck')?.value?.version).toBe(1)
    enabled = false
    runtime.syncHostMembers()
    expect(runtime.provider.answerCheck).toBeUndefined()
    expect(runtime.provider.describeAssets).toBe(original)
    runtime.dispose()
  })
  it('matches every manifest hash', () => {
    const root = path.resolve(__dirname, '../contracts/agentinterop/answer-check-v1')
    for (const file of answerManifest.files) {
      expect(createHash('sha256').update(readFileSync(path.join(root, file.path), 'utf8').replace(/\r\n/g, '\n')).digest('hex')).toBe(file.sha256)
    }
    expect(sorted(answerManifest.files.map((file) => file.path))).toEqual(sorted(readdirSync(root).filter((name) => name !== 'manifest.json')))
  })

  it('follows the result fixture rules', () => {
    const valid = (text: string, value: any) => value && Object.keys(value).sort().join(',') === 'checked,problems,version' && value.version === 1 && Number.isInteger(value.checked) && value.checked >= 0 &&
      Array.isArray(value.problems) && value.problems.length <= 20 && value.problems.every((problem: any, index: number) =>
        Object.keys(problem).sort().join(',') === 'code,line' && ANSWER_CHECK_CODES.includes(problem.code) &&
        Number.isInteger(problem.line) && problem.line >= 1 && problem.line <= text.split('\n').length &&
        (index === 0 || value.problems[index - 1].line <= problem.line))
    for (const fixture of answerFixtures.filter((entry) => entry.kind === 'result')) {
      expect(valid(fixture.text!, fixture.value)).toBe(fixture.expected === 'valid')
      expect(valid(fixture.text!, checkAnswer({ text: fixture.text }, ports().metaBind))).toBe(true)
    }
    const text = '`INPUT[toggle:done]`'
    expect(valid(text, checkAnswer({ text }, () => ({ state: 'ready', plugin: fakeMetaBind() })))).toBe(true)
  })
})

it('matches every saved-note-hint-v1 manifest hash and lists every file', () => {
  const root = path.resolve(__dirname, '../contracts/agentinterop/saved-note-hint-v1')
  for (const file of savedNoteManifest.files) {
    expect(createHash('sha256').update(readFileSync(path.join(root, file.path), 'utf8').replace(/\r\n/g, '\n')).digest('hex')).toBe(file.sha256)
  }
  expect(sorted(savedNoteManifest.files.map((file) => file.path))).toEqual(sorted(readdirSync(root).filter((name) => name !== 'manifest.json')))
})

it('matches the unwrapped declaration contract fixture', () => {
  const fixture = answerFixtures.find((entry) => entry.name === 'valid-not-wrapped-in-text-fence')!
  expect(checkAnswer({ text: fixture.text }, ports().metaBind)).toEqual(fixture.value)
})
