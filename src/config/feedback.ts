export const FEEDBACK_EMAIL =
  import.meta.env.VITE_FEEDBACK_EMAIL?.trim() || 'comentarios@cuak.app'

export const FEEDBACK_MAILTO = `mailto:${FEEDBACK_EMAIL}?subject=${encodeURIComponent(
  'Comentarios sobre Cuak',
)}&body=${encodeURIComponent('Hola, quiero compartir estos comentarios:\n\n')}`
