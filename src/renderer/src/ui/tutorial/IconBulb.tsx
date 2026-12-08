/** The tutorial's light bulb, drawn like the app's other icons (24 grid, round 1.8 strokes): on
 *  its stops' notes and on the User Guide's button that starts it. */
import type { ReactNode } from 'react'

export function IconBulb({ size = 18 }: { size?: number } = {}): ReactNode {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M9 18h6" />
      <path d="M10 21h4" />
      <path d="M12 3a6 6 0 0 0-3.6 10.8c.7.5 1.1 1.3 1.1 2.2h5c0-.9.4-1.7 1.1-2.2A6 6 0 0 0 12 3z" />
    </svg>
  )
}
