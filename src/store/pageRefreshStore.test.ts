import { afterEach, describe, expect, it, vi } from 'vitest'
import { usePageRefreshStore } from './pageRefreshStore'
import { getRefreshKeyForNavigation } from '../lib/navigation/pageRefresh'

afterEach(() => {
  vi.useRealTimers()
})

describe('actualización de navegación', () => {
  it('conserva la pestaña actual al pulsar Inicio estando en Inicio', () => {
    expect(getRefreshKeyForNavigation('/', '/', 'following')).toBe('home:following')
    expect(getRefreshKeyForNavigation('/explorar', '/', 'latinAmerica')).toBeNull()
  })

  it('actualiza solo la pestaña solicitada', async () => {
    const called: string[] = []
    const unregister = [
      ['home:forYou', 'forYou'],
      ['home:following', 'following'],
      ['home:latinAmerica', 'latinAmerica'],
      ['home:myCountry', 'myCountry'],
    ].map(([key, tab]) =>
      usePageRefreshStore.getState().register(key, async () => {
        called.push(tab)
      }),
    )

    await usePageRefreshStore.getState().refresh('home:latinAmerica')

    expect(called).toEqual(['latinAmerica'])
    unregister.forEach((remove) => remove())
  })

  it('ignora pulsaciones repetidas durante tres segundos', async () => {
    vi.useFakeTimers()
    const refresh = vi.fn(async () => undefined)
    const unregister = usePageRefreshStore.getState().register('home:throttle-test', refresh)

    expect(await usePageRefreshStore.getState().refresh('home:throttle-test')).toBe(true)
    expect(await usePageRefreshStore.getState().refresh('home:throttle-test')).toBe(false)
    expect(refresh).toHaveBeenCalledOnce()

    await vi.advanceTimersByTimeAsync(3_000)
    expect(await usePageRefreshStore.getState().refresh('home:throttle-test')).toBe(true)
    expect(refresh).toHaveBeenCalledTimes(2)
    unregister()
  })
})
