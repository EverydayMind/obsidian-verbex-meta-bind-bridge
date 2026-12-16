import { describe, expect, it } from 'vitest'
import { evaluateMath, evaluateText } from '../src/metabind/viewEval'
import { target } from './fakeMetaBind'

const value = (name: string, value: unknown) => ({ target: target(name), value })

describe('VIEW evaluation', () => {
  it('matches the baseline formulas', () => {
    expect(evaluateMath(['round(', value('spent', 3200), ' / ', value('budget', 5000), ' * 100)'])).toEqual({ code: 'VALUE', text: '64' })
    expect(evaluateMath([value('budget', 5000), '-', value('spent', 3200)]).text).toBe('1800')
  })
  it.each([
    ['round(-2.5)', '-3'], ['round(1.005, 2)', '1.01'], ['round(-1.005, 2)', '-1.01'],
    ['-2^2 + 2^3^2', '508'], ['2^-3', '0.125'], ['floor(2.9) + ceil(2.1) + abs(-1)', '6'],
    ['min(3,4) + max(0,sqrt(9)) + 10%4', '8'], ['1 / 0', 'Infinity'],
  ])('computes %s', (expression, result) => {
    expect(evaluateMath([expression]).text).toBe(result)
  })
  it('substitutes numeric strings as atomic values', () => {
    expect(evaluateMath([value('n', ' -2 '), '^2']).text).toBe('4')
    expect(evaluateMath([value('n', '2.5e1'), ' + 5']).text).toBe('30')
  })
  it('reports missing values', () => {
    for (const missing of [undefined, null, '']) {
      expect(evaluateMath([value('budget', missing), ' / 5'])).toEqual({
        code: 'MISSING_VALUE', text: 'not computed: {budget} is not set in Projects/Alpha.md (Meta Bind would show Infinity or an error)',
      })
    }
  })
  it('distinguishes non-numeric stored values and preserves zero calculations', () => {
    for (const [stored, kind, preview] of [
      ['2026-06-30', 'string', '"2026-06-30"'], ['hello', 'string', '"hello"'],
      [['a', 'b'], 'array', '["a","b"]'], [' ', 'string', '" "'], [true, 'boolean', 'true'],
    ] as const) {
      expect(evaluateMath([value('budget', stored)])).toEqual({
        code: 'MISSING_VALUE', text: `not computed: {budget} in Projects/Alpha.md is not numeric (stored ${kind}: ${preview}; Meta Bind would show Infinity or an error)`,
      })
    }
    for (const zero of [0, '0']) expect(evaluateMath([value('budget', zero), ' + 5'])).toEqual({ code: 'VALUE', text: '5' })
    expect(evaluateMath([value('budget', 'x'.repeat(100))]).text).toContain('...')
  })
  it.each(['2 km to miles', 'sin(1)', '2(1 + 3)', '"foo (" + 1', '[1, 2]', 'sqrt(-4)', '2 +'])('leaves %s uncomputed', (source) => {
    expect(evaluateMath([source])).toEqual({
      code: 'UNSUPPORTED_EXPRESSION', text: expect.stringMatching(/^not computed: uses .*outside what this Bridge evaluates/),
    })
  })
  it.each(['round(1', '1)', '[1, 2', '1]', '([1)]', '2 km + (1'])('flags unbalanced delimiters in %s', (source) => {
    expect(evaluateMath([source])).toEqual({
      code: 'UNBALANCED_DELIMITERS', text: 'Meta Bind shows an error for this expression: unbalanced parentheses',
    })
  })
  it('finds unbalanced delimiters across a missing reference', () => {
    expect(evaluateMath(['round(', value('budget', undefined), ' / 5']).code).toBe('UNBALANCED_DELIMITERS')
  })
  it('joins text with Meta Bind null, array, and object rules', () => {
    const parts = ['Items: ', value('array', [null, '', 'a', { n: 1 }, [2, 3]]), ' / ', value('nil', null), ' / ', value('missing', undefined)]
    expect(evaluateText(parts, false)).toBe('Items: null, a, {"n":1}, [2,3] / null / null')
    expect(evaluateText(parts, true)).toBe('Items: a, {"n":1}, [2,3] /  / ')
  })
})
