/**
 * A top-bar dropdown's parts: the menu that animates open under its chip and stays mounted through
 * its exit, and the caret that flips while it's open.
 */
import { type CSSProperties, type ReactNode, useState } from 'react'
import { Chevron } from '../ui/controls/Chevron'
import { motion } from '../ui/app/theme'

/** A nav dropdown's menu: drops open under its chip and lifts away on close (.oe-menu-in / -out,
 *  as the gene selector's) — staying mounted through its exit, then unmounting. */
export function NavMenu({
  open,
  style,
  children,
  tour
}: {
  open: boolean
  style: CSSProperties
  children: ReactNode
  /** its name for the tutorial (data-tour), when a tour stop shows it */
  tour?: string
}) {
  const [mounted, setMounted] = useState(open)
  if (open && !mounted) setMounted(true)
  const leaving = mounted && !open
  if (!mounted) return null
  return (
    <div
      className={leaving ? 'oe-menu-out' : 'oe-menu-in'}
      data-tour={tour}
      style={{ ...style, ...(leaving ? { pointerEvents: 'none' } : null) }}
      onAnimationEnd={(e) => {
        if (e.target === e.currentTarget && leaving) setMounted(false)
      }}
    >
      {children}
    </div>
  )
}
/** A nav dropdown's caret: the app's line chevron, pointing down, flipping up while it's open. */
export function NavCaret({ open }: { open: boolean }) {
  return (
    <span
      style={{
        display: 'inline-flex',
        flex: '0 0 auto',
        transform: open ? 'rotate(180deg)' : 'none',
        transition: motion('transform', 'base')
      }}
    >
      <Chevron deg={90} size={10} />
    </span>
  )
}
