import { factors, workloadFactorIndex } from './factors'
import { formatNumber } from './format'
import { workloadWeight } from './reliability'

export default function ReliabilityFormula() {
  const workload = workloadFactorIndex + 1
  return <div className="reliability-formula">
    <math display="inline">
      <mi>R</mi><mo>(</mo><mi>t</mi><mo>)</mo><mo>=</mo>
      <msup>
        <mrow><mo>(</mo><mn>1</mn><mo>−</mo><msub><mi>x</mi><mn>{workload}</mn></msub>
          <mo>(</mo><mi>t</mi><mo>)</mo><mo>)</mo>
        </mrow>
        <mn>{formatNumber(workloadWeight)}</mn>
      </msup>
      <mo>·</mo>
      <msup>
        <mrow><mo>(</mo>
          <msubsup><mo>∏</mo><mrow><mi>i</mi><mo>≠</mo><mn>{workload}</mn></mrow><mn>{factors.length}</mn></msubsup>
          <msub><mi>s</mi><mi>i</mi></msub><mo>(</mo><mi>t</mi><mo>)</mo><mo>)</mo>
        </mrow>
        <mfrac><mn>{formatNumber(1 - workloadWeight)}</mn><mn>{factors.length - 1}</mn></mfrac>
      </msup>
    </math>
  </div>
}
