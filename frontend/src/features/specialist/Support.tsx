import { ArrowDownToLine, BookOpen, Send } from 'lucide-react'
import { useState } from 'react'
import { useSearchParams } from 'react-router'
import { Dialog } from '../../components/Dialog'
import { useText } from '../../i18n/preferences'
import { workspaceService } from '../../services/workspace'
import type { RequestKind } from '../../types/api'
import type { RequestSection } from '../../types/workspace'
import { AssistantForm } from './Assistant'
import { supportKinds, supportMaterials } from './catalog'
import { downloadBlob } from './files'
import { BookmarkButton, SearchBox, useSavedItems } from './Library'
import { ActionFeedback, PageHeading, ResourceFeedback, SectionTabs, useWorkspaceAction } from './shared'

const requestKinds: RequestKind[] = ['consultation', 'materials', 'planning']
const requestSections: RequestSection[] = ['support', 'documents', 'lesson', 'development']

export function SupportPage() {
  const { lang, t } = useText()
  const collection = useSavedItems()
  const [category, setCategory] = useState<typeof supportKinds[number] | 'all'>('all')
  const [query, setQuery] = useState('')
  const [params, setParams] = useSearchParams()
  const selected = supportMaterials.find(item => item.id === params.get('item'))
  function open(id?: string) { setParams(id ? { section: 'support', item: id } : { section: 'support' }, { replace: true }) }
  const needle = query.trim().toLocaleLowerCase()
  const materials = supportMaterials.filter(item => (category === 'all' || category === item.kind) &&
    [item.title[lang], item.summary[lang], ...item.steps[lang]].some(text => text.toLocaleLowerCase().includes(needle)))
  return <div className="workspace-stack">
    <PageHeading title="support" detail="supportIntro" />
    <div className="workspace-columns support-columns">
      <section className="panel workspace-panel">
        <SearchBox label={t('materialSearch')} value={query} onChange={setQuery} />
        <SectionTabs label="support" active={category} onChange={setCategory} items={[
          { value: 'all', label: 'all' }, ...supportKinds.map(value => ({ value, label: value })),
        ]} />
        {collection.saved.error ? <ResourceFeedback resource={collection.saved} /> : null}
        <ActionFeedback action={collection.action} />
        <ul className="workspace-list">{materials.map(item => <li className="workspace-row" key={item.id}>
          <span className="list-icon"><BookOpen /></span>
          <div className="workspace-row-body">
            <button type="button" className="row-title" onClick={() => open(item.id)}>{item.title[lang]}</button>
            <p>{item.summary[lang]}</p><span className="row-meta">{t(item.kind)}</span>
          </div>
          <BookmarkButton saved={collection.contains('material', item.id)} busy={collection.action.busy || collection.saved.loading || !!collection.saved.error}
            toggle={() => void collection.toggle('material', item.id)} />
        </li>)}</ul>
        {!materials.length && <p className="empty">{t('emptyResults')}</p>}
      </section>
      <div className="workspace-stack">
        <AssistantForm />
        <RequestForm />
      </div>
    </div>
    {selected && <Dialog title={selected.title[lang]} close={() => open()} drawer>
      <p className="muted">{selected.summary[lang]}</p>
      <ol className={selected.kind === 'diagrams' ? 'process-diagram' : 'material-steps'}>
        {selected.steps[lang].map(step => <li key={step}>{step}</li>)}
      </ol>
      <button type="button" className="button secondary fit" onClick={() => {
        const steps = selected.steps[lang].map((step, index) => `${index + 1}. ${step}`)
        downloadBlob(new Blob([selected.title[lang], '\n\n', steps.join('\n')], { type: 'text/plain;charset=utf-8' }), selected.title[lang] + '.txt')
      }}><ArrowDownToLine />{t('download')}</button>
    </Dialog>}
  </div>
}

function RequestForm() {
  const { t } = useText()
  const action = useWorkspaceAction()
  return <form className="panel workspace-panel workspace-form" onSubmit={event => {
    event.preventDefault()
    const form = event.currentTarget
    const values = new FormData(form)
    const message = String(values.get('message') ?? '').trim()
    action.clear()
    if (message.length < 10) { action.setProblem('askLength'); return }
    void action.act(() => workspaceService.sendRequest({
      message, kind: values.get('kind') as RequestKind, section: values.get('section') as RequestSection,
    }), 'askSent').then(result => { if (result) form.reset() })
  }}>
    <div className="workspace-section-heading"><h2>{t('ask')}</h2></div>
    <p className="muted">{t('askHelp')}</p>
    <label>{t('askKind')}<select name="kind">{requestKinds.map(kind => <option value={kind} key={kind}>{t(kind)}</option>)}</select></label>
    <label>{t('askSection')}<select name="section">{requestSections.map(section => <option key={section} value={section}>
      {t(section === 'documents' ? 'regulations' : section)}</option>)}</select></label>
    <label>{t('askMessage')}<textarea name="message" rows={5} required maxLength={2000} /></label>
    <ActionFeedback action={action} />
    <button className="button primary fit" type="submit" disabled={action.busy}><Send />{t(action.busy ? 'saving' : 'ask')}</button>
  </form>
}
