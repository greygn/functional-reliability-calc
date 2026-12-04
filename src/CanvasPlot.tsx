import { useEffect, useRef } from 'react'

type Props = {
  className: string
  draw: (plot: CanvasRenderingContext2D, width: number, height: number) => void
}

export default function CanvasPlot({ className, draw }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const element = canvas.current!
    const plot = element.getContext('2d')
    if (!plot) return

    function render() {
      const { width, height } = element.getBoundingClientRect()
      if (!plot || !width || !height) return
      const density = window.devicePixelRatio || 1
      element.width = Math.round(width * density)
      element.height = Math.round(height * density)
      plot.setTransform(density, 0, 0, density, 0, 0)
      draw(plot, width, height)
    }

    const observer = new ResizeObserver(render)
    observer.observe(element)
    render()
    return () => observer.disconnect()
  }, [draw])

  return <canvas ref={canvas} className={className} aria-hidden="true" />
}
