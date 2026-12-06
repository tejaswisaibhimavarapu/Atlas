import { lazy, Suspense, useEffect, useRef, useState, type FormEvent } from 'react'
import type { AnalyticsScope } from '../lib/analytics-scope.mjs'
import { semanticDimensions, type SemanticField } from '../lib/semantic-profile.mjs'
import type { EvidencePoint } from './EvidenceVisual'

const EvidenceVisual = lazy(() => import('./EvidenceVisual').then((module) => ({ default: module.EvidenceVisual })))
const limit = 12
type Finding = { id: string; operation: string; columns: string[]; calculation: string; detail: string; title?: string; unit?: string; table?: EvidencePoint[]; action?: string | null }
type Answer = {
  answer: string
  origin?: 'deterministic' | 'hybrid'
  fallback?: string | null
  supplementalOperations?: string[]
  conversationToken?: string | null
  source?: { scope: string; rows: number; totalRows: number; fileName: string; filters: AnalyticsScope; effectiveFilters?: string[] }
  evidence?: { calculation: string; columns: string[] }
  findings?: Finding[]
}
type Turn = { id: string; question: string; scope: AnalyticsScope; report: boolean; response?: Answer; error?: string }
type Props = {
  sessionKey: string
  datasetId: number | null
  role: string
  scope: AnalyticsScope
  includedRows: number
  totalRows: number
  fields: SemanticField[]
  typeOverrides: Record<string, string>
  semanticOverrides: Record<string, string>
  keyColumns: string[]
  draft: string
  onActivityUpdate: () => Promise<void>
}

function emphasis(text: string) {
  return text.split(/(\*\*[^*]+\*\*)/g).map((part, index) => index % 2 ? <strong key={index}>{part.slice(2, -2)}</strong> : part)
}

function AnswerText({ answer }: { answer: string }) {
  return <div className="adaptive-report-body">{answer.split(/\n{2,}/).map((block, index) => {
    if (block.startsWith('### ')) return <h3 key={index}>{block.slice(4)}</h3>
    const lines = block.split('\n')
    const firstBullet = lines.findIndex((line) => line.startsWith('- '))
    if (firstBullet < 0) return <p key={index}>{emphasis(block)}</p>
    return <div key={index}>
      {firstBullet > 0 && <p>{emphasis(lines.slice(0, firstBullet).join('\n'))}</p>}
      <ul>{lines.slice(firstBullet).map((line, bullet) => <li key={bullet}>{emphasis(line.replace(/^- /, ''))}</li>)}</ul>
    </div>
  })}</div>
}

function savedTurns(key: string): Turn[] {
  try {
    const parsed = JSON.parse(sessionStorage.getItem(key) ?? '[]')
    return Array.isArray(parsed) ? parsed.slice(-limit) : []
  } catch { return [] }
}

function scopeTitle(scope: AnalyticsScope) {
  return scope.mode === 'filtered' ? 'Current filtered view' : 'Complete dataset'
}

