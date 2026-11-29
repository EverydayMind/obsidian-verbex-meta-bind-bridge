import { createHash } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import fixtures from '../contracts/agentinterop/host-capabilities-v1/fixtures.json'
import hostManifest from '../contracts/agentinterop/host-capabilities-v1/manifest.json'
import { buildToolAvailability } from '../src/provider/availability'
import { fakeMetaBind } from './fakeMetaBind'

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
    expect(hidden).toEqual({ version: 1, unavailable: [{ name: 'note_fields', reason: 'Meta Bind is turned off' }] })
  })
})
