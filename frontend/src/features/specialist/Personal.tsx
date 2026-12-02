import { FileText } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router'
import { useResource } from '../../hooks/useResource'
import { useText } from '../../i18n/preferences'
import { RequestReply } from '../../components/RequestReply'
import { workspaceService } from '../../services/workspace'
import type { SessionUser } from '../../types/api'
import type { WorkspaceProfile, WorkspaceRequest } from '../../types/workspace'
import { Pagination } from '../admin/Directory'
import { useSession } from '../auth/session'
import { PersonalActivity } from './Activity'
import { mergeDocuments } from './catalog'
import { photoTypes, validPhoto } from './files'
import { SavedList } from './Library'
import { workspaceUrl } from './navigation'
import { ActionFeedback, PageHeading, ResourceFeedback, useWorkspaceAction } from './shared'

export function ProfilePhoto({ hasPhoto, profileName, version = 0 }: { hasPhoto: boolean; profileName: string; version?: number }) {
  const { t } = useText()
  const [url, setUrl] = useState<string>()
  useEffect(() => {
    if (!hasPhoto) return
    const controller = new AbortController()
    let objectUrl: string | undefined
    void workspaceService.photo(controller.signal).then(blob => {
      if (controller.signal.aborted || !photoTypes.includes(blob.type)) return
      objectUrl = URL.createObjectURL(blob)
      setUrl(objectUrl)
    }).catch(() => { if (!controller.signal.aborted) setUrl(undefined) })
    return () => { controller.abort(); if (objectUrl) URL.revokeObjectURL(objectUrl) }
  }, [hasPhoto, version])
  const parts = profileName.trim().split(/\s+/)
  const initials = [parts[0]?.[0], parts.length > 1 ? parts.at(-1)?.[0] : ''].join('').toLocaleUpperCase()
  return <span className="profile-photo">{hasPhoto && url ? <img src={url} alt={t('photo') + ' · ' + profileName}
    onError={() => setUrl(undefined)} /> : <span aria-hidden="true">{initials}</span>}</span>
}

function ProfileForm({ initial, user }: { initial: WorkspaceProfile; user: SessionUser }) {
  const { t, lang } = useText()
  const action = useWorkspaceAction()
  const [profile, setProfile] = useState(initial)
  const [version, setVersion] = useState(0)
  return <section className="panel workspace-panel workspace-stack">
    <div className="workspace-section-heading"><h2>{t('profileInfo')}</h2></div>
    <div className="profile-identity">
      <ProfilePhoto hasPhoto={profile.hasPhoto} profileName={profile.fullName} version={version} />
      <div><strong>{profile.fullName}</strong><p className="muted">@{profile.username}</p></div>
    </div>
    <form className="workspace-form" onSubmit={event => {
      event.preventDefault()
      const values = new FormData(event.currentTarget)
      const get = (name: string) => String(values.get(name) ?? '').trim()
      if (get('fullName').length < 2) { action.setProblem('invalidData'); return }
      void action.act(() => workspaceService.updateProfile({ fullName: get('fullName'), phone: get('phone'), city: get('city') }, user, lang),
        'profileSaved').then(result => { if (result) setProfile(result.value) })
    }}>
      <div className="form-grid">
        <label className="wide-field">{t('fullName')}<input name="fullName" defaultValue={profile.fullName} maxLength={160} required /></label>
        <label>{t('email')}<input readOnly value={profile.email} /></label>
        <label>{t('username')}<input readOnly value={profile.username} /></label>
        <label>{t('phone')}<input type="tel" name="phone" defaultValue={profile.phone} maxLength={32} /></label>
        <label>{t('city')}<input name="city" defaultValue={profile.city} maxLength={100} /></label>
      </div>
      <button className="button primary fit" type="submit" disabled={action.busy}>{t('save')}</button>
    </form>
    <form className="workspace-form photo-form" id="profile-photo-form" onSubmit={event => {
      event.preventDefault()
      const form = event.currentTarget
      const file = new FormData(form).get('photo')
      if (!(file instanceof File) || !validPhoto(file)) { action.setProblem('tooLargeFile'); return }
      void action.act(() => workspaceService.savePhoto(file), 'profileSaved').then(result => {
        if (result) { setProfile(result.value); setVersion(value => value + 1); form.reset() }
      })
    }}>
      <label>{t('photo')}<input type="file" name="photo" accept={photoTypes.join(',')} required aria-describedby="photo-guidance" /></label>
      <p className="field-hint" id="photo-guidance">{t('photoHelp')}</p>
      <button className="button secondary fit" type="submit" disabled={action.busy}>{t('updatePhoto')}</button>
    </form>
    <ActionFeedback action={action} />
  </section>
}

