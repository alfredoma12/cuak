import { describe, expect, it } from 'vitest'
import { migrateHomeFeedState, useHomeFeedStore, type HomeFeedTab } from './homeFeedStore'

const currentState = {
  activeTab: 'following' as HomeFeedTab,
  setActiveTab: () => undefined,
}

describe('preferencia de pestaña de inicio', () => {
  it('migra el valor inicial Mundo a Latinoamérica una sola vez', () => {
    expect(migrateHomeFeedState({ activeTab: 'world' }, currentState, 0).activeTab).toBe('latinAmerica')
    expect(migrateHomeFeedState({ activeTab: 'forYou' }, currentState, 0).activeTab).toBe('latinAmerica')
    expect(migrateHomeFeedState({ activeTab: 'para-ti' }, currentState, 0).activeTab).toBe('latinAmerica')
    expect(migrateHomeFeedState({ activeTab: 'world' }, currentState, 1).activeTab).toBe('world')
  })

  it('conserva pestañas actuales e ignora valores desconocidos', () => {
    expect(migrateHomeFeedState({ activeTab: 'myCountry' }, currentState).activeTab).toBe('myCountry')
    expect(migrateHomeFeedState({ activeTab: 'invalid' }, currentState).activeTab).toBe('following')
  })

  it('usa Latinoamérica cuando no hay una pestaña guardada', () => {
    expect(useHomeFeedStore.getState().activeTab).toBe('latinAmerica')
  })
})
