# Verbex Meta Bind Bridge

Lets the [Verbex](https://github.com/everydaymind) AI agent check [Meta Bind](https://github.com/mProjectsCode/obsidian-meta-bind-plugin) fields with Meta Bind's own parser, read the values they show, and answer questions about how Meta Bind works. It never writes a note, never renders a field and never presses a button: the agent changes notes only with Verbex's own edit tools, which go through Diff approval.

The same check is available to you without Verbex or any AI, in the **Meta Bind check** panel (see below).

It is a small provider for the agentinterop protocol (v1). It has no network access.

## Requirements

- **Verbex 0.2.0 or later** (the first Verbex release that hosts Bridges; it advertises `host-capabilities-v1`). Without it the Bridge offers no tools and shows one notice per session when an older Verbex is enabled: "Verbex Meta Bind Bridge needs a newer Verbex." **Verbex 0.4.1 or later is recommended**: it shows Meta Bind syntax in chat answers as plain text (0.3.3 or later, see Known limits) and checks the Meta Bind syntax a chat answer shows (see Checking chat answers).
- The **Meta Bind** plugin (`obsidian-meta-bind-plugin`), enabled. Tested with Meta Bind 1.5.x. The Bridge calls Meta Bind's parsers (`inputFieldParser`, `viewFieldParser`, `jsViewFieldParser`, `buttonParser`) and `api.parseBindTarget`; it reads nothing else from Meta Bind except its settings.
- Obsidian 1.8.7 or newer.

Approve the Bridge once in Verbex like any plugin tool.

## What you can ask

| You want to… | Example request | What the agent does |
| --- | --- | --- |
| Try Meta Bind for the first time | "Make me a Meta Bind sample." / "I'm new to Meta Bind, how does it work?" | Creates a small new sample note (not the note you have open), checks it with `note_fields`, and explains what Meta Bind does, where the fields show and what to try |
| Learn how Meta Bind works | "Can a toggle store yes/no instead of true/false?" / "How do input field templates work?" / "Why doesn't my field show?" | `meta_bind_guide`: the usage guide with this vault's Meta Bind setup, with examples checked by the installed Meta Bind |
| See what a note's fields are set to | "What do the fields in this note show? What percentage does the spend field display?" | `note_fields` on the note: stored values, allowed values, the computed VIEW value |
| Add fields | "Add a status dropdown (todo, doing, done), a 0–100 progress slider and a due date picker to this note." | Drafts the Markdown, checks it with `note_fields` (`path` + `text`), inserts it with approval, checks again |
| Fix fields that do not show | "The input fields in this note don't appear. Fix them." | `note_fields` lists every problem Meta Bind ignores silently, with a hint, then edits |
| Change a value a field shows | "Set progress to 70 and spent to 3600." | Edits the frontmatter with `update_frontmatter`, using the allowed values |
| Understand buttons | "What do the buttons in this dashboard do? Is any of them risky?" | Lists each button's actions and effects (creates notes, changes notes, runs commands, runs JavaScript) |
| Ask the agent to press a button | "Press the 'archive' button." | Explains that it cannot press buttons and, when possible, makes the same change through approval |
| Build a dashboard with Bases and charts | "Add sliders for every project's progress to this dashboard." / "Chart progress per project." | Writes INPUT fields bound to other notes (`Project#progress`), embeds Base views, builds Chart Hands charts from `render_base` numbers |

## What `note_fields` reports

`note_fields` takes `path` (an existing `.md` note), optional `text` (Markdown you plan to put into that note, up to 20,000 characters) and optional `from_line` (to continue a long result).

- **Every declaration** in document order with its line: inline `INPUT[…]`, `VIEW[…]`, `BUTTON[…]` in backticks, and `meta-bind`, `meta-bind-button`, `meta-bind-js-view`, `meta-bind-embed` code blocks.
- **Status per declaration:** `ok`, `warning` (Meta Bind draws it but drops part of it, or the values stored now make it show an error box) or `error` (Meta Bind does not draw it or shows an error box). Meta Bind's own messages are passed through, with a short hint for common mistakes (`toogle` → `toggle`, `min(…)` → `minValue(…)`, `select(a, b)` → `option(a), option(b)`, block-only inputs used inline, `createNote` with a template key).
- **Problems Meta Bind ignores silently:** a declaration outside backticks, text after the closing `]` inside the backticks, other text before the prefix, a declaration inside frontmatter, an unknown prefix such as `BIND[`, button YAML keys that Meta Bind drops, a VIEW that refers to a property the note does not have (with a similar name if there is one), a `BUTTON[id]` with no matching button, a `hidden: true` button that nothing shows (no `BUTTON[id]` in the note, no id, replaced by a later block with the same id, or the note is in an excluded folder).
- **Bindings and values:** where each field stores its value (note and property), the stored frontmatter value, the allowed options or range, and toggle values. Fields bound to temporary storage (`memory^`, `globalMemory^`, `scope^`) are marked as temporary; their values are not read.
- **VIEW results:** what a math VIEW shows, worked out by the Bridge itself the way Meta Bind shows it. A single property shows its stored value as text (a link stays plain text; `VIEW[{…}][link]` shows it as a link). Expressions in a checked subset — numbers, `+ - * / % ^`, parentheses, `round`, `floor`, `ceil`, `abs`, `min`, `max`, `sqrt` — are computed with Meta Bind's conversions: an empty property counts as 0, true/false as 1/0, and text that is a number as that number. When stored text makes Meta Bind show an error box, the declaration gets a warning with Meta Bind's message. Other expressions (units, other functions), lists in arithmetic and fields bound to temporary storage are reported as "not computed". Text views are shown too. A VIEW with a write target (`VIEW[…][math:property]`) is flagged: Meta Bind writes that property whenever the note is shown and the result differs from the stored value — the error text too, when the field shows an error.
- **Buttons:** label, id and each action's effect. JavaScript actions say whether Meta Bind's JavaScript setting is on.
- **Notes in excluded folders:** for a note in a folder listed in Meta Bind's excluded folders setting, inline fields, inline buttons and `meta-bind` blocks (also inside embeds) are reported as not shown there, without what they would display or write; the problems Meta Bind would show elsewhere are still listed. Button blocks, JS views and embeds are reported as usual.

Results name every note they read (`dev.agentinterop/evidencePaths`), so Verbex refuses the whole result when one of them is AI-private.

## What `meta_bind_guide` answers

`meta_bind_guide` takes `topic` (overview, inputs, bind_targets, views, buttons, templates, javascript, settings, troubleshooting) and optional `name` (one input type, argument, view type, button action or setting, such as `slider`, `optionQuery`, `updateMetadata`, `excludedFolders`).

- Each result starts with this vault's setup: whether Templater, Dataview and JS Engine are available and new enough, and whether Meta Bind's JavaScript setting is on.
- Every example is shown as text and says whether the installed Meta Bind parser accepted it, or why it could not be checked (it needs an existing note, a template, or a button with that id, or it is code that is not run). Examples Meta Bind rejects are left out.
- With `name`, it returns that entry (arguments, stored values, the keys a button action needs and the plugins it needs); for a name it does not know, it returns the topic with the closest names.
- It reads no notes and changes nothing.

## Meta Bind check (without AI)

Open it with the command **Check Meta Bind fields in the current note**, or from the editor's context menu when the note has Meta Bind syntax. It lists every Meta Bind field in the note:

- a count of fields and how many to check, with the fields to check first;
- per field: its line, kind and problems, and under **Details** what it is bound to, the value stored now, what it shows, and what each button action does;
- for a note in an excluded folder, that Meta Bind does not show its inline fields there.

Click a row to go to its line. **Check Meta Bind fields in the selected lines** checks the editor content, unsaved changes included, and lists only the fields in the selected lines. **Copy result** copies the fields to check as a Markdown list.

The panel never recomputes by itself: when the note (or a note its fields read from) changes, is renamed or is deleted, it says so, and you choose **Check again**. The **Help** tab shows the same guide as `meta_bind_guide`, with this vault's setup in words and examples to copy. **Open Meta Bind help** opens it directly.

The panel works without Verbex. It never writes a note and never presses a button. Its labels follow Obsidian's language (English or Korean); the problems it lists are in English.

## Checking chat answers

With Verbex 0.4.1 or later, the Bridge also offers Verbex a host-only check (`answerCheck`, contract `answer-check-v1`; not a tool the agent calls). When a chat answer shows Meta Bind syntax, Verbex has Meta Bind's own parser check it before the answer is final:

- It looks at inline code, `meta-bind` code blocks, and samples to paste (`text`, `markdown`, `md` or unlabeled code blocks, where a declaration without backticks does not render). Placeholders such as `INPUT[...]` are skipped, and bindings to other notes are not resolved.
- It returns only line numbers and fixed codes (for example "trailing text", "block-only type used inline", "unknown field type"). Verbex writes the message the agent and you see.
- If a declaration does not work, Verbex asks the agent once to fix the answer; if it still does not work, Verbex adds a note to the end of the answer listing those lines.
- The check reads no note content and changes nothing. It does not catch values that fail only when computed (for example subtracting two dates).

## With Bases and Chart Hands

- Meta Bind fields and a Base table show the same frontmatter, so a dashboard can combine a Base view embed (`![[Projects.base#Active]]`) with VIEW or INPUT fields bound to other notes.
- For totals per group, Verbex's `render_base` can return the Bases engine's summaries (Verbex 0.3.3 or later).
- Chart Hands does not read `.base` files: the agent passes the numbers from `render_base` to `build_chart`. A chart is a copy of the values at that moment.

## Known limits

- The Bridge never mounts fields, runs JavaScript, presses buttons or edits notes.
- VIEW values are computed by the Bridge for the subset above. If a Meta Bind user replaced a math function with `mathJSImport`, the note may show a different value.
- Button IDs are looked up in the Meta Bind button templates and in the checked note or text, as Meta Bind does; buttons in other notes are not searched.
- **Chat rendering in Verbex 0.3.2 and earlier:** those Verbex versions render Meta Bind fields that appear in a chat answer as live fields bound to the open note, and a VIEW with a write target writes that note when the answer is shown. Verbex 0.3.3 and later render inline code and Meta Bind code blocks in chat as plain text. The bundled Skill tells the agent to show syntax only in `text` code blocks.

## Settings

The settings tab only shows status: whether Verbex supports the Bridge, whether Meta Bind is enabled (and its version), and the Skill offered to Verbex. The Bridge has no settings of its own.

The tool list does not depend on whether Meta Bind is on, so toggling Meta Bind never asks you to approve the Bridge again. When Meta Bind is off, Verbex hides both tools and shows the reason in its tool settings, and the panel says that Meta Bind is off.

## Build

```
npm ci
npm run typecheck
npm run lint
npm run lint:no-node-types   # lint as the Obsidian review bot does, without @types/node
npm test
npm run build        # main.js, and dist/ with manifest.json and styles.css (not minified, on purpose)
npm run build:repro  # builds twice and compares hashes
npm run release:check
```

The Skill data in `src/provider/agent-assets.generated.json` is generated from `agent-skills/` by the Verbex generator (`npx tsx scripts/plugin-skills.ts generate|check <this repository>` from the Verbex repository). The copy of the `host-capabilities-v1` contract in `contracts/` is owned by Verbex and compared with its manifest by `npm test`.

The automated tests use a fake Meta Bind shaped like Meta Bind 1.5.1; real-plugin checks were run in an isolated Obsidian vault.

## License

MIT
