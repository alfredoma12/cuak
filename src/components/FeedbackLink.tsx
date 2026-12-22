import { FEEDBACK_MAILTO } from '../config/feedback'

export function FeedbackLink({ className }: { className?: string }) {
  return (
    <a className={className} href={FEEDBACK_MAILTO}>
      Contacto y comentarios
    </a>
  )
}
