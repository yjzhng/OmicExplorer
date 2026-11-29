/**
 * The interactive import's matrix rows, every one, parsed from the chosen data file: the Columns
 * step scrolls them all (windowed), the Filtering step computes distinct-value facets and kept-row
 * counts over them, the Metadata step lists the kept ones. Read once per matrix (or data folder).
 */
import { useEffect, useState } from 'react'

import { parseMatrix } from '../../../engine'

export function useMatrixRows(
  matrix: string | null,
  dataDir: string | null
): Record<string, string>[] {
  const [allRows, setAllRows] = useState<Record<string, string>[]>([])
  // Load the matrix once for previews: the data rows for step 1 and the DB rows for step 4.
  useEffect(() => {
    let cancelled = false
    void (async () => {
      if (!matrix || !dataDir) {
        if (!cancelled) setAllRows([])
        return
      }
      const text = await window.api.readDataFile(dataDir, matrix)
      if (cancelled) return
      try {
        const info = text ? parseMatrix(text) : null
        setAllRows(info?.rows ?? [])
      } catch {
        setAllRows([])
      }
    })()
    return () => {
      cancelled = true
    }
  }, [matrix, dataDir])
  return allRows
}
