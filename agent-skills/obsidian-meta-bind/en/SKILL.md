---
name: Obsidian Meta Bind Guide
description: Helps write and check Meta Bind input fields, view fields and buttons, and read or change the values they show, through Verbex Meta Bind Bridge.
trigger_keywords: [meta bind, metabind, meta-bind, input field, view field, "INPUT[", "VIEW[", "BUTTON[", meta-bind-button, slider, toggle, dropdown, button, buttons]
applies_to: [markdown]
tools: [update_frontmatter]
preferred-tools:
  - plg__verbex-meta-bind-bridge__note_fields
  - plg__verbex-meta-bind-bridge__meta_bind_guide
required-plugins: [verbex-meta-bind-bridge, obsidian-meta-bind-plugin]
---

Apply this skill when the user wants Meta Bind fields in a note (input fields, view fields, buttons), asks what such fields show or do, or wants to change a value that a field shows.

Do not answer questions about how to use Meta Bind itself (syntax, arguments, bind targets, view fields, button actions, templates, JavaScript, settings, why a field does not appear) from memory, even when the question only asks whether something can be done. First call `meta_bind_guide` to check the relevant syntax and this vault's Meta Bind setup, then answer from those facts. Say when an installation state or behaviour could not be confirmed. Check a specific note or draft with `note_fields`.

