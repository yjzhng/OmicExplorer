import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

/** CITATION.cff names the release it cites: kept in step with package.json's version. */
describe('CITATION.cff', () => {
  it("cites the package's version", () => {
    const cff = readFileSync('CITATION.cff', 'utf8')
    const pkg = JSON.parse(readFileSync('package.json', 'utf8')) as { version: string }
    expect(/^version:\s*'?([^'\s]+)'?\s*$/m.exec(cff)?.[1]).toBe(pkg.version)
    expect(cff).toMatch(/^date-released:\s*'\d{4}-\d{2}-\d{2}'\s*$/m)
  })
})
