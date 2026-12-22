import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { PostAvatar } from './Post'

describe('avatar compartido', () => {
  it('muestra la foto segura del perfil con la política de referrer correcta', () => {
    const markup = renderToStaticMarkup(
      <PostAvatar
        autoLoad
        className="avatar composer-avatar"
        name="Alfredo"
        picture="https://images.example/avatar.png"
      />,
    )

    expect(markup).toContain('<img')
    expect(markup).toContain('src="https://images.example/avatar.png"')
    expect(markup).toContain('referrerPolicy="no-referrer"')
  })

  it('muestra la inicial y permite cargar la foto al tocar si la carga automática está desactivada', () => {
    const withoutPicture = renderToStaticMarkup(
      <PostAvatar autoLoad className="avatar composer-avatar" name="Alfredo" picture="" />,
    )
    const blockedExternalImage = renderToStaticMarkup(
      <PostAvatar
        autoLoad={false}
        className="avatar composer-avatar"
        name="Alfredo"
        picture="https://images.example/avatar.png"
      />,
    )

    expect(withoutPicture).toContain('A</div>')
    expect(withoutPicture).not.toContain('<img')
    expect(blockedExternalImage).toContain('aria-label="Tocar para cargar la foto de Alfredo"')
    expect(blockedExternalImage).toContain('>A</button>')
    expect(blockedExternalImage).not.toContain('<img')
  })

  it.each([
    'javascript:alert(1)',
    'data:image/svg+xml,<svg onload=alert(1)>',
    'vbscript:msgbox(1)',
  ])('rechaza %s como imagen y escapa un nombre de perfil hostil', (picture) => {
    const markup = renderToStaticMarkup(
      <PostAvatar
        autoLoad
        className="avatar composer-avatar"
        name="<img src=x onerror=alert(1)>"
        picture={picture}
      />,
    )

    expect(markup).toContain('&lt;</div>')
    expect(markup).not.toContain('<img')
    expect(markup).not.toContain('src=')
  })
})
