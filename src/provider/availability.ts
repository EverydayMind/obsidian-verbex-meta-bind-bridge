import { resolveMetaBind, type Resolved } from './capabilities'
import type { MetaBindStatus } from './hostSupport'
import { TOOL_NAMES, type ToolName } from './protocol'

type Locale = 'ko' | 'en'
export type ToolAvailability = { version: 1; unavailable: Array<{ name: string; reason: string }> }

export function reasonFor(resolved: Resolved, locale: Locale): string | undefined {
  if (resolved.ok) return undefined
  const ko = locale === 'ko'
  switch (resolved.problem) {
    case 'disabled': return ko ? 'Meta Bind가 꺼져 있습니다' : 'Meta Bind is turned off'
    case 'not_ready': return ko ? 'Meta Bind가 아직 준비 중입니다' : 'Meta Bind is still starting'
    case 'api_missing': {
      const version = resolved.version ? ` (${resolved.version})` : ''
      const name = resolved.missing?.[0] ?? 'Meta Bind'
      const reason = ko ? `이 Meta Bind 판${version}에는 필요한 API(${name})가 없습니다`
        : `This Meta Bind version${version} lacks the required API (${name})`
      return reason.length > 200 ? `${reason.slice(0, 197)}...` : reason
    }
  }
}

export const unavailableReason = (tool: ToolName, status: MetaBindStatus, locale: Locale): string | undefined =>
  reasonFor(resolveMetaBind(status, tool), locale)

export function buildToolAvailability(readStatus: () => MetaBindStatus, readLocale: () => Locale): ToolAvailability {
  try {
    const status = readStatus()
    const locale = readLocale()
    const unavailable: ToolAvailability['unavailable'] = []
    for (const name of TOOL_NAMES) {
      const reason = unavailableReason(name, status, locale)
      if (reason) unavailable.push({ name, reason })
    }
    return { version: 1, unavailable }
  } catch {
    return { version: 1, unavailable: [] }
  }
}
