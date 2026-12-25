// Meta Bind usage guide, written for this plugin from the observed behaviour of Meta Bind 1.5.1 in a test vault and
// from the facts in facts.ts. Not copied from Meta Bind's documentation. English is what the model receives; Korean is
// shown to people whose Obsidian is in Korean. Both languages must hold the same blocks, examples and entries (tested).

export type Localized = { en: string; ko: string }
export type TopicId = 'overview' | 'inputs' | 'bind_targets' | 'views' | 'buttons' | 'templates' | 'javascript' | 'settings' | 'troubleshooting'
export const TOPICS: TopicId[] = ['overview', 'inputs', 'bind_targets', 'views', 'buttons', 'templates', 'javascript', 'settings', 'troubleshooting']

// How an example is checked when the guide is built (plan G4):
// parse — parsed against an existing note of the vault (never shown); otherNote — "Other note#" prefix removed, then parsed;
// template — parsed only when a template with that name exists, else "form only"; buttonId — syntax only;
// form — structure only (button blocks, JS views, embeds); code is never run.
export type ExampleCheck = 'parse' | 'otherNote' | 'template' | 'buttonId' | 'form'
export type Example = { text: string; place: 'inline' | 'block'; check: ExampleCheck; language?: 'meta-bind' | 'meta-bind-button' | 'meta-bind-js-view' | 'meta-bind-embed'; template?: string }

export type Block =
  // human: the label in src/human/text.ts that the help panel shows instead of this line (the line names a tool call or a tool).
  | { kind: 'text'; text: Localized; human?: 'helpByName' | 'helpCheckOneNote' }
  | { kind: 'example'; example: Example; caption?: Localized }
  // A list generated from facts.ts.
  | { kind: 'list'; list: 'inputTypes' | 'inputArguments' | 'viewTypes' | 'viewArguments' | 'buttonActions' | 'buttonStyles' | 'settings' }
  // A line about this vault: what needs a plugin, and whether it is on here.
  | { kind: 'needs'; what: Localized; dependency: 'dataview' | 'templater-obsidian' | 'js' }
  // Current value of a Meta Bind setting with its meaning (SETTING_NOTES).
  | { kind: 'setting'; key: string }

export type Topic = { title: Localized; blocks: Block[] }

const t = (en: string, ko: string): Extract<Block, { kind: 'text' }> => ({ kind: 'text', text: { en, ko } })
const ex = (text: string, check: ExampleCheck = 'parse', caption?: Localized): Block => ({ kind: 'example', example: { text, place: 'inline', check }, caption })
const block = (language: NonNullable<Example['language']>, text: string, check: ExampleCheck, caption?: Localized): Block =>
  ({ kind: 'example', example: { text, place: 'block', check, language }, caption })

// Checked in a test vault with Dataview 0.5.68 and the Bases of Obsidian 1.16.2: property unset, empty, a link and plain text; names with a space and with a hyphen; each choice picked in the rendered note.
export const FILTER_A_TABLE: Localized = {
  en: 'To filter a table of the same note by the chosen value, read it as this.property. Dataview block: WHERE !this.person OR owner = this.person. Bases block, as a filter: if(this.person, owner == this.person, true); with !this.person || … nothing shows before a choice is made. Both show every note while the property is empty; a choice for all notes is option(\'\', All). The value of each option must be what the notes hold: where owner is a link, write option([[Kim]], Kim). Put a property name with a space or a hyphen in brackets: this["due date"]; for the listed notes row["due date"] in Dataview, note["due date"] in Bases. A memory^ value cannot be read there.',
  ko: '같은 노트의 표를 고른 값으로 거르려면 this.속성으로 읽습니다. Dataview 블록: WHERE !this.person OR owner = this.person. Bases 블록의 필터: if(this.person, owner == this.person, true). !this.person || …로 쓰면 고르기 전에는 아무것도 보이지 않습니다. 둘 다 속성이 비어 있는 동안에는 모든 노트를 보입니다. 모두 보는 선택지는 option(\'\', 전체)입니다. 선택지의 값은 노트에 적힌 값과 같아야 합니다. owner가 링크면 option([[Kim]], Kim)으로 씁니다. 빈칸이나 붙임표가 든 속성 이름은 대괄호로 적습니다: this["due date"]. 표에 나오는 노트 쪽은 Dataview에서 row["due date"], Bases에서 note["due date"]입니다. memory^ 값은 거기서 읽을 수 없습니다.',
}
// Inputs that store one chosen value; their entries tell how a table reads it.
export const ONE_CHOICE_INPUTS = ['select', 'inlineSelect', 'suggester']

