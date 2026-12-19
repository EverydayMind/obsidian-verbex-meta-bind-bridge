import type { BindTarget, Diagnostic, ParsedDeclaration } from './parse'
import { propertyPath } from './values'

const MID = 'Meta Bind treats this as a dependency loop (MB_BIND_TARGET "bind target dependency loop detected"). With Meta Bind 1.5.1 such a field rewrote the property before showing that error (a text link became a list), and VIEW[{n} + 1][math:n] made Obsidian stop responding.'

function overlaps(a: BindTarget, b: BindTarget): boolean {
  return a.storageType === b.storageType && a.storagePath === b.storagePath &&
    a.storageProp.path.slice(0, b.storageProp.path.length).every((part, i) =>
      part.type === b.storageProp.path[i].type && part.prop === b.storageProp.path[i].prop)
}

export function writeLoops(declarations: ParsedDeclaration[]): Map<ParsedDeclaration, Diagnostic[]> {
  const writers = declarations.flatMap((declaration, order) => {
    const d = declaration.details
    if (!d || (d.kind !== 'view' && d.kind !== 'js') || !d.writeTo) return []
    const inputs = d.kind === 'view' ? d.template.filter((part): part is BindTarget => typeof part !== 'string') : d.targets.map(({ target }) => target)
    return [{ declaration, order, writeTo: d.writeTo, inputs, kind: d.kind }]
  }).sort((a, b) => a.declaration.line - b.declaration.line || a.order - b.order)
  const edges = writers.map((w, i) => writers.flatMap((v, j) => i !== j && v.inputs.some((input) => overlaps(w.writeTo, input)) ? [j] : []))
  const result = new Map<ParsedDeclaration, Diagnostic[]>()
  writers.forEach((writer, start) => {
    const input = writer.inputs.find((target) => overlaps(writer.writeTo, target))
    let effect: string | undefined
    const out = propertyPath(writer.writeTo)
    if (input) {
      const read = propertyPath(input)
      effect = writer.kind === 'view'
        ? `This VIEW reads {${read}} and writes its result to ${out}, so each write changes its own input. ${MID} Write the result to another property, or remove :${out} to only display the value.`
        : `This JS view reads {${read}} and saves its result to ${out} (save to {${out}}), so each write changes its own input. ${MID} Save the result to another property, or remove save to {${out}} to only display the value.`
    } else {
      const queue: number[][] = [[start]]
      const visited = new Set([start])
      let cycle: number[] | undefined
      for (let cursor = 0; cursor < queue.length && !cycle; cursor++) {
        const path = queue[cursor]
        for (const next of edges[path[path.length - 1]]) {
          if (next === start) { cycle = path; break }
          if (!visited.has(next)) { visited.add(next); queue.push([...path, next]) }
        }
      }
      if (cycle) {
        const lines = cycle.map((i) => `L${writers[i].declaration.line}`)
        const names = lines.length === 2 ? lines.join(' and ') : `${lines.slice(0, -1).join(', ')} and ${lines.at(-1)}`
        const targets = cycle.map((i) => propertyPath(writers[i].writeTo))
        effect = `${names} write each other's inputs (${[...targets, targets[0]].join(' → ')}). ${MID} Write each result to a property that no field in this loop reads.`
      }
    }
    if (effect) result.set(writer.declaration, [{ level: 'error', effect }])
  })
  return result
}
