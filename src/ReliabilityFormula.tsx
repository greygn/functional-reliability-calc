import { factors, workloadFactorIndex } from './factors'
import { formatNumber } from './format'
import { interactionStrength, interactionWeights, workloadWeight } from './reliability'
import type { ReliabilityMethod } from './reliability'

function FactorScore({ index }: { index: number | 'i' }) {
  return <mrow>
    <msub><mi>s</mi>{index === 'i' ? <mi>i</mi> : <mn>{index + 1}</mn>}</msub>
    <mo>(</mo><mi>t</mi><mo>)</mo>
  </mrow>
}

export default function ReliabilityFormula({ method }: { method: ReliabilityMethod }) {
  const workload = workloadFactorIndex + 1
  if (method === 'interaction') {
    const x = (index: number) => <msub><mi>x</mi><mn>{index}</mn></msub>
    const strength = <mn>{formatNumber(interactionStrength)}</mn>
    return <div className="reliability-formula">
      <math display="inline">
        <mi>R</mi><mo>(</mo><mi>t</mi><mo>)</mo><mo>=</mo><mn>1</mn><mo>−</mo>
        <msqrt>
          <mn>{formatNumber(interactionWeights.hardware)}</mn>
          <msup>
            <mrow><mo>[</mo>{x(6)}<mo>(</mo><mn>1</mn><mo>−</mo>{strength}{x(9)}<mo>)</mo><mo>]</mo></mrow>
            <mn>2</mn>
          </msup>
          <mo>+</mo>
          <mn>{formatNumber(interactionWeights.software)}</mn>
          <msup>
            <mrow><mo>[</mo>{x(1)}<mo>(</mo><mn>1</mn><mo>−</mo>{strength}{x(5)}<mo>)</mo><mo>]</mo></mrow>
            <mn>2</mn>
          </msup>
          <mo>+</mo>
          <mn>{formatNumber(interactionWeights.operator)}</mn>
          <msup>
            <mrow>
              <mo>[</mo>{x(14)}<mo>(</mo><mn>1</mn><mo>+</mo>{strength}{x(12)}
              <mo>(</mo><mn>1</mn><mo>−</mo>{x(14)}<mo>)</mo><mo>)</mo><mo>]</mo>
            </mrow>
            <mn>2</mn>
          </msup>
        </msqrt>
      </math>
      <p>xᵢ — нормированное значение фактора в момент t. Резервирование ослабляет вклад аппаратных отказов,
        программная отказоустойчивость — вклад дефектов. Нагрузка на оператора усиливает вклад его ошибок.</p>
    </div>
  }

  return <div className="reliability-formula">
    <math display="inline">
      <mi>R</mi><mo>(</mo><mi>t</mi><mo>)</mo><mo>=</mo>
      <mn>{formatNumber(workloadWeight)}</mn><mo>·</mo><FactorScore index={workloadFactorIndex} />
      <mo>+</mo>
      <mfrac><mn>{formatNumber(1 - workloadWeight)}</mn><mn>{factors.length - 1}</mn></mfrac>
      <mo>·</mo>
      <msubsup><mo>∑</mo><mrow><mi>i</mi><mo>≠</mo><mn>{workload}</mn></mrow><mn>{factors.length}</mn></msubsup>
      <FactorScore index="i" />
    </math>
    <p>sᵢ — нормированная оценка фактора. Если меньшие значения благоприятнее, используется 1 − xᵢ.</p>
  </div>
}
