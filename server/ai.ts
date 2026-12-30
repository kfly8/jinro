import type { begin, Reply } from '../application/director'
import { check, requestBody } from '../application/speech'
import type { BudgetGuard } from './budget'

export async function speak(
  job: NonNullable<ReturnType<typeof begin>>,
  ai: Ai,
  budget: DurableObjectStub<BudgetGuard>,
): Promise<Reply> {
  try {
    const signal = AbortSignal.timeout(8000)
    const id = await budget.reserve(job.game)
    if (!id) return { kind: 'budget' }
    if (signal.aborted) return { kind: 'failure' }
    // The published types do not know 4.1 yet; the answer has the shape of 4.
    const answer = (await ai.run(
      '@cf/deepseek-ai/deepseek-v4.1-flash-1214',
      requestBody(job.m, job.i, Math.random),
      {
        signal,
      },
    )) as AiModels['@cf/deepseek-ai/deepseek-v4-flash-0731']['postProcessedOutputs']
    const usage = answer.usage
    if (usage && 'neurons' in usage && typeof usage.neurons === 'number')
      await budget.settle(id, usage.neurons)
    return { kind: 'response', output: check(answer.choices?.[0]?.message?.content ?? '', job.m, job.i) }
  } catch {
    return { kind: 'failure' }
  }
}
