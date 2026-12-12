import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { PostAvatar } from './Post'

describe('avatar del compositor', () => {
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

  it('muestra la inicial si no hay imagen o la carga automática está desactivada', () => {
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
    expect(blockedExternalImage).toContain('A</div>')
    expect(blockedExternalImage).not.toContain('<img')
  })
})
