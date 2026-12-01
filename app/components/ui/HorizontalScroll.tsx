'use client'

import { useEffect, useRef, useState, type ReactNode } from 'react'

/** Props of `HorizontalScroll`. `label` names the region while it scrolls. */
interface HorizontalScrollProps {
  readonly label: string
  readonly children: ReactNode
}

/**
 * Content that scrolls sideways when it is wider than its container (a wide table). While it overflows it is a named
 * region in the tab order, so keyboard users can reach it and scroll it; otherwise it adds no tab stop.
 */
export function HorizontalScroll({ label, children }: HorizontalScrollProps) {
  const ref = useRef<HTMLDivElement>(null)
  const [overflowing, setOverflowing] = useState(false)

  useEffect(() => {
    const element = ref.current

    if (!element) return undefined

    const observer = new ResizeObserver(() => setOverflowing(element.scrollWidth > element.clientWidth))

    observer.observe(element)
    if (element.firstElementChild) observer.observe(element.firstElementChild)

    return () => observer.disconnect()
  }, [])

  return (
    <div
      ref={ref}
      role={overflowing ? 'region' : undefined}
      aria-label={overflowing ? label : undefined}
      tabIndex={overflowing ? 0 : undefined}
      className="overflow-x-auto"
    >
      {children}
    </div>
  )
}
