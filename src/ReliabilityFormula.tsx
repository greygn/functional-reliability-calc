import { reliabilityEquation } from './equations'
import { factors, workloadFactorIndex } from './factors'
import { formatNumber } from './format'
import { atTime, flowFormula, frac, add, time } from './mathParts'
import { workloadWeight } from './reliability'
import type { ReliabilityMethod } from './reliability'

function FactorScore({ index }: { index: number | 'i' }) {
  return <mrow>
    <msub><mi>s</mi>{index === 'i' ? <mi>i</mi> : <mn>{index + 1}</mn>}</msub>
    <mo>(</mo><mi>t</mi><mo>)</mo>
  </mrow>
}

export default function ReliabilityFormula({ method }: { method: ReliabilityMethod }) {
  if (method === 'matrix') {
    const { B, D } = reliabilityEquation
    const ids = [...B.terms, ...D.terms].map((term) => term[0])
    return <div className="reliability-formula">
      <math display="block">
        <mi>R</mi>{time}<mo>=</mo>{atTime('q', 'R')}<mo>=</mo>
        {frac(atTime('B', 'R'), add(atTime('B', 'R'), atTime('D', 'R')))}
      </math>
      {flowFormula('B', 'R', B)}
      {flowFormula('D', 'R', D)}
      <p>Потоки строятся по строке R матрицы причинно-следственных связей так же, как для факторов:
        +1 входит в B<sub>R</sub>, −1 — в D<sub>R</sub>. Функции влияния f<sub>{Math.min(...ids)}</sub>…f<sub>{Math.max(...ids)}</sub> приведены
        в уравнении R. Шкала R ограничена от 0 до 1, поэтому L = 0, s = 1 и R = q<sub>R</sub>.</p>
    </div>
  }

  return <div className="reliability-formula">
    <math display="inline">
      <mi>R</mi><mo>(</mo><mi>t</mi><mo>)</mo><mo>=</mo>
      <mn>{formatNumber(workloadWeight)}</mn><mo>·</mo><FactorScore index={workloadFactorIndex} />
      <mo>+</mo>
      <mfrac><mn>{formatNumber(1 - workloadWeight)}</mn><mn>{factors.length - 1}</mn></mfrac>
      <mo>·</mo>
      <msubsup><mo>∑</mo><mrow><mi>i</mi><mo>≠</mo><mn>{workloadFactorIndex + 1}</mn></mrow><mn>{factors.length}</mn></msubsup>
      <FactorScore index="i" />
    </math>
    <p>sᵢ — нормированная оценка фактора. Если меньшие значения благоприятнее, используется 1 − xᵢ.</p>
  </div>
}
