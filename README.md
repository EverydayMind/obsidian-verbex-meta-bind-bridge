# Verbex Meta Bind Bridge

Adds a read-only Meta Bind field checker to the Verbex AI agent.

## Requirements

- Obsidian 1.8.7 or newer
- Verbex 0.2.0 or newer, advertising `host-capabilities-v1`
- Meta Bind enabled (tested with Meta Bind 1.5.x)

Enable the bridge in Community plugins and approve it once in Verbex.

## What it adds

`note_fields` lists declarations, stored values, input constraints, supported VIEW results, and button effects. Pass `path` to inspect a saved note, or `path` and `text` to check Markdown you plan to insert into an existing note. The bridge also supplies the Obsidian Meta Bind Guide in English and Korean.

## Details

Meta Bind's own parsers check INPUT, VIEW, BUTTON, button YAML, and JavaScript view declarations. The bridge reads stored values through Obsidian's frontmatter cache. Results carry the inspected note and any other source notes they disclose, so Verbex can enforce AI privacy. For truncated results, repeat the call with the reported `from_line` and the same `path` and `text`, if supplied.

## Known limits

- The bridge never mounts fields, runs JavaScript, presses buttons, or edits notes. Use an approved Verbex edit to change stored properties.
- Temporary storage values are unavailable. Embeds are reported without expanding their contents.
- The bridge directly evaluates a small subset of math expressions. Custom functions or overrides registered through `mathJSImport` may make the rendered value differ. Text views return plain text or Markdown source.
- Button ID lookup uses settings templates and declarations in the inspected note or supplied text. It does not observe the live mount state.

## Settings

The settings tab shows Verbex compatibility, the Meta Bind version and state, and the supplied Skill. The bridge has no editable settings.

## Build

With Node.js 20 or newer, run `npm ci`, `npm run typecheck`, `npm test`, `npm run lint`, and `npm run build`. The build produces `main.js` and `dist/manifest.json`. Use `npm run build:repro` to check reproducibility.