Besides input fields, view fields and buttons, Meta Bind has input field templates and button templates (saved by name in its settings), JS views (`meta-bind-js-view` — like `js` and `inlineJS` button actions and `evaluate: true`, they need JS Engine and Meta Bind's JavaScript setting), embeds (`meta-bind-embed`) and temporary storage (`memory^`, `globalMemory^`). A math VIEW is not JavaScript. A `toggle` is not limited to true/false: `onValue` and `offValue` set the values it stores when on and off. Each input type has its own arguments; when unsure whether one exists, check with `meta_bind_guide` (`inputs`).

## What Meta Bind is

Meta Bind turns small declarations inside a note into live controls. Every value is a frontmatter property of a note:

- `INPUT[type(arguments):property]` shows an input (toggle, slider, select, date, ...) that edits a property.
- `VIEW[expression][type:writeTarget]` shows a value computed from properties, for example `VIEW[{spent} / {budget} * 100]`.
- Buttons are `meta-bind-button` code blocks (YAML) and can be placed inline with `BUTTON[id]`.

## Tool: `note_fields` (Verbex Meta Bind Bridge)

`note_fields` checks fields with Meta Bind's own parser. It never changes a file and never presses a button.

- `{"path": "<note>"}` lists every field in that note: what it is bound to, the stored value, the allowed values, what a VIEW shows, what each button would do, and every problem Meta Bind would silently ignore.
- `{"path": "<note>", "text": "<markdown>"}` checks Markdown you plan to put into that note, before you write it.
- When a result is cut, call again with `from_line` as the result says.

`meta_bind_guide` returns how to use Meta Bind, by topic, with this vault's Meta Bind setup and examples checked with the installed parser. It does not read notes.

## First-time users and sample requests

When the user only asks how to use it ("how do I use it?"), answer with `meta_bind_guide` and only offer a sample note. When the user wants to try Meta Bind ("make me a sample"):

1. Do not change the note that is open (a daily note, for example). Create a new note `Meta Bind sample.md` (in the folder the vault conventions suggest, if any) as one file with frontmatter and body; it goes through approval. Change the open note only when the user asks for it.
2. Keep the sample small: 2–3 properties, 2–3 inline inputs (`inlineSelect`, `slider`, `toggle`, `date`) and one `VIEW` that shows their value. Leave out VIEWs with a `math:` write target, date arithmetic, buttons and JavaScript.
3. After creating it, check it with `note_fields` (`path`) and fix any problem. Say that it was created only after this check.
4. Keep the answer to three short parts.
   - What it is: Meta Bind turns note properties (frontmatter) into controls such as dropdowns and sliders; using a control changes the property value.
   - Where to see it: in Reading view or Live Preview (Source mode shows the plain text).
   - What to try: change one field and watch the value change in the Properties panel.
   Add one line per field saying what it changes; do not restate the syntax in words.
5. When explaining the general form, do not put placeholders such as `INPUT[...]` or `INPUT[type:property]` in backticks. Put only declarations that really work in backticks.
6. If you cannot create the note, or the user wants the sample in chat only, put the whole note (with frontmatter) in **one** `text` fence whose outer fence has four backticks, and say "paste all of it into a new note" (so a ```` ```meta-bind ```` block inside does not close it).

## Workflow

1. To know which fields a note has, their values or what a button does, call `note_fields` with `path`. Do not guess from `read_file`: many mistakes look fine as text.
2. To add or fix fields: write the Markdown, call `note_fields` with `path` and `text`, fix every line marked `warning` or `error`, and repeat until it says the text is valid. The note must exist first; create it before checking. Do not insert text that still has an `error`. If you cannot fix it, do not insert it; say what is blocking.
3. Insert the checked text with the host's file edit tool (it goes through approval). Then call `note_fields` with `path` again. Say that fields were added only after this check.
4. To change a value a field shows, edit the frontmatter of the note that stores it with `update_frontmatter`. Use a value from the allowed values `note_fields` listed (same spelling, same type: a number for sliders, true/false for toggles). If the field is bound to another note (`Other Note#property`), edit that note.
5. If the result says a field writes notes or runs JavaScript when shown, tell the user before inserting it.

## Buttons

Verbex cannot press Meta Bind buttons. Never say you pressed one. Explain what the button does from `note_fields`. When the same change can be made with Verbex tools through approval (a property change with `update_frontmatter`, a new note with `create_from_template` or `write_file`), offer it or do it. Do not imitate `command`, `js` or `inlineJS` actions.

## Showing syntax in chat

Put Meta Bind syntax only inside a ```` ```text ```` fenced block in your answer. Inline code in a chat answer can become a live field bound to the note that is open.

This rule is for chat answers only. Declarations that must work in a note, and the `text` you check with `note_fields`, go in without an outer fence. A Meta Bind block inside another fence shows as text, not as a button or field (keep only usage examples in a fence).

## Syntax that works

Inline fields go inside backticks, whole: `` `INPUT[toggle:done]` ``. Text such as `%` goes outside the backticks.

Inputs that can be written inline: `toggle`, `slider`, `number`, `text`, `textArea`, `inlineSelect`, `date`, `datePicker`, `time`, `dateTime`, `suggester`, `inlineList`, `inlineListSuggester`. **Block only**: `select`, `multiSelect`, `list`, `listSuggester`, `progressBar`, `editor`, `imageListSuggester`.

- Block only means a ```` ```meta-bind ```` code block that holds exactly one declaration. Put the fences on their own lines (do not imitate a block with inline code):

````text
```meta-bind
INPUT[select(option(todo), option(doing), option(done)):status]
```
````

- Fields go in the note **body**. A declaration in a frontmatter value is not rendered and only breaks the property value; keep the value as it is (`status: doing`).
- Put only the declaration inside the backticks. `Status INPUT[...]` with other text before it is not rendered.
- Bind targets: `property`, `nested.property`, `Other Note#property` (another note, found like a link), `memory^name` (temporary, not saved).
- VIEW: `{property}` and `{Other Note#property}` inside the expression. `VIEW[...][math:property]` **writes** the result to `property` every time the note is shown.
- Buttons (as shown in chat; in a note, leave out the outer `text` fence):

````text
```meta-bind-button
label: Mark done
style: default
id: mark-done
hidden: true
actions:
  - type: updateMetadata
    bindTarget: status
    evaluate: false
    value: done
  - type: updateMetadata
    bindTarget: done
    evaluate: false
    value: true
```
`BUTTON[mark-done]`
````

One `updateMetadata` action changes one property. It needs `bindTarget`, `evaluate` (`false` to write the value as it is) and `value`. For two properties, use two actions.

`label` and `style` (default, primary, destructive, plain) are required. `meta_bind_guide` (`buttons`) lists the action types and their keys.

## Traps

- Choices are `option(value)`. `select(a, b)` has no choices; Meta Bind only warns.
- Ranges are `minValue`, `maxValue`, `stepSize`. `min(0)` is ignored.
- `createNote` takes no template. Unknown keys such as `template:` are dropped silently. `templaterCreateNote` (`templateFile`) creates from a template and works only in a vault where the Templater plugin is on. When `note_fields` says Templater is missing, tell the user and offer `createNote` without a template, or Verbex `create_from_template` (through approval).
- `hidden: true` hides the button block itself. The button then shows only where a `` `BUTTON[id]` `` line in the same note names its id; add the id to that line, or leave `hidden` out.
- Choice values must match the values the notes really use. Check them with `find_by_property` (`fields` shows the value distribution).
- There is no `BIND[...]` syntax and no Meta Bind callout. Use only the forms above.

## With Bases and Chart Hands

- A Base table and Meta Bind fields show the same frontmatter. A dashboard can embed a Base view (`![[Projects.base#Active]]`) next to VIEW fields that read other notes.
- For totals or averages per group, use the Base with `render_base`; when `render_base` offers `summaries`, pass them (for example `{"budget": "Sum"}`) instead of adding numbers yourself.
- Chart Hands cannot read `.base` files. Pass the numbers from `render_base` as `labels` and `series` values to `build_chart`. A chart is a copy of today's values; say that it must be rebuilt when the values change.
