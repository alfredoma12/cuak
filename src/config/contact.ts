export const DEFAULT_CONTACT_EMAIL = 'contacto@cuak.lat'

export function resolveContactEmail(
  moderationContact?: string,
  feedbackContact?: string,
): string {
  return (
    moderationContact ??
    feedbackContact ??
    DEFAULT_CONTACT_EMAIL
  ).trim()
}

export const CONTACT_EMAIL = resolveContactEmail(
  import.meta.env.VITE_MODERATION_LEGAL_CONTACT ?? undefined,
  import.meta.env.VITE_FEEDBACK_EMAIL ?? undefined,
)
