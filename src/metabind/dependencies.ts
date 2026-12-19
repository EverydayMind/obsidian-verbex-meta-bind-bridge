import { DEPENDENCIES } from '../guide/facts'
import type { Diagnostic } from './parse'

export type PluginLoaded = (id: string) => { version?: string } | undefined

export function dependencyAvailable(loaded: PluginLoaded, id: string, minimum: string): boolean {
  return versionAtLeast(loaded(id)?.version, minimum)
}

export function versionAtLeast(version: string | undefined, minimum: string): boolean {
  if (!version) return false
  const numbers = /^v?(\d+(?:\.\d+)*)/i.exec(version)?.[1].split('.').map(Number)
  if (!numbers) return false
  const required = minimum.split('.').map(Number)
  for (let i = 0; i < required.length; i++) {
    const difference = (numbers[i] ?? 0) - required[i]
    if (difference) return difference > 0
  }
  return true
}

export function jsDependency(jsEnabled: boolean, loaded: PluginLoaded, view = false): Diagnostic | undefined {
  const ending = view ? 'this view shows an error' : 'this action does nothing when the button is pressed'
  if (!jsEnabled) return { level: 'warning', effect: `needs Meta Bind's JavaScript setting, which is off — ${ending}` }
  if (!dependencyAvailable(loaded, 'js-engine', DEPENDENCIES['js-engine'].minimum)) return {
    level: 'warning', effect: `uses JS Engine, which is not loaded in this vault (Meta Bind needs ${DEPENDENCIES['js-engine'].name} ${DEPENDENCIES['js-engine'].minimum} or later) — ${view ? 'this view shows an error' : 'this action fails when the button is pressed'}`,
  }
}
