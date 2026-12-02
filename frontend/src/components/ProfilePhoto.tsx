import { useEffect, useState } from 'react'
import { photoTypes } from '../features/specialist/files'
import { useText } from '../i18n/preferences'

export function ProfilePhoto({ hasPhoto, profileName, load, version = 0, decorative = false }: {
  hasPhoto: boolean; profileName: string; load: (signal: AbortSignal) => Promise<Blob>; version?: number; decorative?: boolean
}) {
  const { t } = useText()
  const [url, setUrl] = useState<string>()
  useEffect(() => {
    if (!hasPhoto) return
    const controller = new AbortController()
    let objectUrl: string | undefined
    void load(controller.signal).then(blob => {
      if (controller.signal.aborted || !photoTypes.includes(blob.type)) return
      objectUrl = URL.createObjectURL(blob)
      setUrl(objectUrl)
    }).catch(() => { if (!controller.signal.aborted) setUrl(undefined) })
    return () => { controller.abort(); if (objectUrl) URL.revokeObjectURL(objectUrl) }
  }, [hasPhoto, load, version])
  const parts = profileName.trim().split(/\s+/)
  const initials = [parts[0]?.[0], parts.length > 1 ? parts.at(-1)?.[0] : ''].join('').toLocaleUpperCase()
  return <span className="profile-photo">{hasPhoto && url ? <img src={url} alt={decorative ? '' : t('photo') + ' · ' + profileName}
    onError={() => setUrl(undefined)} /> : <span aria-hidden="true">{initials}</span>}</span>
}
