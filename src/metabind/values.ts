import { record, type BindTarget } from './parse'
import { closestName } from './hints'

export type FrontmatterPort = (path: string) => unknown
export const TEMPORARY = 'temporary value, not stored in a note — not shown'

export function propertyPath(target: BindTarget): string {
  return target.storageProp.path.map(({ type, prop, index }, position) => {
    if (type === 'array') return `[${index}]`
    if (!/^[\p{L}_$][\p{L}\p{N}_$-]*$/u.test(prop)) return `[${JSON.stringify(prop)}]`
    return position === 0 ? prop : `.${prop}`
  }).join('')
}

export function describeTarget(target: BindTarget): string {
  const { storageType, storagePath } = target
  return `${storageType} ${propertyPath(target)}${storagePath ? ` in ${storagePath}` : ''}`
}

export function storedValue(target: BindTarget, frontmatter: FrontmatterPort): unknown {
  if (target.storageType !== 'frontmatter') return undefined
  let value = frontmatter(target.storagePath)
  for (const access of target.storageProp.path) {
    if (access.type === 'array' && !Array.isArray(value)) return undefined
    if (typeof value !== 'object' || value === null) return undefined
    const descriptor = Object.getOwnPropertyDescriptor(value, access.type === 'array' ? access.index : access.prop)
    value = descriptor?.value
  }
  return value
}

export function showValue(value: unknown): string {
  if (value === undefined) return 'not set'
  return JSON.stringify(value) ?? '<unavailable>'
}

export function similarProperty(target: BindTarget, frontmatter: FrontmatterPort): string | undefined {
  const part = target.storageProp.path[0]
  if (target.storageType !== 'frontmatter' || part.type !== 'object') return undefined
  const values = frontmatter(target.storagePath)
  if (!record(values) || Object.hasOwn(values, part.prop)) return undefined
  // Obsidian adds its frontmatter location to the cache.
  return closestName(part.prop, Object.keys(values).filter((key) => key !== 'position'))
}
