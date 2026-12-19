import { normalize } from '../metabind/answerCheck'
import { parseDeclaration, type ParserPort } from '../metabind/parse'
import type { Declaration } from '../metabind/scan'
import type { Example } from './content'
import type { GuideEnvironment } from './environment'

export function checkExample(example: Example, parser: ParserPort, ports: { anyNotePath(): string | undefined }, env: GuideEnvironment): string | undefined {
  const js = example.language === 'meta-bind-js-view' || /(?:type:\s*(?:inlineJS|js)\b|evaluate:\s*true)/.test(example.text)
  if (example.language === 'meta-bind-embed') return 'form only \u2014 the link must name an existing note'
  if (example.check === 'form' && example.language !== 'meta-bind-button') return 'code is not run' + (js && env.settings.enableJs === false ? '; needs Meta Bind JavaScript turned on' : '')
  if (example.check === 'template') {
    const templates = env.settings.inputFieldTemplates
    if (typeof templates !== 'object' || !templates.all.includes(example.template ?? '')) return `form only \u2014 works once a template named ${example.template} exists`
  }
  const path = ports.anyNotePath()
  if (!path && example.check !== 'buttonId' && example.check !== 'form') return 'not checked: this vault has no note to check against'
  const kind = example.check === 'form' ? 'button block' : example.text.startsWith('VIEW[') ? 'VIEW' : example.text.startsWith('BUTTON[') ? 'BUTTON' : 'INPUT'
  let declaration: Declaration = { kind, source: example.text, line: 1, inline: example.place === 'inline' }
  if (example.check === 'otherNote') declaration = normalize(declaration)
  const parsed = parseDeclaration(declaration, path ?? '', parser, { ignoreCodeBlockRestrictions: env.settings.ignoreCodeBlockRestrictions === true })
  if (parsed.diagnostics.some(d => d.level === 'error')) return undefined
  if (example.check === 'form') return 'code is not run' + (js && env.settings.enableJs === false ? '; needs Meta Bind JavaScript turned on' : '')
  if (example.check === 'buttonId') return 'needs a button with this id in the same note'
  const warning = parsed.diagnostics.find(d => d.level === 'warning')
  if (warning) return `accepted with a warning: ${warning.effect.split(path ?? '\u0000').join('[note]').slice(0, 160)}`
  if (example.check === 'otherNote') return 'form checked; "Other note" must be the name of an existing note'
  return 'checked'
}