export const CONTENT: Record<TopicId, Topic> = {
  overview: {
    title: { en: 'Overview', ko: '개요' },
    blocks: [
      t('Meta Bind turns short declarations in a note into live controls bound to frontmatter properties. Changing a control writes the property; changing the property updates the control.',
        'Meta Bind는 노트 안의 짧은 선언을 frontmatter 속성에 묶인 살아 있는 조작부로 바꿉니다. 조작부를 바꾸면 속성이 바뀌고, 속성을 바꾸면 조작부가 따라 바뀝니다.'),
      t('- Input field: INPUT, then in brackets the input type with its arguments, a colon and the property. It edits the property (toggle, slider, inlineSelect, date, text, number and more). Topic inputs.',
        '- 입력 필드: INPUT 뒤 대괄호 안에 입력 종류와 인자, 콜론, 속성을 씁니다. 그 속성을 고칩니다(토글·슬라이더·inlineSelect·날짜·글·수 등). 주제 inputs.'),
      t('- View field: VIEW with an expression in brackets. It shows a value computed from properties. Topic views.',
        '- 보기 필드: VIEW 뒤 대괄호 안에 식을 씁니다. 속성으로 계산한 값을 보입니다. 주제 views.'),
      t('- Button: a meta-bind-button code block in YAML; BUTTON with a button id in brackets places it inside a line. Topic buttons.',
        '- 버튼: YAML로 쓴 meta-bind-button 코드 블록입니다. BUTTON 뒤 대괄호에 버튼 id를 쓰면 줄 안에 놓입니다. 주제 buttons.'),
      t('- Where they show: Reading view and Live Preview. In Source mode a declaration is plain text.',
        '- 보이는 곳: 읽기 보기와 실시간 미리보기. 소스 모드에서는 선언이 글자 그대로 보입니다.'),
      t('- Which property: the bind target, by default a property of the same note. Topic bind_targets.',
        '- 어느 속성인지: 바인드 대상이 정합니다. 기본은 같은 노트의 속성입니다. 주제 bind_targets.'),
      t('Smallest example, for a note with frontmatter status: todo and progress: 40:', '가장 작은 예(frontmatter에 status: todo, progress: 40이 있는 노트):'),
      ex('INPUT[inlineSelect(option(todo), option(doing), option(done)):status]'),
      ex('INPUT[slider(minValue(0), maxValue(100)):progress]'),
      ex('VIEW[{progress}]'),
      t('A property does not have to exist first: Meta Bind creates it when the control is first changed. defaultValue only shows a value while the property is empty; it never writes one.',
        '속성이 먼저 있을 필요는 없습니다. 조작부를 처음 바꿀 때 Meta Bind가 만듭니다. defaultValue는 속성이 비어 있을 때 값을 보이기만 하고, 쓰지는 않습니다.'),
      t('Put each declaration alone in its own backticks, in the note body (not in a frontmatter value). Text before or after it inside the same backticks breaks it.',
        '선언은 노트 본문에서 백틱 하나에 하나만 씁니다(frontmatter 값 자리에 쓰지 않습니다). 같은 백틱 안에 앞뒤로 글을 붙이면 그려지지 않습니다.'),
      t('Other topics: templates, javascript, settings, troubleshooting.', '다른 주제: templates, javascript, settings, troubleshooting.'),
    ],
  },
  inputs: {
    title: { en: 'Input fields', ko: '입력 필드' },
    blocks: [
      t('Input types. inline: allowed in backticks inside a line; block only: only in a meta-bind code block, unless the setting ignoreCodeBlockRestrictions is on.',
        '입력 종류. 인라인: 줄 안의 백틱에 쓸 수 있음. 블록만: meta-bind 코드 블록에만 씀(설정 ignoreCodeBlockRestrictions가 켜져 있으면 예외).'),
      { kind: 'setting', key: 'ignoreCodeBlockRestrictions' },
      { kind: 'list', list: 'inputTypes' },
      t('Arguments go in parentheses after the type, separated by commas. Wrap a value that holds a comma or a parenthesis in single quotes, for example option(\'a, b\').',
        '인자는 종류 뒤 괄호 안에 쉼표로 나눠 씁니다. 쉼표나 괄호가 든 값은 작은따옴표로 감쌉니다. 예: option(\'a, b\').'),
      { kind: 'list', list: 'inputArguments' },
      t('A block-only type in a meta-bind code block:', '블록만 되는 종류는 meta-bind 코드 블록에:'),
      block('meta-bind', 'INPUT[select(option(todo), option(doing), option(done)):status]', 'parse'),
      ex('INPUT[toggle(onValue(yes), offValue(no)):approved]'),
      ex('INPUT[number(placeholder(0)):budget]'),
      ex('INPUT[date:due]'),
      { ...t('Ask with name for one type or argument, for example {"topic":"inputs","name":"slider"}.', '종류나 인자 하나는 name으로 묻습니다. 예: {"topic":"inputs","name":"slider"}.'), human: 'helpByName' },
    ],
  },
  bind_targets: {
    title: { en: 'Bind targets', ko: '바인드 대상' },
    blocks: [
      t('A bind target says which value a field reads and writes: an optional storage, an optional note, then the property.',
        '바인드 대상은 필드가 읽고 쓰는 값을 정합니다: 저장소(생략 가능), 노트(생략 가능), 그리고 속성.'),
      t('- This note\'s frontmatter: just the property name (the default).', '- 이 노트의 frontmatter: 속성 이름만 씁니다(기본).'),
      ex('INPUT[toggle:done]'),
      t('- Another note: the note name, #, then the property. The note must exist; a name works when it is unique, use the path when names repeat. The property does not have to exist; it is created on the first change.',
        '- 다른 노트: 노트 이름, #, 속성. 노트는 있어야 합니다. 이름이 하나뿐이면 이름으로, 같은 이름이 있으면 경로로 씁니다. 속성은 없어도 되며 처음 바꿀 때 만들어집니다.'),
      ex('INPUT[toggle:Other note#done]', 'otherNote'),
      t('- Property names with spaces or other special characters: the name in double quotes inside square brackets. A name with spaces inside braces, or a bare name with spaces, does not work.',
        '- 띄어쓰기나 특수 문자가 든 속성 이름: 대괄호 안에 큰따옴표로 씁니다. 중괄호 안에 띄어 쓴 이름이나 띄어 쓴 이름을 그대로 쓰면 안 됩니다.'),
      ex('INPUT[toggle:["is completed"]]'),
      ex('INPUT[toggle:Other note#["is completed"]]', 'otherNote'),
      ex('VIEW[{["is completed"]}]'),
      t('- Nested values: a.b (the same as a["b"]); list items: a[0].', '- 중첩 값: a.b(a["b"]와 같음). 목록 항목: a[0].'),
      ex('INPUT[text:address.city]'),
      t('- Temporary storage, never saved in a note and gone when Obsidian restarts: memory^name keeps a value for this note only; globalMemory^name shares it across all notes.',
        '- 임시 저장(노트에 저장되지 않고 Obsidian을 다시 켜면 사라짐): memory^이름은 이 노트에만, globalMemory^이름은 모든 노트가 함께 씁니다.'),
      ex('INPUT[toggle:memory^showDetails]'),
      ex('INPUT[toggle:globalMemory^darkPreview]'),
      t('- In a VIEW expression every bind target is wrapped in braces: {status}, {Other note#status}.', '- VIEW 식에서는 바인드 대상을 중괄호로 감쌉니다: {status}, {Other note#status}.'),
      t(`- ${FILTER_A_TABLE.en}`, `- ${FILTER_A_TABLE.ko}`),
    ],
  },
  views: {
    title: { en: 'View fields', ko: '보기 필드' },
    blocks: [
      t('A view field shows a value computed from properties: VIEW, the expression in brackets, then optionally the view type and a write target in a second pair of brackets.',
        '보기 필드는 속성으로 계산한 값을 보입니다: VIEW, 대괄호 안의 식, 그리고 원하면 두 번째 대괄호에 보기 종류와 쓰기 대상.'),
      { kind: 'list', list: 'viewTypes' },
      ex('VIEW[round({spent} / {budget} * 100)]'),
      t('Text that belongs after the field, such as a % sign, goes outside the backticks.', '필드 뒤에 붙일 글(% 기호 등)은 백틱 밖에 씁니다.'),
      ex('VIEW[{owner} ({status})][text]'),
      ex('VIEW[{owner}][link]'),
      t('A math view shows a link as plain text; use the link type to show it as a link.', 'math 보기는 링크를 글자로 보입니다. 링크로 보이려면 link 종류를 씁니다.'),
      t('Writing the result: with a write target the view writes its result to that property whenever a note containing it is shown and the result differs from the stored value.',
        '결과 쓰기: 쓰기 대상이 있으면, 그 보기가 든 노트가 보일 때마다 결과가 저장 값과 다르면 그 속성에 씁니다.'),
      ex('VIEW[{spent} / {budget} * 100][math:rate]'),
      t('Do not write to a property the same view, or a field it depends on, reads: Meta Bind reports a dependency loop and the note can stop responding.',
        '같은 보기나 그 보기가 의존하는 필드가 읽는 속성에 쓰지 않습니다. Meta Bind가 의존 고리로 보고하고 노트가 멈출 수 있습니다.'),
      { kind: 'list', list: 'viewArguments' },
      t('A math view is not JavaScript. For JavaScript, see topic javascript.', 'math 보기는 JavaScript가 아닙니다. JavaScript는 주제 javascript.'),
      t('A view shows one value, not a list of notes. For a table of notes filtered by a chosen value use a Dataview or Bases block, see topic bind_targets.',
        '보기는 값 하나를 보이며 노트 목록을 만들지 않습니다. 고른 값으로 거른 노트 표는 Dataview나 Bases 블록으로 만듭니다. 주제 bind_targets.'),
    ],
  },
  buttons: {
    title: { en: 'Buttons', ko: '버튼' },
    blocks: [
      t('A button is a meta-bind-button code block in YAML. Required: label, style, and action (one) or actions (a list).',
        '버튼은 YAML로 쓴 meta-bind-button 코드 블록입니다. 꼭 있어야 하는 것: label, style, 그리고 action(하나) 또는 actions(목록).'),
      { kind: 'list', list: 'buttonStyles' },
      t('Optional: id (to place it elsewhere by id), hidden: true (the block itself shows nothing; the button shows only where its id is placed), icon, tooltip, class, cssStyle, backgroundImage.',
        '선택: id(다른 곳에 id로 놓을 때), hidden: true(블록 자체는 보이지 않고 id를 놓은 곳에만 보임), icon, tooltip, class, cssStyle, backgroundImage.'),
      block('meta-bind-button', ['label: Mark done', 'style: primary', 'id: mark-done', 'hidden: true', 'actions:', '  - type: updateMetadata', '    bindTarget: status', '    evaluate: false', '    value: done'].join('\n'), 'form'),
      t('Place it in a line by id; several ids separated by commas place several buttons in one line. The id must belong to a button block in the same note or to a button template in settings.',
        '줄 안에는 id로 놓습니다. 쉼표로 id를 여럿 쓰면 한 줄에 버튼 여럿이 놓입니다. id는 같은 노트의 버튼 블록이나 설정의 버튼 템플릿에 있어야 합니다.'),
      ex('BUTTON[mark-done]', 'buttonId'),
      t('Actions and the keys each needs:', '동작과 동작마다 필요한 키:'),
      { kind: 'list', list: 'buttonActions' },
      { kind: 'needs', what: { en: 'templaterCreateNote and runTemplaterFile', ko: 'templaterCreateNote·runTemplaterFile' }, dependency: 'templater-obsidian' },
      { kind: 'needs', what: { en: 'inlineJS, js and updateMetadata with evaluate: true', ko: 'inlineJS·js와 evaluate: true인 updateMetadata' }, dependency: 'js' },
      t('updateMetadata with evaluate: false stores value as written and needs no JavaScript. One updateMetadata action changes one property; use one action per property. createNote takes no template; unknown keys are ignored.',
        'evaluate: false인 updateMetadata는 value를 적힌 그대로 저장하고 JavaScript가 필요 없습니다. updateMetadata 하나는 속성 하나를 바꿉니다. 속성마다 동작을 하나씩 씁니다. createNote는 템플릿을 받지 않고, 모르는 키는 무시됩니다.'),
    ],
  },
  templates: {
    title: { en: 'Templates and embeds', ko: '템플릿과 임베드' },
    blocks: [
      t('Input field templates live in Meta Bind\'s settings (Input field templates): a name and a declaration. A note uses one by its name, then the bind target in a second pair of brackets.',
        '입력 필드 템플릿은 Meta Bind 설정(Input field templates)에 이름과 선언으로 저장합니다. 노트에서는 템플릿 이름을 쓰고 두 번째 대괄호에 바인드 대상을 씁니다.'),
      { kind: 'setting', key: 'inputFieldTemplates' },
      { kind: 'example', example: { text: 'INPUT[status-select][:status]', place: 'inline', check: 'template', template: 'status-select' } },
      t('Until a template with that name exists, Meta Bind shows "Could not find a template with the name …".', '그 이름의 템플릿이 생기기 전에는 Meta Bind가 "Could not find a template with the name …"을 보입니다.'),
      t('Button templates live in settings too (Button templates): a button saved by id, which any note can place by that id.',
        '버튼 템플릿도 설정(Button templates)에 둡니다. id로 저장한 버튼이고, 어느 노트든 그 id로 놓을 수 있습니다.'),
      { kind: 'setting', key: 'buttonTemplates' },
      t('Embeds: a meta-bind-embed code block with one link shows another note\'s fields, bound to the note that embeds it — a reusable set of fields.',
        '임베드: 링크 하나를 든 meta-bind-embed 코드 블록은 다른 노트의 필드를, 임베드한 노트에 묶어 보입니다 — 다시 쓰는 필드 묶음.'),
      block('meta-bind-embed', '[[Field set]]', 'form'),
    ],
  },
  javascript: {
    title: { en: 'JavaScript', ko: 'JavaScript' },
    blocks: [
      t('JavaScript in Meta Bind runs only with the JS Engine plugin and Meta Bind\'s JavaScript setting (enableJs) on.',
        'Meta Bind의 JavaScript는 JS Engine 플러그인과 Meta Bind의 JavaScript 설정(enableJs)이 켜져 있을 때만 돕니다.'),
      { kind: 'needs', what: { en: 'Everything in this topic', ko: '이 주제의 모든 것' }, dependency: 'js' },
      t('- JS view: a meta-bind-js-view code block (block only). The first lines bind properties ({spent} as spent; optionally save to {target}), then a line ---, then JavaScript that returns the value to show, reading context.bound.',
        '- JS 보기: meta-bind-js-view 코드 블록(블록만). 첫 줄들에서 속성을 묶고({spent} as spent, 원하면 save to {target}), --- 줄 뒤에 보일 값을 돌려주는 JavaScript를 씁니다(context.bound를 읽음).'),
      block('meta-bind-js-view', ['{spent} as spent', '{budget} as budget', '---', 'return Math.round(context.bound.spent / context.bound.budget * 100) + \'%\''].join('\n'), 'form'),
      t('- Button actions inlineJS and js, and updateMetadata with evaluate: true.', '- 버튼 동작 inlineJS·js와 evaluate: true인 updateMetadata.'),
      t('Without JavaScript, a math view computes arithmetic and math functions from properties:', 'JavaScript 없이도 math 보기는 속성으로 산술과 수학 함수를 계산합니다:'),
      ex('VIEW[round({spent} / {budget} * 100)]'),
    ],
  },
  settings: {
    title: { en: 'Settings', ko: '설정' },
    blocks: [
      t('Meta Bind\'s settings (Settings → Community plugins → Meta Bind), with the current value in this vault. This guide only reads them.',
        'Meta Bind 설정(설정 → 커뮤니티 플러그인 → Meta Bind)과 이 볼트의 지금 값입니다. 이 안내는 읽기만 합니다.'),
      { kind: 'list', list: 'settings' },
    ],
  },
  troubleshooting: {
    title: { en: 'Troubleshooting', ko: '문제 해결' },
    blocks: [
      t('Why a field does not appear or misbehaves, in the order to check:', '필드가 안 보이거나 이상할 때 볼 순서:'),
      t('1. Shown as plain text: the note is in Source mode. Switch to Reading view or Live Preview.', '1. 글자로만 보임: 소스 모드입니다. 읽기 보기나 실시간 미리보기로 바꿉니다.'),
      t('2. "[META_BIND] This folder has been excluded in the settings" in place of a field: the note is in an excluded folder. There Meta Bind does not show inline fields, inline buttons or meta-bind blocks, and a VIEW there does not write its result; button blocks, JS views and embeds still render, but the fields inside an embed follow the embedding note and are not shown either. Remove the folder from the setting, or move the note.',
        '2. 필드 자리에 "[META_BIND] This folder has been excluded in the settings": 노트가 제외 폴더 안에 있습니다. 거기서는 인라인 필드·인라인 버튼·meta-bind 블록이 보이지 않고, VIEW도 결과를 쓰지 않습니다. 버튼 블록·JS 보기·임베드는 그려지지만, 임베드 안의 필드는 품은 노트를 따르므로 역시 보이지 않습니다. 설정에서 폴더를 빼거나 노트를 옮깁니다.'),
      { kind: 'setting', key: 'excludedFolders' },
      t('3. A block-only input type written inline shows an error: put it in a meta-bind code block, or use inlineSelect, inlineList or inlineListSuggester.',
        '3. 블록만 되는 입력 종류를 줄 안에 쓰면 오류: meta-bind 코드 블록에 넣거나 inlineSelect·inlineList·inlineListSuggester를 씁니다.'),
      t('4. Text inside the same backticks before or after the declaration breaks it: keep only the declaration inside the backticks.',
        '4. 같은 백틱 안에서 선언 앞뒤에 글이 있으면 그려지지 않습니다: 백틱 안에는 선언만 둡니다.'),
      t('5. A declaration in a frontmatter value is not rendered and only spoils the property: put fields in the note body.',
        '5. frontmatter 값 자리의 선언은 그려지지 않고 속성 값만 망가집니다: 필드는 본문에 씁니다.'),
      { kind: 'needs', what: { en: '6. JavaScript features', ko: '6. JavaScript 기능' }, dependency: 'js' },
      { kind: 'needs', what: { en: '7. Templater button actions', ko: '7. Templater 버튼 동작' }, dependency: 'templater-obsidian' },
      { kind: 'needs', what: { en: '8. optionQuery choices of suggester, listSuggester and inlineListSuggester', ko: '8. suggester·listSuggester·inlineListSuggester의 optionQuery 선택지' }, dependency: 'dataview' },
      t('9. A view that writes to a property it reads is a dependency loop; the note can stop responding.', '9. 자기가 읽는 속성에 쓰는 보기는 의존 고리입니다. 노트가 멈출 수 있습니다.'),
      { ...t('To find the exact problem in one note, check that note with note_fields.', '노트 하나의 정확한 문제는 note_fields로 그 노트를 검사합니다.'), human: 'helpCheckOneNote' },
    ],
  },
}

