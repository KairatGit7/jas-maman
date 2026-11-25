import { ArrowDownToLine, ArrowUpRight, Bookmark, FileText, LibraryBig, Search } from 'lucide-react'
import { useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { Dialog } from '../../components/Dialog'
import { Notice } from '../../components/Feedback'
import { useResource } from '../../hooks/useResource'
import { useText } from '../../i18n/preferences'
import { workspaceService } from '../../services/workspace'
import type { RegulatoryDocument, ResourceKind } from '../../types/workspace'
import { mergeDocuments, officialLink, supportMaterials } from './catalog'
import { workspaceUrl } from './navigation'
import { ActionFeedback, PageHeading, ResourceFeedback, SectionTabs, useWorkspaceAction } from './shared'

export function useSavedItems() {
  const saved = useResource(workspaceService.saved)
  const action = useWorkspaceAction()
  const contains = (kind: ResourceKind, id: string) => saved.data?.some(item => item.kind === kind && item.id === id) ?? false
  return {
    saved, action, contains,
    toggle: async (kind: ResourceKind, id: string) => {
      const result = await action.act(() => workspaceService.setSaved(kind, id, !contains(kind, id)))
      if (result) saved.refresh()
    },
  }
}

export function BookmarkButton({ saved, busy, toggle }: { saved: boolean; busy: boolean; toggle: () => void }) {
  const { t } = useText()
  return <button type="button" className="icon-button bookmark-control" aria-pressed={saved}
    aria-label={t(saved ? 'favoriteRemove' : 'favoriteAdd')} title={t(saved ? 'favoriteRemove' : 'favoriteAdd')}
    disabled={busy} onClick={toggle}><Bookmark fill={saved ? 'currentColor' : 'none'} /></button>
}

export function SearchBox({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return <div className="search-wrap workspace-search"><Search aria-hidden="true" />
    <input type="search" aria-label={label} placeholder={label} value={value} maxLength={120}
      onChange={event => onChange(event.target.value)} /></div>
}

export function DocumentLibrary() {
  const { lang, t, date } = useText()
  const catalog = useResource(workspaceService.documents)
  const collection = useSavedItems()
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState<'all' | 'order' | 'law' | 'featured'>('all')
  const [params, setParams] = useSearchParams()
  const documents = mergeDocuments(catalog.data)
  const featured = documents.filter(item => item.kind === 'order' && item.featuredSlot !== undefined)
    .sort((left, right) => left.featuredSlot! - right.featuredSlot!)
  const selected = documents.find(item => item.id === params.get('item'))
  function open(id?: string) {
    setParams(id ? { section: 'documents', item: id } : { section: 'documents' }, { replace: true })
  }
  const [onlySaved, setOnlySaved] = useState(false)
  const needle = query.trim().toLocaleLowerCase().replace(/^№\s*/, '')
  const matches = (category === 'featured' ? featured : documents).filter(item =>
    (category === 'all' || category === 'featured' || item.kind === category) && (!onlySaved || collection.contains('document', item.id)) &&
    [item.number, item.title[lang], item.summary[lang]].some(text => text.toLocaleLowerCase().includes(needle)))

  return <div className="workspace-stack">
    <PageHeading title="regulations" detail="regIntro" />
    <section className="panel workspace-panel">
      <div className="workspace-tools">
        <SearchBox label={t('regSearch')} value={query} onChange={setQuery} />
        <label className="check-field"><input type="checkbox" checked={onlySaved} onChange={event => setOnlySaved(event.target.checked)} />{t('onlySaved')}</label>
      </div>
      <SectionTabs label="regulations" active={category} onChange={setCategory} items={[
        { value: 'all', label: 'all' }, { value: 'order', label: 'order' }, { value: 'law', label: 'law' }, { value: 'featured', label: 'curatedOrders' },
      ]} />
      {catalog.error ? <Notice>{t('regCatalogUnavailable')}</Notice> : null}
      {collection.saved.error ? <ResourceFeedback resource={collection.saved} /> : null}
      <ActionFeedback action={collection.action} />
      <ul className="workspace-list">
        {matches.map(item => <li className="workspace-row" key={item.id}>
          <span className="list-icon"><FileText /></span>
          <div className="workspace-row-body">
            <button type="button" className="row-title" onClick={() => open(item.id)}>{item.title[lang]}</button>
            <p>{item.summary[lang]}</p>
            <div className="row-meta"><span>№ {item.number}</span><time dateTime={item.adoptedAt}>{date(item.adoptedAt, 'long')}</time>
              <span className={item.status === 'current' ? 'state-active' : ''}>{t(item.status === 'current' ? 'currentDocument' : 'archivedDocument')}</span></div>
          </div>
          <BookmarkButton saved={collection.contains('document', item.id)} busy={collection.action.busy || collection.saved.loading || !!collection.saved.error}
            toggle={() => void collection.toggle('document', item.id)} />
        </li>)}
      </ul>
      {!matches.length && <p className="empty">{t(category === 'featured' && !featured.length ? 'curatorsPending' : 'emptyResults')}</p>}
    </section>
    {category !== 'featured' && featured.length < 5 && <p className="workspace-note"><LibraryBig aria-hidden="true" />{t('curatorsPending')}</p>}
    {selected && <DocumentDetail document={selected} close={() => open()} />}
  </div>
}

function DocumentDetail({ document: item, close }: { document: RegulatoryDocument; close: () => void }) {
  const { lang, t, date } = useText()
  const source = officialLink(item.source[lang])
  const suppliedPdf = item.pdf?.[lang]
  const localPdf = suppliedPdf && /^\/assets\/regulatory\/[a-z0-9-]+\.pdf$/.test(suppliedPdf) ? suppliedPdf : undefined
  const pdf = localPdf ?? officialLink(suppliedPdf)
  return <Dialog title={item.title[lang]} close={close} drawer>
    <p className="muted">{item.summary[lang]}</p>
    <dl className="profile-grid">
      <div><dt>{t('document')}</dt><dd>№ {item.number}</dd></div>
      <div><dt>{t('adopted')}</dt><dd>{date(item.adoptedAt, 'long')}</dd></div>
      <div><dt>{t('checked')}</dt><dd>{date(item.checkedAt, 'long')}</dd></div>
      <div><dt>{t('status')}</dt><dd>{t(item.status === 'current' ? 'currentDocument' : 'archivedDocument')}</dd></div>
      {pdf && item.pdfEdition && <div><dt>{t('pdfEdition')}</dt><dd>{date(item.pdfEdition, 'long')}</dd></div>}
    </dl>
    <div className="action-row">
      {source && <a className="button secondary" href={source} target="_blank" rel="noreferrer"><ArrowUpRight />{t('official')}</a>}
      {pdf && <a className="button secondary" href={pdf} target="_blank" rel="noreferrer"><FileText />{t('openPdf')}</a>}
      {localPdf && <a className="button secondary" href={localPdf} download><ArrowDownToLine />{t('downloadPdf')}</a>}
    </div>
    {!pdf && <p className="muted">{t('pdfUnavailable')}</p>}
  </Dialog>
}

export function SavedList({ documents, items }: {
  documents: RegulatoryDocument[]; items: NonNullable<ReturnType<typeof useSavedItems>['saved']['data']>
}) {
  const { lang, t } = useText()
  const entries = items.flatMap(item => {
    const found = (item.kind === 'document' ? documents : supportMaterials).find(record => record.id === item.id)
    return found ? [{ item, title: found.title[lang] }] : []
  })
  if (!entries.length) return <p className="empty">{t('savedEmpty')}</p>
  return <ul className="workspace-list">{entries.map(({ item, title }) => <li className="workspace-row compact-row" key={item.kind + item.id}>
    <span className="list-icon"><Bookmark /></span>
    <div className="workspace-row-body"><Link className="row-title" to={workspaceUrl(item.kind === 'document' ? 'documents' : 'support', { item: item.id })}>{title}</Link><p>{t(item.kind)}</p></div>
  </li>)}</ul>
}
