import { ArrowDownToLine, ArrowUpRight, Bookmark, FileText, Search } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { Dialog } from '../../components/Dialog'
import { Notice } from '../../components/Feedback'
import { useResource } from '../../hooks/useResource'
import { useText } from '../../i18n/preferences'
import { trackActivity, workspaceService } from '../../services/workspace'
import type { RegulatoryDocument, ResourceKind } from '../../types/workspace'
import { mergeDocuments, officialLink } from './catalog'
import { faqMaterials } from './faq'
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
  const [category, setCategory] = useState<'all' | RegulatoryDocument['kind'] | 'featured'>('all')
  const [year, setYear] = useState('')
  const [params, setParams] = useSearchParams()
  const documents = mergeDocuments(catalog.data)
  const featured = documents.filter(item => item.kind === 'order' && item.featuredSlot !== undefined)
    .sort((left, right) => left.featuredSlot! - right.featuredSlot!)
  const selected = documents.find(item => item.id === params.get('item'))
  const selectedId = selected?.id
  useEffect(() => {
    if (selectedId) void trackActivity('material', 'documents')
  }, [selectedId])
  function open(id?: string) {
    setParams(id ? { section: 'documents', item: id } : { section: 'documents' }, { replace: true })
  }
  const [onlySaved, setOnlySaved] = useState(false)
  const years = [...new Set(documents.map(item => item.adoptedAt.slice(0, 4)))].sort().reverse()
  const needle = query.trim().toLocaleLowerCase()
  const numberQuery = needle.startsWith('№') ? needle.slice(1).trim() : undefined
  const matches = (category === 'featured' ? featured : documents).filter(item => {
    if (category !== 'all' && category !== 'featured' && item.kind !== category) return false
    if (year && !item.adoptedAt.startsWith(year)) return false
    if (onlySaved && !collection.contains('document', item.id)) return false
    if (numberQuery) return item.number.toLocaleLowerCase().split(' / ').some(n => n.startsWith(numberQuery))
    return [item.number, ...Object.values(item.title), ...Object.values(item.summary), item.adoptedAt]
      .some(text => text.toLocaleLowerCase().includes(needle))
  })

  return <div className="workspace-stack">
    <PageHeading title="regulations" detail="regIntro" />
    <section className="panel workspace-panel">
      <div className="workspace-tools">
        <SearchBox label={t('regSearch')} value={query} onChange={setQuery} />
        <label>{t('adoptionYear')} <select value={year} onChange={event => setYear(event.target.value)}>
          <option value="">{t('allYears')}</option>
          {years.map(value => <option key={value}>{value}</option>)}
        </select></label>
        <label className="check-field"><input type="checkbox" checked={onlySaved} onChange={event => setOnlySaved(event.target.checked)} />{t('onlySaved')}</label>
      </div>
      <SectionTabs label="regulations" active={category} onChange={setCategory} items={[
        { value: 'all', label: 'all' }, { value: 'order', label: 'order' }, { value: 'law', label: 'law' }, { value: 'resolution', label: 'resolution' }, { value: 'constitution', label: 'constitution' },
        ...(featured.length ? [{ value: 'featured', label: 'curatedOrders' } as const] : []),
      ]} />
      {catalog.error ? <Notice>{t('regCatalogUnavailable')}</Notice> : null}
      {collection.saved.error ? <ResourceFeedback resource={collection.saved} /> : null}
      <ActionFeedback action={collection.action} />
      {matches.length > 0 && <div className="regulatory-table-wrap" role="region" aria-label={t('regulations')} tabIndex={0}>
        <table className="regulatory-table">
          <thead><tr>
            <th scope="col">№</th><th scope="col">{t('document')}</th><th scope="col">{t('adopted')}</th>
            <th scope="col">PDF</th><th scope="col">{t('savedDocuments')}</th>
          </tr></thead>
          <tbody>{matches.map(item => {
            const { pdf, language } = documentPdf(item, lang)
            return <tr key={item.id}>
              <td>{item.number || '—'}</td>
              <th scope="row"><button type="button" className="row-title" onClick={() => open(item.id)}>{item.title[lang]}</button></th>
              <td><time dateTime={item.adoptedAt}>{date(item.adoptedAt, 'long')}</time></td>
              <td>{pdf && <a className="text-link" href={pdf} target="_blank" rel="noreferrer" aria-label={`${t('openPdf')} · ${item.title[lang]}`}>
                PDF{language !== lang && ` (${language.toUpperCase()})`}
              </a>}</td>
              <td><BookmarkButton saved={collection.contains('document', item.id)} busy={collection.action.busy || collection.saved.loading || !!collection.saved.error}
                toggle={() => void collection.toggle('document', item.id)} /></td>
            </tr>
          })}</tbody>
        </table>
      </div>}
      {!matches.length && <p className="empty">{t(category === 'featured' && !featured.length ? 'curatorsPending' : 'emptyResults')}</p>}
    </section>
    {selected && <DocumentDetail document={selected} close={() => open()} />}
  </div>
}

function documentPdf(item: RegulatoryDocument, lang: 'kk' | 'ru') {
  const otherLanguage = lang === 'kk' ? 'ru' : 'kk'
  const language = item.pdf?.[lang] ? lang : otherLanguage
  const supplied = item.pdf?.[language]
  const localPdf = supplied && /^\/assets\/regulatory\/[a-z0-9-]+\.pdf$/.test(supplied) ? supplied : undefined
  return { localPdf, pdf: localPdf ?? officialLink(supplied), language }
}

function DocumentDetail({ document: item, close }: { document: RegulatoryDocument; close: () => void }) {
  const { lang, t, date } = useText()
  const source = officialLink(item.source[lang])
  const { localPdf, pdf, language } = documentPdf(item, lang)
  return <Dialog title={item.title[lang]} close={close} drawer showHomeLink>
    <p className="muted">{item.summary[lang]}</p>
    <dl className="profile-grid">
      {item.number && <div><dt>{t('document')}</dt><dd>№ {item.number}</dd></div>}
      <div><dt>{t('adopted')}</dt><dd>{date(item.adoptedAt, 'long')}</dd></div>
      {item.checkedAt && <div><dt>{t('checked')}</dt><dd>{date(item.checkedAt, 'long')}</dd></div>}
      {item.status && <div><dt>{t('status')}</dt><dd>{t(item.status === 'current' ? 'currentDocument' : 'archivedDocument')}</dd></div>}
      {pdf && item.pdfEdition && <div><dt>{t('pdfEdition')}</dt><dd>{date(item.pdfEdition, 'long')}</dd></div>}
    </dl>
    <div className="action-row">
      {source && <a className="button secondary" href={source} target="_blank" rel="noreferrer"><ArrowUpRight />{t('documentSource')}</a>}
      {pdf && <a className="button secondary" href={pdf} target="_blank" rel="noreferrer"><FileText />{t('openPdf')}{language !== lang && ` (${language.toUpperCase()})`}</a>}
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
    const found = (item.kind === 'document' ? documents : faqMaterials)
      .find(record => record.id === item.id)
    return found ? [{ item, title: found.title[lang] }] : []
  })
  if (!entries.length) return <p className="empty">{t('savedEmpty')}</p>
  return <ul className="workspace-list">{entries.map(({ item, title }) => <li className="workspace-row compact-row" key={item.kind + item.id}>
    <span className="list-icon"><Bookmark /></span>
    <div className="workspace-row-body"><Link className="row-title" to={workspaceUrl(item.kind === 'document' ? 'documents' : 'support', { item: item.id })}>{title}</Link><p>{t(item.kind)}</p></div>
  </li>)}</ul>
}
