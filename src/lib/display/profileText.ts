import { shortPublicId } from './publicId'

const unsafeProfileNameCharacters =
  /[\u0000-\u001f\u007f-\u009f\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/g
const unsafeProfileBioCharacters =
  /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/g

export function sanitizeProfileName(value: unknown): string {
  return typeof value === 'string'
    ? value.replace(unsafeProfileNameCharacters, '').trim()
    : ''
}

export function sanitizeProfileBio(value: unknown): string {
  return typeof value === 'string'
    ? value.replace(unsafeProfileBioCharacters, '').trim()
    : ''
}

export function getProfilePicture(profile: Record<string, unknown> | undefined): string {
  return typeof profile?.picture === 'string' ? profile.picture : ''
}

export function getProfileDisplayName(
  profile: Record<string, unknown> | undefined,
  pubkey: string,
): string {
  return (
    sanitizeProfileName(profile?.display_name) ||
    sanitizeProfileName(profile?.name) ||
    shortPublicId(pubkey)
  )
}
