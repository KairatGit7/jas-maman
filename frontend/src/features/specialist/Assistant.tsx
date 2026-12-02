import { Send } from 'lucide-react'
import Markdown from 'react-markdown'
import { useEffect, useRef, useState } from 'react'
import { api, isDemo } from '../../api/client'
import { ApiError } from '../../api/errors'
import { Notice } from '../../components/Feedback'
import { useText, type Message } from '../../i18n/preferences'

const errorMessages: Record<string, Message> = {
  AI_NOT_CONFIGURED: 'assistantOffline',
  AI_NO_ANSWER: 'assistantNoAnswer',
  RATE_LIMITED: 'assistantRateLimited',
  AI_TIMEOUT: 'assistantTimeout',
}

export function AssistantForm() {
  const { lang, t } = useText()
  const [question, setQuestion] = useState('')
  const [answer, setAnswer] = useState('')
  const [problem, setProblem] = useState<Message>()
  const active = useRef<AbortController | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => () => active.current?.abort(), [])

  async function ask() {
    const text = question.trim()
    if (!text || active.current || isDemo) return
    const request = new AbortController()
    active.current = request
    setBusy(true)
    setProblem(undefined)
    setAnswer('')
    try {
      const result = await api<{ answer: string }>({
        path: '/api/specialist/assistant/replies', method: 'POST', body: { question: text, language: lang },
        signal: request.signal, timeoutMs: 40000,
      })
      if (!request.signal.aborted) setAnswer(result.answer)
    } catch (error) {
      if (request.signal.aborted) return
      const code = error instanceof ApiError ? error.code : ''
      setProblem(errorMessages[code] ?? 'assistantError')
    } finally {
      active.current = null
      if (!request.signal.aborted) setBusy(false)
    }
  }

  return <section className="panel workspace-panel workspace-stack" aria-labelledby="assistant-heading">
    <div className="workspace-section-heading"><h2 id="assistant-heading">{t('assistant')}</h2></div>
    <form className="workspace-form" onSubmit={event => {
      event.preventDefault()
      void ask()
    }}>
      <label>{t('assistantQuestion')}
        <textarea value={question} onChange={event => setQuestion(event.target.value)}
          rows={5} maxLength={2000} spellCheck={false} required disabled={busy || isDemo}
          aria-describedby="assistant-data" />
      </label>
      <p className="muted" id="assistant-data">{t('assistantData')}</p>
      {isDemo && <Notice>{t('assistantOffline')}</Notice>}
      {problem && <Notice>{t(problem)}</Notice>}
      <button className="button primary fit" type="submit" disabled={busy || !question.trim() || isDemo}>
        <Send aria-hidden="true" />{t(busy ? 'assistantWaiting' : 'assistantAsk')}
      </button>
    </form>
    <div aria-live="polite" aria-busy={busy}>
      {answer && <div>
        <div className="workspace-section-heading"><h3>{t('assistantAnswer')}</h3></div>
        <div className="assistant-answer">
          <Markdown skipHtml disallowedElements={['a', 'img']} unwrapDisallowed>{answer}</Markdown>
        </div>
      </div>}
    </div>
  </section>
}
