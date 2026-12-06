'use client'

import { useEffect, useRef, useState, type ReactNode } from 'react'

import { cn } from './classNames'

/** Props of `HorizontalScroll`. `label` names the region while it scrolls. */
interface HorizontalScrollProps {
  readonly label: string
  readonly children: ReactNode
  readonly className?: string | undefined
}

/**
 * Content that scrolls sideways when it is wider than its container (a wide table). While it overflows it is a named
 * region in the tab order, so keyboard users can reach it and scroll it; otherwise it adds no tab stop.
 */
export function HorizontalScroll({ label, children, className }: HorizontalScrollProps) {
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

  // Only a box that scrolls is a named, focusable region: keyboard users need to reach it, and a static one is noise.
  const role = overflowing ? 'region' : undefined
  const ariaLabel = overflowing ? label : undefined
  const tabIndex = overflowing ? 0 : undefined
  const scrollClassName = cn('overflow-x-auto', className)

  return (
    <div ref={ref} role={role} aria-label={ariaLabel} tabIndex={tabIndex} className={scrollClassName}>
      {children}
    </div>
  )
}