export function RequestRows({ rows }: { rows: WorkspaceRequest[] }) {
  const { t, date } = useText()
  if (!rows.length) return <p className="empty">{t('historyEmpty')}</p>
  return <ul className="history-list workspace-history">{rows.map(item => <li key={item.id}>
    <div><strong>{t(item.kind)}</strong>
      <time dateTime={item.createdAt}>{date(item.createdAt, true)}</time>
      {item.section && <span className="row-meta">{t(item.section === 'documents' ? 'regulations' : item.section)}</span>}
      {item.message && <p className="request-message">{item.message}</p>}
      {item.reply && <RequestReply reply={item.reply} />}
    </div>
    <span className="request-state">{t(item.status)}</span>
  </li>)}</ul>
}

export function PersonalPage() {
  const { t, date } = useText()
  const { user } = useSession()
  const [requestPage, setRequestPage] = useState(1)
  const getProfile = useCallback((signal: AbortSignal) => workspaceService.profile(user!, signal), [user?.id, user?.username])
  const getHistory = useCallback((signal: AbortSignal) => workspaceService.history(requestPage, signal), [requestPage])
  const profile = useResource(getProfile)
  const { hash } = useLocation()
  useEffect(() => {
    if (hash === '#profile-photo-form' && profile.data) {
      const frame = requestAnimationFrame(() => document.getElementById('profile-photo-form')?.scrollIntoView({ block: 'center' }))
      return () => cancelAnimationFrame(frame)
    }
  }, [hash, profile.data])
  const saved = useResource(workspaceService.saved)
  const catalog = useResource(workspaceService.documents)
  const plans = useResource(workspaceService.plans)
  const history = useResource(getHistory)
  return <div className="workspace-stack">
    <PageHeading title="personal" action={<Link className="button secondary" to={workspaceUrl('settings')}>{t('settings')}</Link>} />
    <PersonalActivity />
    <div className="workspace-columns personal-columns">
      <div className="workspace-stack">
        <ResourceFeedback resource={profile} />
        {profile.data && user && <ProfileForm initial={profile.data} user={user} />}
        <section className="panel workspace-panel">
          <div className="workspace-section-heading"><h2>{t('myRequests')}</h2></div>
          <ResourceFeedback resource={history} />
          {history.data && <><RequestRows rows={history.data.items} />
            <Pagination page={requestPage} limit={history.data.limit} total={history.data.total} change={setRequestPage} /></>}
        </section>
      </div>
      <div className="workspace-stack">
        <section className="panel workspace-panel">
          <div className="workspace-section-heading"><h2>{t('savedDocuments')}</h2></div>
          <ResourceFeedback resource={saved} />
          {saved.data && <SavedList documents={mergeDocuments(catalog.data)} items={saved.data.filter(item => item.kind === 'document')} />}
        </section>
        <section className="panel workspace-panel">
          <div className="workspace-section-heading"><h2>{t('myPlans')}</h2></div>
          <ResourceFeedback resource={plans} />
          {plans.data && (plans.data.length ? <ul className="workspace-list">{plans.data.map(plan => <li className="workspace-row compact-row" key={plan.id}>
            <span className="list-icon"><FileText /></span><div className="workspace-row-body">
              <Link className="row-title" to={workspaceUrl('lesson', { plan: plan.id })}>{plan.fields.topic}</Link>
              <p>{date(plan.updatedAt, true)}</p></div></li>)}</ul> : <p className="empty">{t('plansEmpty')}</p>)}
        </section>
      </div>
    </div>
  </div>
}

export function WorkspaceSettings() {
  const { t, lang, setLang } = useText()
  return <div className="workspace-stack">
    <PageHeading title="settings" />
    <section className="panel workspace-panel workspace-form">
      <div className="workspace-section-heading"><h2>{t('appSettings')}</h2></div>
      <div className="form-grid">
        <label>{t('language')}<select aria-label={t('language')} value={lang} onChange={event => setLang(event.target.value === 'ru' ? 'ru' : 'kk')}>
          <option lang="kk" value="kk">Қазақша</option><option lang="ru" value="ru">Русский</option>
        </select></label>

      </div>
    </section>
  </div>
}
