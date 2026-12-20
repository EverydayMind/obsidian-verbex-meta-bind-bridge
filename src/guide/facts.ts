// Facts about Meta Bind 1.5.x that the guide lists: names, booleans and value shapes needed to write declarations that
// Meta Bind accepts. Checked against the installed Meta Bind 1.5.1 in a test vault; button action keys come from
// buttonActionKeys.ts and block-only input types must equal BLOCK_ONLY in parse.ts (both checked by tests).

export type InputType = { inline: boolean; stores: 'boolean' | 'number' | 'text' | 'list' | 'date' | 'time' | 'datetime' | 'choice' | 'choices' | 'image' | 'images' }

// Every input type except Meta Bind's internal "invalid". inline: false means block-only (a meta-bind code block) unless
// the ignoreCodeBlockRestrictions setting is on.
export const INPUT_TYPES: Record<string, InputType> = {
  toggle: { inline: true, stores: 'boolean' },
  slider: { inline: true, stores: 'number' },
  text: { inline: true, stores: 'text' },
  textArea: { inline: true, stores: 'text' },
  select: { inline: false, stores: 'choice' },
  multiSelect: { inline: false, stores: 'choices' },
  date: { inline: true, stores: 'date' },
  time: { inline: true, stores: 'time' },
  datePicker: { inline: true, stores: 'date' },
  number: { inline: true, stores: 'number' },
  suggester: { inline: true, stores: 'choice' },
  editor: { inline: false, stores: 'text' },
  imageSuggester: { inline: true, stores: 'image' },
  progressBar: { inline: false, stores: 'number' },
  inlineSelect: { inline: true, stores: 'choice' },
  list: { inline: false, stores: 'list' },
  listSuggester: { inline: false, stores: 'choices' },
  inlineListSuggester: { inline: true, stores: 'choices' },
  inlineList: { inline: true, stores: 'list' },
  imageListSuggester: { inline: false, stores: 'images' },
  dateTime: { inline: true, stores: 'datetime' },
}

// Meta Bind 1.5.1: the suggester options function (FW) calls checkDependency('dataview') when optionQuery is given, and
// shows "Dataview needs to be installed and enabled to use suggest option queries." when it fails. The image suggesters use
// another function (AW) that reads the folder in double quotes, with its subfolders (kW), from the vault without Dataview.
export const ARGUMENT_NEEDS = { optionQuery: { dependency: 'dataview', types: ['suggester', 'listSuggester', 'inlineListSuggester'] } } as const
export const INPUT_FAMILIES: string[][] = [
  ['date', 'datePicker', 'dateTime', 'time'], ['number', 'slider', 'progressBar'],
  ['text', 'textArea', 'editor'], ['select', 'inlineSelect', 'suggester'],
  ['multiSelect', 'listSuggester', 'inlineListSuggester'], ['list', 'inlineList'],
  ['imageSuggester', 'imageListSuggester'],
]

export type ArgumentValue = { name: string; allowed?: string[] }
export type Argument = {
  // Input types the argument applies to; undefined means every input type.
  types?: string[]
  // Accepted value forms: each inner list is one accepted form (an empty list means the argument with no value).
  forms: ArgumentValue[][]
  repeatable: boolean
}