function exportAnswer(turn: Turn) {
  const content = ['# ' + turn.question, scopeTitle(turn.scope), turn.response?.source?.effectiveFilters?.join(' · '), turn.response?.answer, ...turn.response?.findings?.map((fact) => '[' + fact.id + '] ' + fact.calculation + ' (' + fact.columns.join(', ') + ')') ?? []].filter(Boolean).join('\n\n')
  const url = URL.createObjectURL(new Blob([content], { type: 'text/markdown;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = 'atlas-analysis.md'
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function analystSuggestions(fields: SemanticField[], role: string) {
  const source = fields.find((field) => field.role === 'revenue') ?? fields.find((field) => field.role === 'quantity') ?? fields.find((field) => field.aggregation && field.numeric)
  const dimension = semanticDimensions(fields)[0]
  const headline = fields.some((field) => field.role === 'revenue') ? 'How can I improve my sales?'
    : source ? 'How can I improve ' + source.column + '?' : 'What are the main data quality problems?'
  const comparison = source && dimension ? 'Compare ' + source.column + ' by ' + dimension : 'What trends can you identify over time?'
  if (role === 'Executive') return [headline, 'What are the major risks and opportunities?', comparison]
  if (role === 'Manager') return [comparison, headline, 'Which groups need attention?']
  if (role === 'Analyst') return ['What are the main data quality problems?', comparison, 'What trends can you identify over time?']
  return [source ? 'What is the average ' + source.column + '?' : 'Summarize this dataset.', 'What should I check first?', comparison]
}

function EvidenceCharts({ findings, latest }: { findings: Finding[]; latest: boolean }) {
  const [expanded, setExpanded] = useState(false)
  const charts = findings.filter((fact) => fact.table?.length && fact.title)
  const visible = latest ? charts[0] : undefined
  const extra = visible ? charts.slice(1) : charts
  const visual = (fact: Finding) => <Suspense key={fact.id} fallback={<p>Loading evidence chart...</p>}>
    <EvidenceVisual title={fact.title!} points={fact.table!} unit={fact.unit ?? 'number'} timeline={fact.operation === 'trend'} />
  </Suspense>
  return <>
    {visible && visual(visible)}
    {extra.length > 0 && <details onToggle={(event) => setExpanded(event.currentTarget.open)}><summary>More evidence charts ({extra.length})</summary>
      {expanded && extra.map(visual)}
    </details>}
  </>
}

export function AnalysisRequest({ sessionKey, datasetId, role, scope, includedRows, totalRows, fields, typeOverrides, semanticOverrides, keyColumns, draft, onActivityUpdate }: Props) {
  const [turns, setTurns] = useState<Turn[]>(() => savedTurns(sessionKey))
  const [question, setQuestion] = useState(draft)
  const [mode, setMode] = useState<AnalyticsScope['mode']>('filtered')
  const [useGemini, setUseGemini] = useState(false)
  const [pending, setPending] = useState<Turn | null>(null)
  const [feedback, setFeedback] = useState('')
  const controller = useRef<AbortController | null>(null)
  const input = useRef<HTMLTextAreaElement>(null)

  useEffect(() => () => controller.current?.abort(), [])
  useEffect(() => {
    try {
      if (turns.length) sessionStorage.setItem(sessionKey, JSON.stringify(turns))
      else sessionStorage.removeItem(sessionKey)
    } catch { /* Conversation still works when browser storage is unavailable. */ }
  }, [turns, sessionKey])

  const chosen: AnalyticsScope = mode === 'filtered' ? scope : { mode: 'complete' }
  const activeCount = mode === 'filtered' ? includedRows : totalRows

  async function ask(text: string, report = false, requestedScope = chosen, retryId?: string) {
    const clean = text.trim()
    if (!datasetId || !clean || controller.current) return
    const current = new AbortController()
    controller.current = current
    const turn = { id: retryId ?? crypto.randomUUID(), question: clean, scope: requestedScope, report }
    const history = retryId ? turns.slice(0, turns.findIndex((item) => item.id === retryId)) : turns
    const previous = history.findLast((item) => JSON.stringify(item.scope) === JSON.stringify(requestedScope) && item.response)
    setPending(turn)
    setQuestion('')
    setFeedback('')
    try {
      const response = await fetch('/api/ask', {
        method: 'POST', signal: current.signal, headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: clean, role, datasetId, reportMode: report, useGemini, scope: requestedScope,
          typeOverrides, semanticOverrides, keyColumns, conversationToken: previous?.response?.conversationToken }),
      })
      const payload = await response.json() as Answer & { error?: string }
      if (!response.ok || typeof payload.answer !== 'string') throw new Error(payload.error ?? 'Atlas could not complete this analysis.')
      if (current.signal.aborted) return
      setTurns((items) => [...items.filter((item) => item.id !== turn.id), { ...turn, response: payload }].slice(-limit))
      void onActivityUpdate().catch(() => {})
    } catch (error) {
      if (!current.signal.aborted) setTurns((items) => [...items.filter((item) => item.id !== turn.id), {
        ...turn, error: error instanceof Error ? error.message : 'The analysis request could not be completed.',
      }].slice(-limit))
    } finally {
      if (controller.current === current) {
        controller.current = null
        setPending(null)
      }
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    void ask(question)
  }

  return <section className="panel analyst-workspace" aria-labelledby="analyst-title">
    <div className="panel-heading"><div><h2 id="analyst-title">AI Analyst</h2>
      <p>Ask about performance, compare groups, and follow the evidence. Every calculation runs on the saved data.</p></div>
      <button type="button" className="text-button" disabled={!turns.length && !pending} onClick={() => {
        controller.current?.abort()
        controller.current = null
        setPending(null)
        setTurns([])
        setQuestion('')
        setFeedback('')
        input.current?.focus()
      }}>Reset conversation</button>
    </div>
    <div className="analyst-controls">
      <label>Analytical scope<select value={mode} onChange={(event) => setMode(event.target.value === 'complete' ? 'complete' : 'filtered')}>
        <option value="filtered">Current filtered view</option><option value="complete">Complete dataset</option>
      </select></label>
      <span>{activeCount.toLocaleString()} of {totalRows.toLocaleString()} rows</span>
      <label><input type="checkbox" checked={useGemini} onChange={(event) => setUseGemini(event.target.checked)} /> Gemini evidence prioritization</label>
    </div>
    {!datasetId && <p role="status">Save this dataset before asking questions. Local dashboard analytics are available.</p>}
    <form className="analysis-center-ask" onSubmit={submit}>
      <textarea ref={input} aria-label="Question about the saved dataset" value={question} onChange={(event) => setQuestion(event.target.value)} placeholder="Ask a question or follow up on an earlier finding" maxLength={2000} rows={2} />
      <button type="submit" disabled={!datasetId || Boolean(pending) || !question.trim()}>Ask Atlas</button>
      <button type="button" disabled={!datasetId || Boolean(pending)} onClick={() => void ask('Summarize this dataset and suggest next steps.', true)}>Generate report</button>
    </form>
    <div className="analyst-suggestions" aria-label="Suggested questions">
      {analystSuggestions(fields, role).map((suggestion) => <button type="button" className="question-suggestion" key={suggestion} onClick={() => { setQuestion(suggestion); input.current?.focus() }}>{suggestion}</button>)}
    </div>
    <p className="detail-footnote">Gemini receives vetted aggregates and opaque IDs. Up to {limit} turns are retained in this browser tab for this account and dataset.</p>
    <p role="status" aria-live="polite">{feedback || (pending ? 'Analyzing the selected rows and verifying evidence...' : '')}</p>
    <div className="analyst-thread" aria-label="Conversation">
      {[...(pending ? [pending] : []), ...turns.filter((item) => item.id !== pending?.id).slice().reverse()].map((turn) =>
        <article className="analyst-turn" key={turn.id}>
          <div className="analyst-message"><span>You · {scopeTitle(turn.scope)}</span><p>{turn.question}</p></div>
          {turn.error && <p role="alert">{turn.error}</p>}
          {turn.response && <div className="adaptive-report">
            <div className="adaptive-report-meta">{turn.response.origin === 'hybrid' ? 'Gemini-ranked · Atlas-calculated' : 'Atlas deterministic'}
              {turn.response.source && ' · ' + turn.response.source.rows.toLocaleString() + ' rows'}</div>
            {!!turn.response.source?.effectiveFilters?.length && <p className="detail-footnote">Applied filters · {turn.response.source.effectiveFilters.join(' · ')}</p>}
            {turn.response.fallback && <p>Gemini prioritization was unavailable. Atlas completed the analysis locally.</p>}
            <AnswerText answer={turn.response.answer} />
            {turn.response.findings && <EvidenceCharts findings={turn.response.findings} latest={turn.id === turns.at(-1)?.id} />}
            {turn.response.evidence && <details><summary>How Atlas calculated this</summary><p>{turn.response.evidence.calculation}</p>
              {turn.response.evidence.columns.length > 0 && <p>Fields used: {turn.response.evidence.columns.join(', ')}</p>}
              {turn.response.findings?.length ? <ul>{turn.response.findings.map((fact) => <li key={fact.id}>[{fact.id}] {fact.calculation}{fact.columns.length > 0 && ' (' + fact.columns.join(', ') + ')'}</li>)}</ul> : null}
              {turn.scope.category && <p>{turn.scope.category.column} = {turn.scope.category.value}</p>}
              {turn.scope.search && <p>Text search: {turn.scope.search}</p>}
              {turn.scope.date && <p>Date range: {turn.scope.date.from || 'any'} to {turn.scope.date.to || 'any'}</p>}
              {turn.scope.number && <p>Numeric filter: {turn.scope.number.column} from {turn.scope.number.min ?? 'any'} to {turn.scope.number.max ?? 'any'}</p>}
            </details>}
          </div>}
          {turn.id !== pending?.id && <div className="analyst-turn-actions">
            {turn.response && turn.id === turns.at(-1)?.id && <button type="button" className="text-button" onClick={() => input.current?.focus()}>Ask a follow-up</button>}
            <button type="button" className="text-button" onClick={() => { setQuestion(turn.question); setMode(turn.scope.mode); input.current?.focus() }}>Edit question</button>
            <button type="button" className="text-button" disabled={Boolean(pending)} onClick={() => void ask(turn.question, turn.report, turn.scope, turn.id)}>Retry</button>
            {turn.response && <><button type="button" className="text-button" onClick={() => {
              void navigator.clipboard.writeText(turn.response?.answer ?? '').then(() => setFeedback('Response copied.')).catch(() => setFeedback('Copy is unavailable. Use Export response.'))
            }}>Copy response</button><button type="button" className="text-button" onClick={() => exportAnswer(turn)}>Export response</button></>}
          </div>}
        </article>)}
    </div>
  </section>
}
