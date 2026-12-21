import { useEffect, useState } from 'react'
import { sanitizeProfileName } from '../lib/display/profileText'
import { useImagePreferenceStore } from '../store/imagePreferenceStore'

function safeHttpsUrl(value: string) {
  try {
    const url = new URL(value)
    return url.protocol === 'https:' ? url.href : ''
  } catch {
    return ''
  }
}

export function Avatar({
  name,
  picture,
  autoLoad,
  interactive = true,
  className = 'avatar',
}: {
  name: string
  picture: string
  autoLoad?: boolean
  interactive?: boolean
  className?: string
}) {
  const [requested, setRequested] = useState(false)
  const [failed, setFailed] = useState(false)
  const preference = useImagePreferenceStore(
    (state) => state.loadExternalImagesAutomatically,
  )
  const shouldAutoLoad = autoLoad ?? preference
  const safeName = sanitizeProfileName(name)
  const imageUrl = safeHttpsUrl(picture)

  useEffect(() => {
    setRequested(false)
    setFailed(false)
  }, [imageUrl, shouldAutoLoad])

  const initial = safeName.slice(0, 1).toLocaleUpperCase() || '?'
  if (imageUrl && !shouldAutoLoad && !requested && !failed) {
    if (!interactive) {
      return (
        <div aria-hidden="true" className={className}>
          {initial}
        </div>
      )
    }
    return (
      <button
        aria-label={`Tocar para cargar la foto de ${safeName || 'esta cuenta'}`}
        className={`${className} avatar-load`}
        onClick={(event) => {
          event.preventDefault()
          event.stopPropagation()
          setRequested(true)
        }}
        type="button"
      >
        {initial}
      </button>
    )
  }
  if (imageUrl && (shouldAutoLoad || requested) && !failed) {
    return (
      <img
        alt=""
        aria-hidden="true"
        className={className}
        loading="lazy"
        onError={() => setFailed(true)}
        referrerPolicy="no-referrer"
        src={imageUrl}
      />
    )
  }
  return (
    <div aria-hidden="true" className={className}>
      {initial}
    </div>
  )
}
