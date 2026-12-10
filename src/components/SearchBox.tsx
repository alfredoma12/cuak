import { useEffect, useId, useState, type FormEvent } from 'react'
import { Search } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { detectSearchInput } from '../lib/nostr/searchInput'

export function SearchBox({
  value: initialValue = '',
  onSearch,
  placeholder = 'Buscar',
}: {
  value?: string
  onSearch?: (value: string) => void
  placeholder?: string
}) {
  const navigate = useNavigate()
  const inputId = useId()
  const [value, setValue] = useState(initialValue)
  const [error, setError] = useState('')

  useEffect(() => setValue(initialValue), [initialValue])

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const query = value.trim()
    if (!query) return
    const detected = detectSearchInput(query)
    if (detected.type === 'invalid') {
      setError(detected.message)
      setValue('')
      return
    }
    setError('')
    if (onSearch) {
      onSearch(query)
      return
    }
    if (detected.type === 'hashtag') {
      navigate(`/explorar?tag=${encodeURIComponent(detected.tag)}`)
    } else if (detected.type === 'profile') {
      navigate(`/perfil/${encodeURIComponent(detected.pubkey)}`)
    } else if (detected.type === 'event') {
      navigate(`/nota/${encodeURIComponent(detected.eventId)}`)
    } else {
      navigate(`/explorar?q=${encodeURIComponent(query)}`)
    }
  }

  return (
    <div className="search-control">
      <form
        aria-label="Buscar en Cuak"
        className="search-box"
        onSubmit={submit}
        role="search"
      >
        <Search aria-hidden="true" size={18} />
        <label className="sr-only" htmlFor={inputId}>Buscar en Cuak</label>
        <input
          autoComplete="off"
          id={inputId}
          onChange={(event) => {
            setValue(event.currentTarget.value)
            setError('')
          }}
          placeholder={placeholder}
          type="search"
          value={value}
        />
      </form>
      {error && <span className="search-inline-error" role="alert">{error}</span>}
    </div>
  )
}
