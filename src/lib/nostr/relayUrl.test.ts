import { describe, expect, it } from 'vitest'
import { normalizePublicRelayUrl } from './relayUrl'

describe('normalizePublicRelayUrl', () => {
  it('accepts a public wss relay hostname', () => {
    expect(normalizePublicRelayUrl('wss://relay.example')).toBe('wss://relay.example')
  })

  it.each([
    'ws://relay.example',
    'https://relay.example',
    'wss://localhost',
    'wss://relay.localhost',
    'wss://relay.local',
    'wss://relay.internal',
    'wss://10.12.0.5',
    'wss://172.16.0.5',
    'wss://172.31.0.5',
    'wss://192.168.1.5',
    'wss://169.254.1.5',
    'wss://127.0.0.1',
    'wss://1.1.1.1',
    'wss://[::1]',
    'wss://[fc00::1]',
    'wss://[fd12::1]',
    'wss://[fe80::1]',
    'wss://[2001:4860:4860::8888]',
  ])('rejects unsafe or non-wss relay %s', (value) => {
    expect(normalizePublicRelayUrl(value)).toBeNull()
  })
})
