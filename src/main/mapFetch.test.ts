import { beforeEach, describe, expect, it, vi } from 'vitest'

const fetchT = vi.fn()
vi.mock('./annotateShared', () => ({ fetchT: (url: string) => fetchT(url) }))
vi.mock('./cache', () => ({ ensureDir: vi.fn() }))

const { mapFetch, mapFile } = await import('./mapFetch')

const KEGG_DOWN = 'Could not reach the KEGG server. Rerun the step to try again.'
const named = (name: string): Error => Object.assign(new Error('x'), { name })

describe('map fetching (every source, every failure said the same way)', () => {
  beforeEach(() => {
    fetchT.mockReset()
  })

  it('offline, timed out or the server failing: one message, naming the server', async () => {
    const url = 'https://rest.kegg.jp/list/pathway/hsa'
    fetchT.mockRejectedValueOnce(new TypeError('fetch failed'))
    await expect(mapFetch(url)).rejects.toThrow(KEGG_DOWN)
    fetchT.mockRejectedValueOnce(named('TimeoutError'))
    await expect(mapFetch(url)).rejects.toThrow(KEGG_DOWN)
    fetchT.mockResolvedValueOnce(new Response('', { status: 503 }))
    await expect(mapFetch(url)).rejects.toThrow(KEGG_DOWN)
  })

  it('Reactome the same way, through the cache too', async () => {
    fetchT.mockRejectedValue(new TypeError('fetch failed'))
    await expect(
      mapFile('/nonexistent/reactome/x.json', 'https://reactome.org/ContentService/x')
    ).rejects.toThrow('Could not reach the Reactome server. Rerun the step to try again.')
  })

  it('404 passed back only where it means "nothing found"', async () => {
    fetchT.mockResolvedValue(new Response('', { status: 404 }))
    const url = 'https://rest.kegg.jp/link/network/hsa00010'
    await expect(mapFetch(url, true)).resolves.toBeTruthy()
    await expect(mapFetch(url)).rejects.toThrow(KEGG_DOWN)
  })
})
