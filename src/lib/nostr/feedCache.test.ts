import { QueryClient, type InfiniteData } from '@tanstack/react-query'
import { describe, expect, it } from 'vitest'
import { resetInfiniteQueryToFirstPage } from './feedCache'
import type { FeedPage } from './events'

describe('reinicio de paginación', () => {
  it('reduce la consulta al primer lote antes de actualizar', () => {
    const queryClient = new QueryClient()
    const queryKey = ['feed-refresh-test']
    const data: InfiniteData<FeedPage, number | undefined> = {
      pages: [
        { events: [], nextUntil: 100 },
        { events: [], nextUntil: 50 },
        { events: [], nextUntil: 0 },
      ],
      pageParams: [undefined, 99, 49],
    }
    queryClient.setQueryData(queryKey, data)

    resetInfiniteQueryToFirstPage(queryClient, queryKey)

    const refreshed = queryClient.getQueryData<InfiniteData<FeedPage, number | undefined>>(queryKey)
    expect(refreshed?.pages).toHaveLength(1)
    expect(refreshed?.pages[0]).toEqual(data.pages[0])
    expect(refreshed?.pageParams).toEqual([undefined])
  })
})
