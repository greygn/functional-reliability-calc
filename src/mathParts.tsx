import { Fragment } from 'react'
import type { ReactNode } from 'react'
import type { Activation, Flow } from './equations'
import { formatNumber } from './format'

export const num = (value: number) => <mn>{formatNumber(value)}</mn>
export const variable = (name: string) => <mi>{name}</mi>
export const sub = (name: string, index: number | string) => <msub>{variable(name)}{typeof index === 'number' ? <mn>{index}</mn> : <mi>{index}</mi>}</msub>
export const parens = (...nodes: ReactNode[]) => <mrow><mo>(</mo>{nodes.map((node, i) => <Fragment key={i}>{node}</Fragment>)}<mo>)</mo></mrow>
export const frac = (top: ReactNode, bottom: ReactNode) => <mfrac>{top}{bottom}</mfrac>
export const add = (...nodes: ReactNode[]) => combine('+', nodes)
export const mul = (...nodes: ReactNode[]) => combine('·', nodes)
export const time = parens(variable('t'))
export const atTime = (name: string, index: number | string) => <mrow>{sub(name, index)}{time}</mrow>
export const targetAt = (index: number | 'i', moment = time) => <mrow><msup>{sub('m', index)}<mo>*</mo></msup>{moment}</mrow>

export function combine(sign: string, nodes: ReactNode[]) {
  return <mrow>{nodes.map((node, i) => <Fragment key={i}>{i > 0 && <mo>{sign}</mo>}{node}</Fragment>)}</mrow>
}

const block = (children: ReactNode) => <math display="block">{children}</math>

export function activationFormula([id, source, kind, a, b, c, center]: Activation) {
  const x = sub('x', source)
  const e = (exponent: ReactNode) => <msup><mi mathvariant="normal">e</mi>{exponent}</msup>
  let expression: ReactNode

  switch (kind) {
    case 'power':
      expression = add(num(a), mul(num(b), <msup>{x}{num(c)}</msup>))
      break
    case 'exp':
      expression = mul(num(a), e(mul(num(b), x)))
      break
    case 'linear':
      expression = add(num(a), mul(num(b), x))
      break
    case 'log':
      expression = add(num(a), mul(num(b), <mrow><mi mathvariant="normal">ln</mi>{parens(add(num(1), mul(num(c), x)))}</mrow>))
      break
    case 'sigmoid':
      expression = add(num(a), frac(num(b), add(num(1), e(
        <mrow><mo>−</mo>{num(c)}{parens(combine('−', [x, num(center)]))}</mrow>,
      ))))
      break
    case 'rational':
      expression = add(num(a), frac(mul(num(b), x), combine('−', [num(1), mul(num(c), x)])))
      break
  }

  return block(<>{sub('f', id)}{parens(x)}<mo>=</mo>{expression}</>)
}

export function flowFormula(name: 'B' | 'D', factor: number | string, flow: Flow) {
  const terms = flow.terms.map(([id, source]) => frac(
    <mrow>{sub('f', id)}{parens(atTime('x', source))}</mrow>,
    <mrow>{sub('f', id)}{parens(<mrow>{sub('x', source)}{parens(num(0))}</mrow>)}</mrow>,
  ))
  const shocks = flow.shocks.map((id) => sub('u', id))
  const meanShock = shocks.length === 1 ? shocks[0] : frac(add(...shocks), num(shocks.length))
  const product = terms.length === 1 ? terms[0] : <msup>{parens(mul(...terms))}{frac(num(1), num(terms.length))}</msup>

  return block(<>{atTime(name, factor)}<mo>=</mo>{shocks.length ? mul(product, parens(add(num(1), meanShock))) : product}</>)
}

