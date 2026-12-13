import { describe, expect, it } from 'vitest'
import { migrateHomeFeedState, type HomeFeedTab } from './homeFeedStore'

const currentState = {
  activeTab: 'following' as HomeFeedTab,
  setActiveTab: () => undefined,
}

describe('preferencia de pestaña de inicio', () => {
  it('migra la pestaña anterior al identificador Mundo', () => {
    expect(migrateHomeFeedState({ activeTab: 'forYou' }, currentState).activeTab).toBe('world')
    expect(migrateHomeFeedState({ activeTab: 'para-ti' }, currentState).activeTab).toBe('world')
  })

  it('conserva pestañas actuales e ignora valores desconocidos', () => {
    expect(migrateHomeFeedState({ activeTab: 'myCountry' }, currentState).activeTab).toBe('myCountry')
    expect(migrateHomeFeedState({ activeTab: 'invalid' }, currentState).activeTab).toBe('following')
  })
})