// Meanings of settings, shown with their current value.
export const SETTING_NOTES: Record<string, Localized> = {
  devMode: { en: 'extra diagnostic output for Meta Bind development', ko: 'Meta Bind 개발용 진단 출력' },
  ignoreCodeBlockRestrictions: { en: 'when on, block-only input types may be written inline', ko: '켜면 블록만 되는 입력 종류도 줄 안에 쓸 수 있음' },
  preferredDateFormat: { en: 'format of the values date inputs store', ko: '날짜 입력이 저장하는 값의 형식' },
  firstWeekday: { en: 'first day shown in date pickers', ko: '날짜 선택기에 처음 보이는 요일' },
  syncInterval: { en: 'milliseconds between Meta Bind\'s syncs of field values with notes', ko: 'Meta Bind가 필드 값을 노트와 맞추는 간격(밀리초)' },
  enableJs: { en: 'JavaScript (JS views, inlineJS and js actions, updateMetadata with evaluate: true) runs only when on and JS Engine is loaded', ko: '켜져 있고 JS Engine이 있을 때만 JavaScript(JS 보기, inlineJS·js 동작, evaluate: true인 updateMetadata)가 돎' },
  viewFieldDisplayNullAsEmpty: { en: 'when on, a view shows nothing instead of null', ko: '켜면 보기가 null 대신 빈칸을 보임' },
  enableSyntaxHighlighting: { en: 'colors declarations in the editor', ko: '편집기에서 선언에 색을 입힘' },
  enableEditorRightClickMenu: { en: 'adds Meta Bind entries for inserting fields to the editor\'s right-click menu', ko: '편집기 오른쪽 클릭 메뉴에 필드 넣기 항목을 더함' },
  inputFieldTemplates: { en: 'named input field templates (topic templates)', ko: '이름 붙인 입력 필드 템플릿(주제 templates)' },
  buttonTemplates: { en: 'buttons saved by id (topic templates)', ko: 'id로 저장한 버튼(주제 templates)' },
  excludedFolders: { en: 'in notes inside these folders Meta Bind does not show inline fields, inline buttons or meta-bind blocks, also inside embeds (button blocks, JS views and embeds still render)', ko: '이 폴더 안의 노트에서는 인라인 필드·인라인 버튼·meta-bind 블록이 보이지 않음, 임베드 안도(버튼 블록·JS 보기·임베드는 그려짐)' },
}

