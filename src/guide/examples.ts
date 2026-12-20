import { normalize } from '../metabind/answerCheck'
import { parseDeclaration, type ParserPort } from '../metabind/parse'
import type { Declaration } from '../metabind/scan'
import type { Example } from './content'
import type { GuideEnvironment } from './environment'

export type ExampleVerdict = { code: 'checked' | 'warning' | 'otherNote' | 'template' | 'buttonId' | 'code' | 'codeNeedsJs' | 'embed' | 'noNote'; detail?: string }

export function verdictText(v: ExampleVerdict | undefined): string | undefined {
  if (!v) return undefined
  switch (v.code) {
    case 'checked': return 'checked'
    case 'warning': return `accepted with a warning: ${v.detail}`
    case 'otherNote': return 'form checked; "Other note" must be the name of an existing note'
    case 'template': return `form only \u2014 works once a template named ${v.detail} exists`
    case 'buttonId': return 'needs a button with this id in the same note'
    case 'code': return 'code is not run'
    case 'codeNeedsJs': return 'code is not run; needs Meta Bind JavaScript turned on'
    case 'embed': return 'form only \u2014 the link must name an existing note'
    case 'noNote': return 'not checked: this vault has no note to check against'
  }
}

export function checkExample(example: Example, parser: ParserPort, ports: { anyNotePath(): string | undefined }, env: GuideEnvironment): string | undefined {
  return verdictText(checkExampleVerdict(example, parser, ports, env))
}

export function checkExampleVerdict(example: Example, parser: ParserPort, ports: { anyNotePath(): string | undefined }, env: GuideEnvironment): ExampleVerdict | undefined {
  const js = example.language === 'meta-bind-js-view' || /(?:type:\s*(?:inlineJS|js)\b|evaluate:\s*true)/.test(example.text)
  if (example.language === 'meta-bind-embed') return { code: 'embed' }
  if (example.check === 'form' && example.language !== 'meta-bind-button') return { code: js && env.settings.enableJs === false ? 'codeNeedsJs' : 'code' }
  if (example.check === 'template') {
    const templates = env.settings.inputFieldTemplates
    if (typeof templates !== 'object' || !templates.all.includes(example.template ?? '')) return { code: 'template', detail: String(example.template) }
  }
  const path = ports.anyNotePath()
  if (!path && example.check !== 'buttonId' && example.check !== 'form') return { code: 'noNote' }
  const kind = example.check === 'form' ? 'button block' : example.text.startsWith('VIEW[') ? 'VIEW' : example.text.startsWith('BUTTON[') ? 'BUTTON' : 'INPUT'
  let declaration: Declaration = { kind, source: example.text, line: 1, inline: example.place === 'inline' }
  if (example.check === 'otherNote') declaration = normalize(declaration)
  const parsed = parseDeclaration(declaration, path ?? '', parser, { ignoreCodeBlockRestrictions: env.settings.ignoreCodeBlockRestrictions === true })
  if (parsed.diagnostics.some(d => d.level === 'error')) return undefined
  if (example.check === 'form') return { code: js && env.settings.enableJs === false ? 'codeNeedsJs' : 'code' }
  if (example.check === 'buttonId') return { code: 'buttonId' }
  const warning = parsed.diagnostics.find(d => d.level === 'warning')
  if (warning) return { code: 'warning', detail: warning.effect.split(path ?? '\u0000').join('[note]').slice(0, 160) }
  if (example.check === 'otherNote') return { code: 'otherNote' }
  return { code: 'checked' }
}
