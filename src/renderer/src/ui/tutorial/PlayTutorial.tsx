/** The User Guide's "Revisit interactive tutorial" button: one bar across the top of the guide, above its
 *  sections. Closes the guide and starts the tour. */
import type { CSSProperties, ReactNode } from 'react'

import { TUTORIAL_AMBER } from '../app/theme'
import { IconBulb } from './IconBulb'
import { useTutorial } from './useTutorial'

export function PlayTutorial({ onStart }: { onStart: () => void }): ReactNode {
  const start = useTutorial((s) => s.start)
  return (
    <button
      className="oe-press"
      style={s.bar}
      onClick={() => {
        onStart()
        void start()
      }}
    >
      <span style={s.icon} aria-hidden>
        <IconBulb size={16} />
      </span>
      <span style={s.title}>Revisit interactive tutorial</span>
      <span style={s.text}>A short guided tour on example data: build, run, explore.</span>
    </button>
  )
}

const s: Record<string, CSSProperties> = {
  bar: {
    width: '100%',
    boxSizing: 'border-box',
    display: 'flex',
    alignItems: 'center',
    gap: 10,
    padding: '9px 14px',
    // filled in the tutorial's own amber (its light bulb's), dark text on it in either theme
    border: `1px solid ${TUTORIAL_AMBER}`,
    borderRadius: 8,
    background: TUTORIAL_AMBER,
    color: '#1a1a1a',
    textAlign: 'left',
    cursor: 'pointer'
  },
  icon: { display: 'inline-flex', flex: '0 0 auto' },
  title: { fontWeight: 700, fontSize: 13, flex: '0 0 auto' },
  text: {
    fontSize: 12,
    opacity: 0.8,
    minWidth: 0,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap'
  }
}