// One sentence per entry for name lookups; the facts (inline, arguments, keys, defaults) come from facts.ts.
// G6: what optionQuery needs (ARGUMENT_NEEDS in facts.ts), named in the input entries of those types and in the optionQuery entry.
export const OPTION_QUERY_NEEDS: { input: Localized; arg: Localized } = {
  input: { en: 'optionQuery choices', ko: 'optionQuery 선택지' },
  arg: { en: 'optionQuery choices of suggester, listSuggester and inlineListSuggester', ko: 'suggester·listSuggester·inlineListSuggester의 optionQuery 선택지' },
}
// G6: optionQuery of imageSuggester and imageListSuggester (Meta Bind 1.5.1 reads the folder from the vault, no Dataview).
export const IMAGE_OPTION_QUERY_NOTE: Localized = {
  en: 'A folder in double quotes, such as "images" ("" for the whole vault); the images in it and in its subfolders are the choices. Needs no Dataview.',
  ko: '큰따옴표로 감싼 폴더(예: "images", 볼트 전체는 ""). 그 폴더와 하위 폴더의 그림이 선택지. Dataview가 필요 없음.',
}

export const ENTRY_NOTES: Record<string, Localized> = {
  'input:toggle': { en: 'An on/off switch.', ko: '켜고 끄는 스위치.' },
  'input:slider': { en: 'A handle dragged along a range of numbers.', ko: '수 범위를 끌어 고르는 손잡이.' },
  'input:text': { en: 'A one-line text box.', ko: '한 줄 글 상자.' },
  'input:textArea': { en: 'A multi-line text box.', ko: '여러 줄 글 상자.' },
  'input:select': { en: 'A list of choices shown open; one is picked.', ko: '펼쳐 보이는 선택지 목록에서 하나를 고름.' },
  'input:multiSelect': { en: 'A list of choices shown open; several can be picked.', ko: '펼쳐 보이는 선택지 목록에서 여럿을 고름.' },
  'input:date': { en: 'A date typed or picked; stored in the preferredDateFormat.', ko: '날짜를 입력하거나 고름. preferredDateFormat 형식으로 저장.' },
  'input:time': { en: 'A time of day.', ko: '시각.' },
  'input:datePicker': { en: 'A date picked from a calendar; stored in the preferredDateFormat.', ko: '달력에서 날짜를 고름. preferredDateFormat 형식으로 저장.' },
  'input:number': { en: 'A number box.', ko: '수 상자.' },
  'input:suggester': { en: 'A searchable list of choices, from option(...) or from notes found by optionQuery.', ko: '찾을 수 있는 선택지 목록. 선택지는 option(...)이나 optionQuery가 찾은 노트.' },
  'input:editor': { en: 'An editor for longer Markdown text.', ko: '긴 Markdown 글 편집기.' },
  'input:imageSuggester': { en: 'Picks an image from option(...) or from a folder given by optionQuery.', ko: 'option(...)이나 optionQuery가 준 폴더의 그림에서 고름.' },
  'input:progressBar': { en: 'A bar the user can drag, over a range of numbers.', ko: '끌어서 바꾸는 막대(수 범위).' },
  'input:inlineSelect': { en: 'A drop-down of choices inside a line.', ko: '줄 안의 펼침 선택 상자.' },
  'input:list': { en: 'An editable list of text items.', ko: '고칠 수 있는 글 항목 목록.' },
  'input:listSuggester': { en: 'A list whose items are picked like suggester choices.', ko: 'suggester처럼 고른 항목의 목록.' },
  'input:inlineListSuggester': { en: 'The inline form of listSuggester.', ko: 'listSuggester의 인라인 꼴.' },
  'input:inlineList': { en: 'The inline form of list.', ko: 'list의 인라인 꼴.' },
  'input:imageListSuggester': { en: 'A list of images picked like imageSuggester.', ko: 'imageSuggester처럼 고른 그림의 목록.' },
  'input:dateTime': { en: 'A date with a time.', ko: '날짜와 시각.' },
  'arg:addLabels': { en: 'Shows the minimum and maximum at the ends.', ko: '양 끝에 최솟값·최댓값을 보임.' },
  'arg:class': { en: 'Adds a CSS class to the field.', ko: '필드에 CSS 클래스를 더함.' },
  'arg:defaultValue': { en: 'The value shown while the property is empty; it is never written.', ko: '속성이 비어 있을 때 보이는 값. 쓰지는 않음.' },
  'arg:maxValue': { en: 'The upper end of the range (default 100).', ko: '범위의 위 끝(기본 100).' },
  'arg:minValue': { en: 'The lower end of the range (default 0).', ko: '범위의 아래 끝(기본 0).' },
  'arg:stepSize': { en: 'The step between values (default 1).', ko: '값 사이 간격(기본 1).' },
  'arg:offValue': { en: 'The value stored when the toggle is off (default false).', ko: '토글이 꺼졌을 때 저장할 값(기본 false).' },
  'arg:onValue': { en: 'The value stored when the toggle is on (default true).', ko: '토글이 켜졌을 때 저장할 값(기본 true).' },
  'arg:option': { en: 'One choice: option(value) or option(value, shown name). Repeat it for each choice. Double quotes are saved as part of the value; an empty value is option(\'\').', ko: '선택지 하나: option(값) 또는 option(값, 보일 이름). 선택지마다 되풀이. 큰따옴표는 값의 일부로 저장됨. 빈 값은 option(\'\').' },
  'arg:optionQuery': { en: 'Choices from the notes a Dataview source finds: a folder in double quotes, a #tag or a link — a source, not a full query (no LIST, TABLE, WHERE). For the image suggesters, a folder of images.', ko: 'Dataview 원천이 찾은 노트가 선택지: 큰따옴표로 감싼 폴더, #태그, 링크 — 원천이지 쿼리가 아님(LIST·TABLE·WHERE 없음). 그림 suggester는 그림 폴더.' },
  'arg:placeholder': { en: 'Grey hint text shown while the field is empty.', ko: '필드가 비어 있을 때 보이는 흐린 안내 글.' },
  'arg:showcase': { en: 'Shows the declaration together with the field, for notes that explain fields.', ko: '필드와 함께 선언을 보임(필드를 설명하는 노트용).' },
  'arg:title': { en: 'A heading shown above the field, which is then drawn as a card.', ko: '필드 위에 보이는 제목(필드가 카드 모양으로 그려짐).' },
  'arg:useLinks': { en: 'How a chosen note is stored: true as a full link with an alias, partial as [[Note]], false as the plain name.', ko: '고른 노트를 저장하는 꼴: true는 별칭 든 전체 링크, partial은 [[노트]], false는 이름 그대로.' },
  'arg:limit': { en: 'A limit: characters for text boxes, items for lists.', ko: '한도: 글 상자는 글자 수, 목록은 항목 수.' },
  'arg:multiLine': { en: 'Lets list items span several lines.', ko: '목록 항목을 여러 줄로 쓰게 함.' },
  'arg:allowOther': { en: 'Also accepts typed text that is not one of the choices.', ko: '선택지에 없는 입력 글도 받음.' },
  'view:math': { en: 'The default: arithmetic and math functions on properties.', ko: '기본: 속성으로 산술·수학 함수를 계산.' },
  'view:text': { en: 'Text with the values put in.', ko: '값을 넣은 글.' },
  'view:link': { en: 'Shows a property that holds a link as a link.', ko: '링크를 담은 속성을 링크로 보임.' },
  'view:image': { en: 'Shows the image a property points to.', ko: '속성이 가리키는 그림을 보임.' },
  'viewarg:renderMarkdown': { en: 'Renders a text view as Markdown.', ko: 'text 보기를 Markdown으로 그림.' },
  'viewarg:hidden': { en: 'Hides the view\'s output (useful with a write target).', ko: '보기 결과를 숨김(쓰기 대상과 함께 쓸 때).' },
  'viewarg:class': { en: 'Adds a CSS class to the view.', ko: '보기에 CSS 클래스를 더함.' },
  'action:command': { en: 'Runs an Obsidian command by its id.', ko: 'Obsidian 명령을 id로 실행.' },
  'action:js': { en: 'Runs a JavaScript file.', ko: 'JavaScript 파일을 실행.' },
  'action:open': { en: 'Opens a link or note.', ko: '링크나 노트를 엶.' },
  'action:input': { en: 'Inserts text into the input box that has focus, at its cursor (not into the note text).', ko: '포커스가 있는 입력 상자의 커서 자리에 글을 넣음(노트 본문이 아님).' },
  'action:sleep': { en: 'Waits, in milliseconds, between actions.', ko: '동작 사이에 기다림(밀리초).' },
  'action:templaterCreateNote': { en: 'Creates a note from a Templater template.', ko: 'Templater 템플릿으로 노트를 만듦.' },
  'action:runTemplaterFile': { en: 'Runs a Templater file.', ko: 'Templater 파일을 실행.' },
  'action:updateMetadata': { en: 'Sets one property; evaluate: false stores value as written.', ko: '속성 하나를 바꿈. evaluate: false면 value를 그대로 저장.' },
  'action:createNote': { en: 'Creates an empty note; it takes no template.', ko: '빈 노트를 만듦. 템플릿은 받지 않음.' },
  'action:replaceInNote': { en: 'Replaces a range of lines in this note.', ko: '이 노트의 줄 범위를 바꿈.' },
  'action:regexpReplaceInNote': { en: 'Replaces text matching a regular expression in this note.', ko: '이 노트에서 정규식에 맞는 글을 바꿈.' },
  'action:replaceSelf': { en: 'Replaces the button block itself with text.', ko: '버튼 블록 자체를 글로 바꿈.' },
  'action:insertIntoNote': { en: 'Inserts text at a line of this note.', ko: '이 노트의 한 줄에 글을 넣음.' },
  'action:inlineJS': { en: 'Runs JavaScript written in the button.', ko: '버튼에 적은 JavaScript를 실행.' },
}
