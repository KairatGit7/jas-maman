import { BookOpen, Send } from 'lucide-react'
import { useEffect, useState } from 'react'
import Markdown from 'react-markdown'
import { useSearchParams } from 'react-router'
import remarkGfm from 'remark-gfm'
import { useText } from '../../i18n/preferences'
import { trackActivity, workspaceService } from '../../services/workspace'
import type { RequestKind } from '../../types/api'
import type { RequestSection } from '../../types/workspace'
import { AssistantForm } from './Assistant'
import { supportKinds } from './catalog'
import { faqMaterials } from './faq'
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
  const activeItem = params.get('item')
  function open(id?: string) { setParams(id ? { section: 'support', item: id } : { section: 'support' }, { replace: true }) }
  const needle = query.trim().toLocaleLowerCase()
  const questions = category === 'all' || category === 'faq'
    ? faqMaterials.filter(item => [item.title[lang], item.answer[lang]]
      .some(value => value.toLocaleLowerCase().includes(needle)))
    : []
  const visibleItem = questions.find(item => item.id === activeItem)?.id
  const tool = params.get('tool')
  useEffect(() => {
    if (visibleItem) void trackActivity('material', visibleItem)
  }, [visibleItem])
  useEffect(() => {
    if (tool === 'assistant' || tool === 'request') {
      const frame = requestAnimationFrame(() => document.getElementById(`support-${tool}`)?.focus())
      return () => cancelAnimationFrame(frame)
    }
  }, [tool])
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
        <ul className="workspace-list">
          {questions.map(item => {
            const expanded = activeItem === item.id
            const buttonId = `faq-question-${item.id}`
            const panelId = `faq-answer-${item.id}`
            return <li className="support-faq" key={item.id}>
              <div className="support-faq-header">
                <h3>
                  <button type="button" className="row-title support-faq-trigger" id={buttonId}
                    aria-expanded={expanded} aria-controls={panelId} onClick={() => open(expanded ? undefined : item.id)}>
                    <span className="list-icon"><BookOpen aria-hidden="true" /></span>
                    <span>{item.title[lang]}</span>
                  </button>
                </h3>
                <BookmarkButton saved={collection.contains('material', item.id)}
                  busy={collection.action.busy || collection.saved.loading || !!collection.saved.error}
                  toggle={() => void collection.toggle('material', item.id)} />
              </div>
              <div className="support-faq-panel" id={panelId} role="region" aria-labelledby={buttonId}
                inert={!expanded}>
                <div className="support-faq-clip">
                  <div className="support-faq-answer">
                    <Markdown remarkPlugins={[remarkGfm]} components={{
                      table: ({ children }) => <div className="support-faq-table" tabIndex={0}>
                        <table>{children}</table>
                      </div>,
                    }}>{item.answer[lang]}</Markdown>
                  </div>
                </div>
              </div>
            </li>
          })}
        </ul>
        {!questions.length && <p className="empty">{t('emptyResults')}</p>}
      </section>
      <div className="workspace-stack">
        <div id="support-assistant" tabIndex={-1}><AssistantForm /></div>
        <div id="support-request" tabIndex={-1}><RequestForm /></div>
      </div>
    </div>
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
