import { describe, expect, it, vi } from 'vitest'
import type { Plugin } from 'obsidian'
import { installHumanView } from '../src/human/checkView'
import { ports } from './fakeMetaBind'

describe('human command availability', () => {
  it('registers the specified commands and gates checks on Meta Bind and editor content', () => {
    const commands: Record<string, any> = {}
    let menuCallback: any
    const app = { workspace: { getActiveFile: () => ({ path: 'note.md', extension: 'md' }), on: (_name: string, cb: unknown) => { menuCallback = cb; return {} } } }
    const plugin = { app, registerView: vi.fn(), registerEvent: vi.fn(), addCommand: (command: any) => { commands[command.id] = command } } as unknown as Plugin
    const options = ports()
    installHumanView(plugin, options)
    expect(Object.keys(commands)).toEqual(['check-current-note', 'check-selection', 'open-guide'])
    expect(commands['check-current-note'].checkCallback(true)).toBe(true)
    const editor = { getValue: () => 'INPUT[text:foo]', getSelection: () => 'selected' }
    expect(commands['check-selection'].editorCheckCallback(true, editor)).toBe(true)
    expect(commands['check-selection'].editorCheckCallback(true, { ...editor, getSelection: () => '' })).toBe(false)
    const items: string[] = []
    const menu = { addItem: (callback: any) => callback({ setTitle: (title: string) => { items.push(title); return { setIcon: () => ({ onClick: () => {} }) } } }) }
    menuCallback(menu, editor, { file: { path: 'note.md', extension: 'md' } })
    expect(items).toEqual(['Check Meta Bind fields', 'Check Meta Bind fields in the selected lines'])
    items.length = 0
    menuCallback(menu, { ...editor, getValue: () => 'ordinary text' }, { file: { path: 'note.md', extension: 'md' } })
    expect(items).toEqual([])
    options.metaBind = () => ({ state: 'missing' })
    expect(commands['check-current-note'].checkCallback(true)).toBe(false)
    expect(commands['check-selection'].editorCheckCallback(true, editor)).toBe(false)
    menuCallback(menu, editor, { file: { path: 'note.md', extension: 'md' } })
    expect(items).toEqual([])
  })
})
