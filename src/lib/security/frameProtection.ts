type FrameWindow = Pick<Window, 'top' | 'self'>
type FrameDocument = Pick<Document, 'getElementById' | 'createElement'>

export function startAppUnlessFramed(
  windowRef: FrameWindow,
  documentRef: FrameDocument,
  mountApp: () => void,
): boolean {
  if (windowRef.top === windowRef.self) {
    mountApp()
    return true
  }

  const root = documentRef.getElementById('root')
  if (!root) throw new Error('No se encontró el elemento raíz de Cuak.')

  const notice = documentRef.createElement('main')
  notice.className = 'frame-protection-notice'
  notice.setAttribute('aria-live', 'assertive')
  notice.setAttribute('role', 'alert')

  const message = documentRef.createElement('p')
  message.append('Abre Cuak directamente en ')

  const link = documentRef.createElement('a')
  link.href = 'https://cuak.lat/'
  link.rel = 'noopener'
  link.target = '_top'
  link.textContent = 'cuak.lat'
  message.append(link)

  notice.append(message)
  root.replaceChildren(notice)
  return false
}
