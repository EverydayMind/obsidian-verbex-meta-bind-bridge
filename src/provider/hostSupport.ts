import { HOST_ADVERTISEMENT, HOST_CAPABILITIES_CONTRACT, META_BIND_PLUGIN_ID, VERBEX_PLUGIN_ID } from './protocol'

export type HostSupport = 'supported' | 'not_found' | 'unknown'
export type MetaBindStatus = {
  state: 'missing' | 'not_ready' | 'ready'
  version?: string
  plugin?: Record<string, unknown>
}

type PluginRegistry = { plugins?: Record<string, unknown>; enabledPlugins?: Set<string> }
const registryOf = (app: unknown): PluginRegistry | undefined =>
  (app as { plugins?: PluginRegistry } | undefined)?.plugins

export function pluginLoaded(app: unknown, id: string): { version?: string } | undefined {
  const instance = registryOf(app)?.plugins?.[id] as { manifest?: { version?: unknown } } | undefined
  if (!instance) return undefined
  const version = instance.manifest?.version
  return { version: typeof version === 'string' ? version : undefined }
}

export function hostSupport(app: unknown): HostSupport {
  return contractSupport(app, HOST_CAPABILITIES_CONTRACT)
}

export function contractSupport(app: unknown, contract: string): HostSupport {
  const plugins = registryOf(app)?.plugins
  if (!plugins || typeof plugins !== 'object') return 'unknown'
  for (const instance of Object.values(plugins)) {
    if (!instance || typeof instance !== 'object') continue
    const descriptor = Object.getOwnPropertyDescriptor(instance, HOST_ADVERTISEMENT)
    if (!descriptor || !('value' in descriptor)) continue
    const advertisement = descriptor.value as { protocol?: unknown; contracts?: unknown }
    if (advertisement?.protocol === 'agentinterop' && Array.isArray(advertisement.contracts) &&
      advertisement.contracts.includes(contract)) return 'supported'
  }
  return 'not_found'
}

export function verbexNeedsUpdate(app: unknown): boolean {
  return registryOf(app)?.enabledPlugins?.has(VERBEX_PLUGIN_ID) === true && hostSupport(app) !== 'supported'
}

export function metaBindStatus(app: unknown): MetaBindStatus {
  try {
    const registry = registryOf(app)
    if (!registry?.enabledPlugins?.has(META_BIND_PLUGIN_ID)) return { state: 'missing' }
    const instance = registry.plugins?.[META_BIND_PLUGIN_ID]
    if (!instance || typeof instance !== 'object') return { state: 'not_ready' }
    const plugin = instance as Record<string, unknown>
    const version = (plugin.manifest as { version?: unknown } | undefined)?.version
    return {
      state: plugin.api == null ? 'not_ready' : 'ready',
      version: typeof version === 'string' ? version : undefined,
      plugin,
    }
  } catch {
    return { state: 'not_ready' }
  }
}

export function pickLocale(raw: unknown): 'ko' | 'en' {
  return typeof raw === 'string' && raw.toLowerCase().startsWith('ko') ? 'ko' : 'en'
}
