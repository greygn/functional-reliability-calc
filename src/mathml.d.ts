import type { DOMAttributes } from 'react'

type MathElementProps = DOMAttributes<MathMLElement>
type MathTokenProps = MathElementProps & { mathvariant?: 'normal' }

declare module 'react' {
  namespace JSX {
    interface IntrinsicElements {
      math: MathElementProps & { display?: 'block' | 'inline' }
      mrow: MathElementProps
      mfrac: MathElementProps
      msub: MathElementProps
      msup: MathElementProps
      msqrt: MathElementProps
      msubsup: MathElementProps
      munder: MathElementProps
      mspace: MathElementProps & { width?: string }
      mi: MathTokenProps
      mn: MathTokenProps
      mo: MathTokenProps
      mtext: MathTokenProps
    }
  }
}
