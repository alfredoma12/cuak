import { useCallback, useEffect, useRef } from 'react'
import { FEED_PAGE_SIZE } from '../config/relays'

export function canFetchFilteredPage({
  visibleCount,
  pageCount,
  hasNextPage,
  extraPages,
  lastAutoPageCount,
}: {
  visibleCount: number
  pageCount: number
  hasNextPage: boolean
  extraPages: number
  lastAutoPageCount: number
}) {
  return visibleCount < FEED_PAGE_SIZE &&
    pageCount > 0 &&
    hasNextPage &&
    extraPages < 2 &&
    lastAutoPageCount !== pageCount
}

export function useFilteredPageFill({
  visibleCount,
  pageCount,
  hasNextPage,
  isFetchingNextPage,
  fetchNextPage,
  resetKey,
}: {
  visibleCount: number
  pageCount: number
  hasNextPage: boolean
  isFetchingNextPage: boolean
  fetchNextPage: () => Promise<unknown>
  resetKey: string
}) {
  const extraPages = useRef(0)
  const lastAutoPageCount = useRef(0)

  useEffect(() => {
    extraPages.current = 0
    lastAutoPageCount.current = 0
  }, [resetKey])

  useEffect(() => {
    if (isFetchingNextPage || !canFetchFilteredPage({
      visibleCount,
      pageCount,
      hasNextPage,
      extraPages: extraPages.current,
      lastAutoPageCount: lastAutoPageCount.current,
    })) return

    lastAutoPageCount.current = pageCount
    extraPages.current += 1
    void fetchNextPage()
  }, [fetchNextPage, hasNextPage, isFetchingNextPage, pageCount, visibleCount])

  return useCallback(() => {
    extraPages.current = 0
    return fetchNextPage()
  }, [fetchNextPage])
}
