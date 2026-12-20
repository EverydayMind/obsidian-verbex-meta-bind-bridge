import { expect, it } from 'vitest'
import { runCheck } from '../src/human/model'

it('applies only the latest check when results arrive out of order', async () => {
  let current = 0
  const applied: string[] = []
  const pending: Array<(value: string) => void> = []
  const run = () => runCheck(() => new Promise<string>(resolve => pending.push(resolve)), ++current, () => current, value => applied.push(value))
  const first = run(), second = run()
  pending[1]('second'); await second
  pending[0]('first'); await first
  expect(applied).toEqual(['second'])
})
