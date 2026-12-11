export function shortPublicId(pubkey: string): string {
  return `${pubkey.slice(0, 8)}…${pubkey.slice(-6)}`
}
