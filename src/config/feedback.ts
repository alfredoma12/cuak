import { CONTACT_EMAIL } from './contact'

export const FEEDBACK_EMAIL = CONTACT_EMAIL

export const FEEDBACK_MAILTO = `mailto:${FEEDBACK_EMAIL}?subject=${encodeURIComponent(
  'Comentarios sobre Cuak',
)}&body=${encodeURIComponent('Hola, quiero compartir estos comentarios:\n\n')}`