export const INPUT_ARGUMENTS: Record<string, Argument> = {
  addLabels: { types: ['slider', 'progressBar'], forms: [[], [{ name: 'value', allowed: ['true', 'false'] }]], repeatable: false },
  class: { forms: [[{ name: 'className' }]], repeatable: true },
  defaultValue: { forms: [[{ name: 'value' }]], repeatable: false },
  maxValue: { types: ['slider', 'progressBar'], forms: [[{ name: 'value', allowed: ['number'] }]], repeatable: false },
  minValue: { types: ['slider', 'progressBar'], forms: [[{ name: 'value', allowed: ['number'] }]], repeatable: false },
  stepSize: { types: ['slider', 'progressBar'], forms: [[{ name: 'value', allowed: ['number'] }]], repeatable: false },
  offValue: { types: ['toggle'], forms: [[{ name: 'value' }]], repeatable: false },
  onValue: { types: ['toggle'], forms: [[{ name: 'value' }]], repeatable: false },
  option: {
    types: ['select', 'multiSelect', 'suggester', 'imageSuggester', 'inlineSelect', 'listSuggester', 'inlineListSuggester', 'imageListSuggester'],
    forms: [[{ name: 'value' }], [{ name: 'value' }, { name: 'name' }]], repeatable: true,
  },
  optionQuery: {
    types: ['suggester', 'imageSuggester', 'listSuggester', 'inlineListSuggester', 'imageListSuggester'],
    forms: [[{ name: 'value' }]], repeatable: true,
  },
  placeholder: { types: ['text', 'textArea', 'number', 'list', 'inlineList'], forms: [[{ name: 'value' }]], repeatable: false },
  showcase: { forms: [[], [{ name: 'value', allowed: ['true', 'false'] }]], repeatable: false },
  title: { forms: [[{ name: 'value' }]], repeatable: false },
  useLinks: { types: ['suggester', 'listSuggester', 'inlineListSuggester'], forms: [[], [{ name: 'value', allowed: ['true', 'partial', 'false'] }]], repeatable: false },
  limit: { types: ['text', 'textArea', 'list', 'inlineList'], forms: [[{ name: 'value', allowed: ['number'] }]], repeatable: false },
  multiLine: { types: ['list'], forms: [[], [{ name: 'value', allowed: ['true', 'false'] }]], repeatable: false },
  allowOther: { types: ['suggester', 'listSuggester', 'inlineListSuggester'], forms: [[], [{ name: 'value', allowed: ['true', 'false'] }]], repeatable: false },
}

export const VIEW_TYPES = ['math', 'text', 'link', 'image'] as const

export const VIEW_ARGUMENTS: Record<string, Argument> = {
  renderMarkdown: { types: ['text'], forms: [[], [{ name: 'value', allowed: ['true', 'false'] }]], repeatable: false },
  hidden: { forms: [[], [{ name: 'value', allowed: ['true', 'false'] }]], repeatable: false },
  class: { forms: [[{ name: 'className' }]], repeatable: true },
}

export const BUTTON_STYLES = ['default', 'primary', 'destructive', 'plain'] as const

// Plugins Meta Bind uses, with the lowest version Meta Bind accepts (its own dependency check).
export const DEPENDENCIES = {
  dataview: { name: 'Dataview', minimum: '0.5.64' },
  'js-engine': { name: 'JS Engine', minimum: '0.3.5' },
  'templater-obsidian': { name: 'Templater', minimum: '2.2.3' },
} as const
export type DependencyId = keyof typeof DEPENDENCIES

// What each button action needs beyond Meta Bind itself.
export const ACTION_NEEDS: Record<string, DependencyId | 'js' | undefined> = {
  command: undefined, open: undefined, input: undefined, sleep: undefined,
  createNote: undefined, replaceInNote: undefined, replaceSelf: undefined, regexpReplaceInNote: undefined, insertIntoNote: undefined,
  updateMetadata: undefined, // evaluate: true needs JavaScript (js)
  templaterCreateNote: 'templater-obsidian', runTemplaterFile: 'templater-obsidian',
  js: 'js', inlineJS: 'js',
}

export type SettingFact = { default: boolean | number | string | string[] | [] ; kind: 'boolean' | 'number' | 'text' | 'folders' | 'templates' }

export const SETTINGS: Record<string, SettingFact> = {
  devMode: { default: false, kind: 'boolean' },
  ignoreCodeBlockRestrictions: { default: false, kind: 'boolean' },
  preferredDateFormat: { default: 'YYYY-MM-DD', kind: 'text' },
  firstWeekday: { default: 'Monday', kind: 'text' },
  syncInterval: { default: 200, kind: 'number' },
  enableJs: { default: false, kind: 'boolean' },
  viewFieldDisplayNullAsEmpty: { default: false, kind: 'boolean' },
  enableSyntaxHighlighting: { default: true, kind: 'boolean' },
  enableEditorRightClickMenu: { default: true, kind: 'boolean' },
  inputFieldTemplates: { default: [], kind: 'templates' },
  buttonTemplates: { default: [], kind: 'templates' },
  excludedFolders: { default: ['templates'], kind: 'folders' },
}
