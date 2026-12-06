import { WorkspaceOverview } from './components/WorkspaceOverview'
import { applyScope, type AnalyticsScope } from './lib/analytics-scope.mjs'
import { buildKpis, profileSemantics, semanticDimensions, semanticMeasures, semanticRoles } from './lib/semantic-profile.mjs'
import { AuditPanel } from './components/AuditPanel'
import { CorrelationHeatmap } from './components/CorrelationHeatmap'
import { AnalysisRequest } from './components/AnalysisRequest'
import { lazy, Suspense, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import Papa from 'papaparse'
import readXlsxFile, { readSheet } from 'read-excel-file/browser'
import AnalysisWorker from './workers/analysis.worker?worker'
import { aggregateRows, analyzeRows, buildBusinessContext, buildHistogram, calculateCategoricalSummary, calculateMissingPatterns, countDuplicateKeys, toFiniteNumber, type BusinessContext, type DatasetRow } from './lib/analysis'
import { makeUniqueHeaders, normalizeJsonRows, rowsToCsv } from './lib/data-import'
import { createAnalystBrief } from './lib/analyst-brief.mjs'
import { generateDecisionInsights } from './lib/decision-insights.mjs'
import { SegmentAnalysisPanel } from './components/SegmentAnalysisPanel'
import { GroupComparisonPanel } from './components/GroupComparisonPanel'
import { AuthScreen } from './components/AuthScreen'
import { DatasetLibrary } from './components/DatasetLibrary'
import './App.css'

type Role = 'Executive' | 'Manager' | 'Analyst' | 'Employee'

const roles: { name: Role; description: string }[] = [
  { name: 'Executive', description: 'Decisions & direction' },
  { name: 'Manager', description: 'Teams & performance' },
  { name: 'Analyst', description: 'Data & detail' },
  { name: 'Employee', description: 'Work & priorities' },
]

type DatasetInfo = {
  rows: number
  columns: number
  columnNames: string[]
  fileType: string
}

type InsightContext = BusinessContext
type HistoryItem = { id: string; type: 'upload' | 'question'; fileName: string; label: string; role: Role; at: string }
const workspaceViews = [
  ['overview', 'Overview'], ['analyst', 'AI Analyst'], ['quality', 'Data Quality'], ['explore', 'Explore Data'],
  ['charts', 'Chart builder'], ['statistics', 'Statistical Analysis'], ['segments', 'Segment Intelligence'],
  ['scenarios', 'Scenario Planner'], ['reports', 'Reports and Exports'], ['activity', 'Recent activity'],
] as const
type View = (typeof workspaceViews)[number][0]
const ScenarioPlanner = lazy(() => import('./components/ScenarioPlanner').then((module) => ({ default: module.ScenarioPlanner })))
const LazyChartBuilder = lazy(() => import('./components/ChartBuilder').then((module) => ({ default: module.ChartBuilder })))
type SavedDataset = { id: number; fileName: string; fileType: string; rows?: DatasetRow[]; sizeBytes?: number; at: string; typeOverrides?: Record<string, 'numeric' | 'date' | 'categorical'> }

function App() {
  const [view, setView] = useState<View>('overview')
  const [role, setRole] = useState<Role>('Executive')
  const [username, setUsername] = useState('')
  const [loginName, setLoginName] = useState('')
  const [loginPassword, setLoginPassword] = useState('')
  const [authError, setAuthError] = useState('')
  const [analystDraft, setAnalystDraft] = useState('')
  const [aggregationChoices, setAggregationChoices] = useState<Record<string, string>>({})
  const [semanticSelection, setSemanticSelection] = useState<{ key: string; values: Record<string, string> } | null>(null)
  const [answer, setAnswer] = useState('')
  const [fileName, setFileName] = useState('')
  const [datasetInfo, setDatasetInfo] = useState<DatasetInfo>({
    rows: 0,
    columns: 0,
    columnNames: [],
    fileType: '',
  })
  const [dataRows, setDataRows] = useState<DatasetRow[]>([])
  const [chosenChartType, setChartType] = useState('')
  const [chartAggregation, setChartAggregation] = useState('')
  const [chartXAxis, setChartXAxis] = useState('')
  const [chartYAxis, setChartYAxis] = useState('')
  const [chartGroup, setChartGroup] = useState('')
  const [insightContext, setInsightContext] = useState<InsightContext>(() => buildBusinessContext([]))
  const [history, setHistory] = useState<HistoryItem[]>([])
  const [datasets, setDatasets] = useState<SavedDataset[]>([])
  const [datasetId, setDatasetId] = useState<number | null>(null)
  const [helpOpen, setHelpOpen] = useState(false)
  const [typeOverrides, setTypeOverrides] = useState<Record<string, 'numeric' | 'date' | 'categorical'>>({})
  const [businessKeyInput, setBusinessKeyInput] = useState('')
  const [uploadStatus, setUploadStatus] = useState('')
  const [uploadProgress, setUploadProgress] = useState(0)
  const [isUploading, setIsUploading] = useState(false)
  const [theme, setTheme] = useState<'light' | 'dark'>('light')
  const [rowSearch, setRowSearch] = useState('')
  const [filterColumn, setFilterColumn] = useState('')
  const [filterValue, setFilterValue] = useState('')
  const [dateField, setDateField] = useState('')
  const [numberField, setNumberField] = useState('')
  const [numberMin, setNumberMin] = useState('')
  const [numberMax, setNumberMax] = useState('')
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [sortColumn, setSortColumn] = useState('')
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('asc')
  const [sheetOptions, setSheetOptions] = useState<string[]>([])
  const analysisWorkerRef = useRef<Worker | null>(null)
  const analysisRequestRef = useRef(0)
  const sheetChoiceResolverRef = useRef<((sheet: string | null) => void) | null>(null)

  const cancelAnalysisWorker = () => {
    analysisWorkerRef.current?.terminate()
    analysisWorkerRef.current = null
  }

  const analyzeInWorker = (rows: DatasetRow[], overrides: Record<string, 'numeric' | 'date' | 'categorical'>): Promise<InsightContext> => {
    cancelAnalysisWorker()
    const requestId = analysisRequestRef.current + 1
    analysisRequestRef.current = requestId
    const worker = new AnalysisWorker()
    analysisWorkerRef.current = worker
    return new Promise((resolve, reject) => {
      worker.onmessage = (event: MessageEvent<{ requestId: number; context?: InsightContext; error?: string }>) => {
        if (event.data.requestId !== requestId) return
        worker.terminate()
        if (analysisWorkerRef.current === worker) analysisWorkerRef.current = null
        if (event.data.context) resolve(event.data.context)
        else reject(new Error(event.data.error ?? 'Analysis worker failed.'))
      }
      worker.onerror = () => {
        worker.terminate()
        if (analysisWorkerRef.current === worker) analysisWorkerRef.current = null
        reject(new Error('Atlas could not analyze the dataset in the background.'))
      }
      worker.postMessage({ requestId, rows, typeOverrides: overrides })
    })
  }

  const updateInsights = async (rows: DatasetRow[], fileType: string, overrides: Record<string, 'numeric' | 'date' | 'categorical'> = {}) => {
    const context = await analyzeInWorker(rows, overrides)
    setDatasetInfo({ rows: context.rows, columns: context.columns, columnNames: context.columnNames, fileType })
    setInsightContext(context)
    return context
  }

  const requestSheetSelection = (options: string[]) => new Promise<string | null>((resolve) => {
    sheetChoiceResolverRef.current = resolve
    setSheetOptions(options)
  })

  const chooseSheet = (sheet: string | null) => {
    const resolve = sheetChoiceResolverRef.current
    sheetChoiceResolverRef.current = null
    setSheetOptions([])
    resolve?.(sheet)
  }

  useEffect(() => () => {
    cancelAnalysisWorker()
    sheetChoiceResolverRef.current?.(null)
  }, [])

  const greeting = (() => { const hour = new Date().getHours(); return hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening' })()

  const roleGuidance = {
    Executive: { eyebrow: 'DECISIONS & DIRECTION', title: 'The signals that matter most', copy: 'A concise view of impact, risk, and the decisions your data supports.' },
    Manager: { eyebrow: 'TEAMS & PERFORMANCE', title: 'What your team should act on', copy: 'More detail on drivers, performance changes, and where attention will have the biggest effect.' },
    Analyst: { eyebrow: 'DATA & DETAIL', title: 'Explore what the data contains', copy: 'Full context, distributions, filters, and the fields behind every conclusion.' },
    Employee: { eyebrow: 'WORK & PRIORITIES', title: 'What this means for your work', copy: 'Practical detail on tasks, changes, and the next actions connected to this data.' },
  }[role]

  const addHistory = async (item: Omit<HistoryItem, 'id' | 'at' | 'role'>) => {
    const nextItem: HistoryItem = { ...item, id: crypto.randomUUID(), at: new Date().toISOString(), role }
    const result = await fetch('/api/activity', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...item, role }) })
    if (!result.ok) throw new Error('The activity record could not be saved.')
    setHistory((current) => [nextItem, ...current].slice(0, 100))
  }

  const loadActivity = async () => {
    const result = await fetch('/api/activity', { credentials: 'include' })
    if (!result.ok) throw new Error('Recent activity could not be loaded.')
    const payload = await result.json() as { activity: HistoryItem[] }
    setHistory(payload.activity)
  }

  const loadDatasets = async () => {
    const result = await fetch('/api/datasets', { credentials: 'include' })
    if (!result.ok) throw new Error('Saved datasets could not be loaded.')
    const payload = await result.json() as { datasets: SavedDataset[] }
    setDatasets(payload.datasets)
  }

  function resetFilters() {
    setRowSearch(''); setFilterColumn(''); setFilterValue(''); setDateFrom(''); setDateTo(''); setDateField('')
    setNumberField(''); setNumberMin(''); setNumberMax(''); setSortColumn(''); setSortDirection('asc')
  }

  function resetDatasetWorkspace() {
    resetFilters()
    setView('overview')
    setAnalystDraft('')
    setAggregationChoices({})
    setBusinessKeyInput('')
    setChartType(''); setChartXAxis(''); setChartYAxis(''); setChartGroup(''); setChartAggregation('')
  }

  const restoreLatestDataset = async (signal?: AbortSignal) => {
    const result = await fetch('/api/datasets/latest', { credentials: 'include', signal })
    if (!result.ok) return
    const payload = await result.json() as { dataset: SavedDataset | null }
    if (signal?.aborted || !payload.dataset) return
    const saved = payload.dataset
    if (!saved.rows) return
    resetDatasetWorkspace()
    setAnswer('')
    setInsightContext(buildBusinessContext([]))
    setDatasetId(saved.id)
    setTypeOverrides(saved.typeOverrides ?? {})
    setBusinessKeyInput('')
    setFileName(saved.fileName)
    setDataRows(saved.rows)


    void updateInsights(saved.rows, saved.fileType, saved.typeOverrides ?? {}).catch(() => setAnswer('The saved dataset could not be analyzed.'))
  }

  const openDataset = async (id: number) => {
    const result = await fetch(`/api/datasets/${id}`, { credentials: 'include' })
    if (!result.ok) throw new Error('The selected dataset could not be opened.')
    const payload = await result.json() as { dataset: SavedDataset }
    const saved = payload.dataset
    if (!saved.rows) return
    resetDatasetWorkspace()
    setAnswer('')
    setInsightContext(buildBusinessContext([]))
    setDatasetId(saved.id)
    setTypeOverrides(saved.typeOverrides ?? {})
    setBusinessKeyInput('')
    setFileName(saved.fileName)
    setDataRows(saved.rows)


    void updateInsights(saved.rows, saved.fileType, saved.typeOverrides ?? {}).catch(() => setAnswer('The selected dataset could not be analyzed.'))
    setView('overview')
  }

  const deleteDataset = async (id: number) => {
    const dataset = datasets.find((item) => item.id === id)
    if (dataset && !window.confirm(`Delete ${dataset.fileName}? This cannot be undone.`)) return
    const result = await fetch(`/api/datasets/${id}`, { method: 'DELETE', credentials: 'include' })
    if (result.ok) {
      setDatasets((current) => current.filter((dataset) => dataset.id !== id))
      if (datasetId === id) {
        setDatasetId(null)
        setTypeOverrides({})
        setBusinessKeyInput('')
        setFileName('')
        setDataRows([])
        setDatasetInfo({ rows: 0, columns: 0, columnNames: [], fileType: '' })


        setInsightContext(buildBusinessContext([]))

        setAnswer('')
      }
    } else {
      setAnswer('The dataset could not be deleted. Please retry.')
    }
  }

  const saveDataset = async (name: string, fileType: string, rows: DatasetRow[]): Promise<number | null> => {
    try {
      const result = await fetch('/api/datasets', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ fileName: name, fileType, rows, typeOverrides }) })
      const payload = await result.json() as { datasetId?: number; error?: string }
      if (!result.ok || !Number.isSafeInteger(payload.datasetId)) {
        setDatasetId(null)
        setAnswer(payload.error ?? 'The dataset was analyzed locally but could not be saved. Save a smaller dataset before using Ask Atlas.')
        return null
      }
      setDatasetId(payload.datasetId!)
      await loadDatasets()
      return payload.datasetId!
    } catch {
      setDatasetId(null)
      setAnswer('The dataset was analyzed locally but could not be saved to the server. Ask Atlas requires a saved dataset; check that the API is running and try a smaller file.')
      return null
    }
  }

  useEffect(() => {
    const restore = new AbortController()
    void fetch('/api/auth/me', { credentials: 'include', signal: restore.signal }).then(async (result) => {
      if (!result.ok) return
      const payload = await result.json() as { user: { username: string } }
      if (restore.signal.aborted) return
      setUsername(payload.user.username)
      await loadActivity()
      if (restore.signal.aborted) return
      await restoreLatestDataset(restore.signal)
      if (!restore.signal.aborted) await loadDatasets()
    }).catch(() => {
      if (!restore.signal.aborted) setAuthError('Atlas could not restore your workspace. Refresh and try again.')
    })
    return () => restore.abort()
  }, [])

  const handleLogin = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!loginName.trim() || !loginPassword.trim()) return setAuthError('Enter a username and password.')
    try {
      const credentials = { username: loginName.trim(), password: loginPassword }
      const register = await fetch('/api/auth/register', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(credentials) })
      const result = register.ok || register.status !== 409
        ? register
        : await fetch('/api/auth/login', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(credentials) })
      const payload = await result.json() as { user?: { username: string }; error?: string }
      if (!result.ok || !payload.user) return setAuthError(payload.error ?? 'Could not sign in.')
      setAuthError('')
      setUsername(payload.user.username)
      await loadActivity()
      await restoreLatestDataset()
      await loadDatasets()
    } catch {
      setAuthError('The Atlas API is not running. Start npm run dev:api and try again.')
    }
  }

  const handleLogout = async () => {
    try { await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' }) } catch { /* Local state must still be cleared if the API is unavailable. */ }
    setUsername('')
    setHistory([])
    setDatasets([])
    setDatasetId(null)
    setTypeOverrides({})
    setBusinessKeyInput('')
    setFileName('')
    setDataRows([])
    setDatasetInfo({ rows: 0, columns: 0, columnNames: [], fileType: '' })


    setInsightContext(buildBusinessContext([]))

    setAnalystDraft('')
    setAnswer('')
    setRole('Executive')
    setChartXAxis('')
    setChartYAxis('')
    setChartGroup('')
    setHelpOpen(false)
    setUploadStatus('')
    setUploadProgress(0)
    setIsUploading(false)
  }

  const loadDemoDataset = async () => {
    resetDatasetWorkspace()
    const rows: DatasetRow[] = [
      { Region: 'West', Category: 'Office Supplies', Sales: 12500, Profit: 2100, 'Order Date': '2024-01-05' },
      { Region: 'East', Category: 'Technology', Sales: 18400, Profit: 4900, 'Order Date': '2024-01-18' },
      { Region: 'West', Category: 'Technology', Sales: 16100, Profit: 3600, 'Order Date': '2024-02-04' },
      { Region: 'East', Category: 'Furniture', Sales: 9200, Profit: -450, 'Order Date': '2024-02-21' },
    ]
    const fileType = 'DEMO'
    setFileName('atlas-demo-sales.json')
    setDataRows(rows)
    setDatasetId(null)
    setTypeOverrides({})
    setBusinessKeyInput('')
    setChartXAxis('Region')
    setChartYAxis('Sales')
    void updateInsights(rows, fileType).catch(() => setAnswer('The demo dataset could not be analyzed.'))
    const savedDatasetId = await saveDataset('atlas-demo-sales.json', fileType, rows)
    if (savedDatasetId) {
      try { await addHistory({ type: 'upload', fileName: 'atlas-demo-sales.json', label: 'Loaded built-in demo dataset' }) } catch { setAnswer('The demo dataset was saved, but its activity record could not be saved.') }
    }
  }

  const handleFileUpload = async (file: File) => {
    cancelAnalysisWorker()
    if (sheetChoiceResolverRef.current) chooseSheet(null)
    const extension = file.name.split('.').pop()?.toLowerCase() ?? ''
    if (file.size > 20 * 1024 * 1024) {
      setAnswer('This browser demo supports uploads up to 20 MB. Use a smaller file to avoid slow parsing.')
      setUploadStatus('Upload blocked: file exceeds 20 MB.')
      setUploadProgress(0)
      return
    }
    const fileType = extension === 'xlsx' ? 'EXCEL' : extension.toUpperCase()
    setIsUploading(true)
    setUploadProgress(5)
    setUploadStatus(`Preparing ${file.name}…`)
    setAnswer('')
    setAnalystDraft('')
    setFileName('')
    setDatasetId(null)
    setTypeOverrides({})
    setBusinessKeyInput('')
    setDataRows([])
    setDatasetInfo({ rows: 0, columns: 0, columnNames: [], fileType: '' })


    setInsightContext(buildBusinessContext([]))


    // Yield to the browser so the progress message is painted before file parsing starts.
    await new Promise<void>((resolve) => window.requestAnimationFrame(() => resolve()))
    try {
      let rows: DatasetRow[] = []
      setUploadProgress(18)
      setUploadStatus(`Reading ${extension.toUpperCase()} file…`)
      await new Promise<void>((resolve) => window.requestAnimationFrame(() => resolve()))

      if (extension === 'csv') {
        const text = await file.text()
        const parsed = Papa.parse<DatasetRow>(text, { header: true, skipEmptyLines: 'greedy', dynamicTyping: false })
        if (parsed.errors.length) {
          const serious = parsed.errors.find((error) => error.code !== 'UndetectableDelimiter')
          if (serious) throw new Error(`CSV parsing issue: ${serious.message}`)
        }
        rows = parsed.data.filter((row: DatasetRow) => row && Object.keys(row).length > 0)
      } else if (extension === 'json') {
        const parsed: unknown = JSON.parse(await file.text())
        rows = normalizeJsonRows(parsed)
        if (!rows.length) throw new Error('JSON must contain an array of records, a single record, or records under data, rows, records, results, or items.')
      } else if (extension === 'xlsx') {
        const workbook = await readXlsxFile(file) as Array<{ sheet: string; data: unknown[][] }>
        const sheetNames = workbook.map((item) => item.sheet).filter((sheet): sheet is string => typeof sheet === 'string' && sheet.length > 0)
        if (!sheetNames.length) throw new Error('The workbook does not contain any readable worksheets.')
        const selectedSheet = sheetNames.length > 1 ? await requestSheetSelection(sheetNames) : sheetNames[0]
        if (!selectedSheet) throw new Error('Worksheet selection canceled.')
        const parsedResult: unknown = await readSheet(file, selectedSheet)
        let sheet: unknown[][]

        if (Array.isArray(parsedResult)) {
          sheet = parsedResult.filter((row): row is unknown[] => Array.isArray(row))
        } else if (
          parsedResult !== null &&
          typeof parsedResult === 'object' &&
          'rows' in parsedResult &&
          Array.isArray((parsedResult as { rows?: unknown }).rows)
        ) {
          sheet = ((parsedResult as { rows: unknown[] }).rows).filter(
            (row): row is unknown[] => Array.isArray(row),
          )
        } else {
          throw new Error('Excel parser returned an unexpected result. Please try saving the workbook again as .xlsx.')
        }

        if (sheet.length < 2) {
          throw new Error(`Worksheet "${selectedSheet}" must contain a header row and at least one data row.`)
        }

        const rawHeaders = sheet[0]
        const uniqueHeaders = makeUniqueHeaders(rawHeaders)
        if (!uniqueHeaders.length) {
          throw new Error(`Could not read column headers from worksheet "${selectedSheet}".`)
        }

        rows = sheet.slice(1)
          .map((values: unknown[]) => {
            const record: DatasetRow = {}
            uniqueHeaders.forEach((header, index) => {
              record[header] = values[index] ?? null
            })
            return record
          })
          .filter((row: DatasetRow) =>
            Object.values(row).some((value) => value !== null && value !== undefined && String(value).trim() !== '')
          )
      } else if (extension === 'xls') {
        throw new Error('Legacy .xls files are not supported. Open the workbook and save it as .xlsx, then upload it again.')
      } else {
        throw new Error('Unsupported file type. Upload a .csv, .json, or .xlsx file.')
      }

      if (!rows.length) throw new Error('No data rows were found. Check that the file has a header row followed by data.')
      setUploadProgress(48)
      setUploadStatus(`Analyzing ${rows.length.toLocaleString()} rows…`)
      // Let React paint the analysis stage before the synchronous profiling pass.
      await new Promise<void>((resolve) => window.requestAnimationFrame(() => resolve()))
      resetDatasetWorkspace()
      const columns = analyzeRows(rows).columns
      if (!columns.length) throw new Error('No column headers were found in the uploaded file.')
      setFileName(file.name)
      setDataRows(rows)


      await updateInsights(rows, fileType)
      setUploadProgress(82)
      setUploadStatus(`Saving ${rows.length.toLocaleString()} rows…`)
      const savedDatasetId = await saveDataset(file.name, fileType, rows)
      try {
        await addHistory({ type: 'upload', fileName: file.name, label: `Uploaded ${rows.length.toLocaleString()} rows` })
      } catch {
        setAnswer('The dataset was saved, but its activity record could not be saved.')
      }
      const workbookNote = extension === 'xlsx' ? ' One worksheet was imported.' : ''
      setUploadProgress(100)
      setUploadStatus(savedDatasetId
        ? `Ready: ${rows.length.toLocaleString()} rows across ${columns.length} columns.${workbookNote}`
        : `Analyzed locally: ${rows.length.toLocaleString()} rows across ${columns.length} columns. Saving failed, so Ask Atlas is unavailable until the save issue is fixed.${workbookNote}`)
    } catch (error) {
      setFileName('')
      setDataRows([])
      setDatasetInfo({ rows: 0, columns: 0, columnNames: [], fileType: '' })


      setInsightContext(buildBusinessContext([]))

      const message = error instanceof Error ? error.message : 'Check that the file is a valid CSV, JSON, or XLSX workbook.'
      setAnswer(`Upload failed: ${message}`)
      setUploadProgress(0)
      setUploadStatus(`Upload failed: ${message}`)
    } finally {
      setIsUploading(false)
    }
  }

  const applyTypeOverride = (column: string, selectedType: string) => {
    const next = { ...typeOverrides }
    if (selectedType === 'auto') delete next[column]
    else if (selectedType === 'numeric' || selectedType === 'date' || selectedType === 'categorical') next[column] = selectedType
    setTypeOverrides(next)
    if (dataRows.length && fileName) void updateInsights(dataRows, datasetInfo.fileType, next).catch(() => setAnswer('The active dataset could not be re-analyzed.'))
    if (datasetId) {
      void fetch(`/api/datasets/${datasetId}/preferences`, { method: 'PATCH', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ typeOverrides: next }) }).then((result) => {
        if (!result.ok) setAnswer('The field override was applied locally but could not be saved.')
      }).catch(() => setAnswer('The field override was applied locally but could not be saved.'))
    }
  }

  const availableColumns = datasetInfo.columnNames
  const requestedBusinessKeyNames = useMemo(() => businessKeyInput.split(',').map((column) => column.trim()).filter(Boolean), [businessKeyInput])
  const businessKeyColumns = useMemo(() => requestedBusinessKeyNames.filter((column, index, all) => availableColumns.includes(column) && all.indexOf(column) === index), [requestedBusinessKeyNames, availableColumns])
  const invalidBusinessKeyNames = [...new Set(requestedBusinessKeyNames.filter((column) => !availableColumns.includes(column)))]
  const businessKeyCheck = useMemo(() => countDuplicateKeys(dataRows, businessKeyColumns), [dataRows, businessKeyColumns])
  const preferenceKey = 'atlas:field-roles:' + username + ':' + datasetId
  const semanticOverrides = useMemo<Record<string, string>>(() => {
    if (semanticSelection?.key === preferenceKey) return semanticSelection.values
    if (!datasetId) return {}
    try { return JSON.parse(sessionStorage.getItem(preferenceKey) ?? '{}') } catch { return {} }
  }, [datasetId, preferenceKey, semanticSelection])
  const semanticFields = useMemo(() => profileSemantics(insightContext, dataRows, semanticOverrides), [insightContext, dataRows, semanticOverrides])
  const measures = useMemo(() => semanticMeasures(semanticFields), [semanticFields])
  const categoricalColumns = useMemo(() => semanticDimensions(semanticFields), [semanticFields])
  const dateColumns = useMemo(() => semanticFields.filter((field) => field.role === 'date').map((field) => field.column), [semanticFields])
  const scope = useMemo<AnalyticsScope>(() => ({
    mode: 'filtered',
    ...(rowSearch.trim() && { search: rowSearch.trim() }),
    ...(filterColumn && filterValue && { category: { column: filterColumn, value: filterValue } }),
    ...((dateFrom || dateTo) && { date: { column: dateField || null, from: dateFrom, to: dateTo } }),
    ...(numberField && (numberMin || numberMax) && { number: { column: numberField, min: numberMin ? Number(numberMin) : null, max: numberMax ? Number(numberMax) : null } }),
  }), [rowSearch, filterColumn, filterValue, dateFrom, dateTo, dateField, numberField, numberMin, numberMax])
  const scopedRows = useMemo(() => applyScope(dataRows, scope, dateColumns), [dataRows, scope, dateColumns])
  const filteredRows = useMemo(() => {
    if (!sortColumn) return scopedRows
    return [...scopedRows].sort((left, right) => {
      const a = left[sortColumn]
      const b = right[sortColumn]
      const numericA = toFiniteNumber(a)
      const numericB = toFiniteNumber(b)
      const comparison = numericA !== null && numericB !== null ? numericA - numericB : String(a ?? '').localeCompare(String(b ?? ''))
      return sortDirection === 'asc' ? comparison : -comparison
    })
  }, [scopedRows, sortColumn, sortDirection])
  const displayContext = useMemo(() => scopedRows === dataRows ? insightContext : buildBusinessContext(scopedRows, typeOverrides),
    [dataRows, scopedRows, typeOverrides, insightContext])
  const decisionInsights = useMemo(() => view === 'overview' ? generateDecisionInsights(scopedRows, displayContext) : [], [view, scopedRows, displayContext])
  const displayQuality = { missingCells: displayContext.missingCells, qualityScore: displayContext.qualityScore }
  const missingPatterns = useMemo(() => view === 'quality' ? calculateMissingPatterns(scopedRows) : [], [view, scopedRows])
  const categoricalProfile = displayContext.fieldProfiles.find((field) => field.column === categoricalColumns[0])
  const categoricalColumn = categoricalProfile?.column
  const categoricalSummary = useMemo(() => view === 'quality' && categoricalColumn ? calculateCategoricalSummary(scopedRows, categoricalColumn) : [],
    [view, scopedRows, categoricalColumn])
  const numericColumns = measures.map(({ column }) => column)
  const scenarioColumns = measures.filter((field) => field.role === 'revenue').map(({ column }) => column)
  const scenarioCost = measures.find((field) => field.role === 'cost')?.column
  const scenarioProfit = measures.find((field) => field.role === 'profit')?.column
  const selectedYAxis = numericColumns.includes(chartYAxis) ? chartYAxis : numericColumns[0] ?? ''
  const chartType = chosenChartType || (dateColumns.length && selectedYAxis ? 'line' : categoricalColumns.length ? 'bar' : 'histogram')
  const preferredX = chartType === 'line' || chartType === 'area' ? dateColumns : categoricalColumns
  const xAxisCandidates = chartType === 'scatter' || chartType === 'histogram' ? numericColumns : [...new Set([...preferredX, ...availableColumns])]
  const chartXAxisOptions = chartType === 'histogram' ? xAxisCandidates : xAxisCandidates.filter((column) => column !== selectedYAxis)
  const selectedXAxis = chartXAxisOptions.includes(chartXAxis) ? chartXAxis : chartXAxisOptions[0] ?? ''
  const effectiveChartGroup = chartGroup === selectedYAxis ? '' : chartGroup
  const chartMeasure = measures.find((field) => field.column === selectedYAxis)
  const aggregation = chartAggregation || (chartMeasure?.weighting ? 'weighted' : chartMeasure?.aggregation) || 'sum'
  const chartUnit = aggregation === 'weighted' ? 'fraction' : chartMeasure?.unit ?? 'number'
  const chartPoints = (() => {
    if (view !== 'charts') return []
    if (chartType === 'histogram') return buildHistogram(filteredRows, selectedYAxis)
    if (chartType === 'scatter') return filteredRows.flatMap((row) => {
      const x = toFiniteNumber(row[selectedXAxis])
      const y = toFiniteNumber(row[selectedYAxis])
      return x === null || y === null ? [] : [{ label: '', value: y, x, y }]
    }).slice(0, 500)
    const grouped = aggregateRows(filteredRows, selectedXAxis, selectedYAxis, effectiveChartGroup, aggregation === 'sum' ? 'sum' : 'average', aggregation === 'weighted' ? chartMeasure?.weighting : null)
      .map((row) => ({ label: String(row[selectedXAxis] ?? ''), value: Number(row[selectedYAxis]), group: String(row[effectiveChartGroup] ?? '') }))
    if (chartType === 'line' || chartType === 'area') return grouped.sort((a, b) => Date.parse(a.label) - Date.parse(b.label) || a.label.localeCompare(b.label)).slice(-30)
    return grouped.sort((a, b) => b.value - a.value).slice(0, 25)
  })()
  const roleMetrics = useMemo(() => buildKpis(scopedRows, semanticFields, role, aggregationChoices), [scopedRows, semanticFields, role, aggregationChoices])

  function navigate(target: View) {
    setView(target)
    window.scrollTo({ top: 0 })
  }

  const exportReport = () => {
    if (!fileName) { setAnswer('Upload or open a dataset before exporting a report.'); return }
    const report = { product: 'Atlas', reportVersion: 5, generatedAt: new Date().toISOString(), role, fileName, datasetId, filters: { rowSearch, filterColumn, filterValue, dateFrom, dateTo, dateField, numberField, numberMin, numberMax, scope, sortColumn, sortDirection, includedRows: filteredRows.length, totalRows: dataRows.length }, dataset: datasetInfo, completeness: displayQuality, metrics: roleMetrics, analysis: { numericStats: displayContext.numericStats, fieldProfiles: displayContext.fieldProfiles, dateOrderIssues: displayContext.dateOrderIssues, typeOverrides, businessKeyDuplicates: { keyColumns: businessKeyCheck.keyColumns, duplicateRows: businessKeyCheck.duplicateRows, missingKeyRows: businessKeyCheck.missingKeyRows }, duplicateRows: displayContext.duplicateRows, outlierSummary: displayContext.outlierSummary, correlations: displayContext.correlations, groupedInsights: displayContext.groupedInsights, monthlyTrends: displayContext.monthlyTrends, notes: displayContext.notes }, methodology: { duplicateRows: 'Exact full-row matches after field-order normalization', outliers: '1.5×IQR fences; flags require human review', correlations: 'Pearson correlation on paired valid numeric values; association is not causation', completeness: 'Non-blank cells divided by total cells; this is not a complete data-validity score', businessKeys: 'Normalized selected key values; rows with missing key components are reported separately', distributions: 'Mean, median, interpolated quartiles, and population standard deviation on valid parsed numeric values; missing and invalid values are excluded' }, limitations: ['Automatic field typing is heuristic; manual overrides are persisted with saved datasets.', 'Outliers may be valid observations.', 'Business-key duplicate detection depends on the selected fields and is not proof of duplicate business events.', 'AI answers can be incomplete or incorrect; verify material decisions against source data.'] }
    const blob = new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `${fileName ? fileName.replace(/\.[^.]+$/, '') : 'atlas-report'}-${role.toLowerCase()}.json`
    link.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  const exportAnalystBrief = () => {
    if (!fileName || !displayContext.numericStats.length) { setAnswer('Upload or open a dataset with numeric fields before exporting an analyst brief.'); return }
    const markdown = createAnalystBrief({ fileName, generatedAt: new Date().toISOString(), context: displayContext, rows: filteredRows })
    const url = URL.createObjectURL(new Blob([markdown], { type: 'text/markdown;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = `${fileName.replace(/\.[^.]+$/, '') || 'atlas'}-analyst-brief.md`
    link.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    setAnswer('Exported a Markdown analyst brief with quality flags, numeric summaries, group comparisons, trends and review recommendations.')
  }

  const exportCsv = (scope: 'filtered' | 'all') => {
    if (!dataRows.length) { setAnswer('Upload or open a dataset before exporting CSV.'); return }
    const rows = scope === 'filtered' ? filteredRows : dataRows
    if (!rows.length) {
      setAnswer('No rows match the active filters. Clear or change the filters before exporting filtered CSV.')
      return
    }
    const csv = rowsToCsv(rows, datasetInfo.columnNames)
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    const suffix = scope === 'filtered' ? '-filtered' : '-all'
    link.download = `${fileName.replace(/\.[^.]+$/, '') || 'atlas-data'}${suffix}.csv`
    link.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    setAnswer(`Exported ${rows.length.toLocaleString()} ${scope === 'filtered' ? 'filtered' : 'complete'} dataset rows to CSV.`)
  }

  const datasetLibrary = <DatasetLibrary datasets={datasets} onOpen={(id) => void openDataset(id)} onDelete={(id) => void deleteDataset(id)} />

  if (!username) {
    return <AuthScreen username={loginName} password={loginPassword} error={authError} onUsernameChange={setLoginName} onPasswordChange={setLoginPassword} onSubmit={handleLogin} />
  }

  return (
    <div className={`app-shell theme-${theme}`}>
      {sheetOptions.length > 0 && <div className="help-overlay" role="presentation"><section className="help-card sheet-picker" role="dialog" aria-modal="true" aria-labelledby="sheet-picker-title"><p className="eyebrow">WORKSHEET SELECTION</p><h2 id="sheet-picker-title">Choose a worksheet to import</h2><p className="sheet-picker-copy">This workbook contains multiple worksheets. Atlas imports one worksheet at a time.</p><div className="sheet-picker-options">{sheetOptions.map((sheet) => <button key={sheet} className="upload-button" onClick={() => chooseSheet(sheet)}>{sheet}<span>→</span></button>)}</div><button className="text-button" onClick={() => chooseSheet(null)}>Cancel</button></section></div>}
      <aside className="sidebar">
        <div className="brand"><span className="brand-mark">A</span><span>Atlas</span></div>
        <nav className="main-nav workspace-navigation" aria-label="Main navigation">
          {workspaceViews.map(([key, label]) => <button key={key} type="button" className={view === key ? 'nav-item active' : 'nav-item'}
            aria-current={view === key ? 'page' : undefined} disabled={!fileName && key !== 'overview' && key !== 'activity'} onClick={() => navigate(key)}>{label}</button>)}
        </nav>
        {history.length > 0 && <div className="history-mini"><p>RECENT ACTIVITY</p>{history.slice(0, 4).map((item) => <div className="history-item" key={item.id}><span className={item.type === 'upload' ? 'history-dot upload-dot' : 'history-dot question-dot'} /> <span><strong>{item.fileName}</strong><small>{item.label}</small></span></div>)}</div>}
        <div className="desktop-datasets">{datasetLibrary}</div>
        {datasets.length > 0 && <details className="mobile-datasets"><summary>Saved datasets ({datasets.length})</summary>{datasetLibrary}</details>}
        <div className="sidebar-bottom">
          <button className="nav-item" onClick={() => setHelpOpen(true)}><span className="nav-icon">?</span>Help center</button>
          <div className="profile"><span className="avatar">{username.slice(0, 2).toUpperCase()}</span><span><strong>{username}</strong><small>{role} view</small></span><button className="more logout-button" onClick={() => void handleLogout()} aria-label="Sign out">↪</button></div>
        </div>
      </aside>

      <main className="main-content">
        <header className="topbar">
          <div className="breadcrumb"><span>Workspace</span><b>/</b><strong>{fileName ? fileName : 'Untitled workspace'}</strong></div>
          <div className="top-actions">
            {fileName && <button className="text-button" onClick={() => navigate('explore')}>Filters &#183; {filteredRows.length.toLocaleString()} / {dataRows.length.toLocaleString()} rows</button>}
            <button className="icon-button" aria-label={'Switch to ' + (theme === 'light' ? 'dark' : 'light') + ' theme'} onClick={() => setTheme((current) => current === 'light' ? 'dark' : 'light')}>{theme === 'light' ? '\u263e' : '\u2600'}</button>
          </div>
        </header>

        <section className="content-wrap">
          {view === 'activity' ? <div className="workspace-view"><div className="view-heading"><div><p className="eyebrow">WORKSPACE MEMORY</p><h1>Recent activity</h1><p>Every upload and question stays attached to the user who made it.</p></div><button className="upload-button" onClick={() => setView('overview')}>Back to overview <span>→</span></button></div><div className="activity-toolbar"><strong>{history.length} events</strong><span>Showing activity for <b>{username}</b></span></div>{history.length === 0 ? <div className="empty-state compact-empty"><span className="empty-mark">◷</span><h2>No activity yet</h2><p>Upload a file or ask Atlas a question and the timeline will appear here.</p></div> : <div className="activity-list">{history.map((item) => <article className="activity-card" key={item.id}><span className={item.type === 'upload' ? 'history-dot upload-dot' : 'history-dot question-dot'} /><div><p className="activity-meta">{item.type === 'upload' ? 'FILE UPLOAD' : 'QUESTION'} · {new Date(item.at).toLocaleString()} · {item.role}</p><h3>{item.fileName}</h3><p>{item.label}</p></div><button className="text-button" onClick={() => setView('overview')}>Open overview <span>→</span></button></article>)}</div>}</div> : <>
          <div className={view === "overview" || !fileName ? "intro-row" : "intro-row workspace-compact"}>
            {(view === "overview" || !fileName) && <div><p className="eyebrow">{roleGuidance.eyebrow}</p><h1>{greeting}, {username}<span>.</span></h1><p className="intro-copy">{fileName ? roleGuidance.copy : 'Upload a file to start building your first view.'}</p></div>}
            <label className={`upload-button${isUploading ? ' upload-disabled' : ''}`} aria-disabled={isUploading}><span>{isUploading ? '…' : '+'}</span> {isUploading ? 'Working…' : 'Add data'}<input type="file" accept=".csv,.json,.xlsx" disabled={isUploading} onChange={(event) => { const file = event.currentTarget.files?.[0]; event.currentTarget.value = ''; if (file) void handleFileUpload(file) }} /></label>
          </div>
          {uploadStatus && (view === 'overview' || isUploading || uploadStatus.startsWith('Upload failed')) && <div className={`upload-status${uploadStatus.startsWith('Upload failed:') || uploadStatus.startsWith('Upload blocked:') ? ' upload-status-error' : uploadStatus.startsWith('Analyzed locally:') ? ' upload-status-warning' : ''}`} role="status" aria-live="polite"><div className="upload-status-message"><span className={isUploading ? 'upload-spinner' : 'upload-status-dot'} />{uploadStatus}</div>{isUploading && <div className="upload-progress-track" role="progressbar" aria-label="Upload progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={uploadProgress}><span style={{ width: `${uploadProgress}%` }} /></div>}</div>}


          {fileName && <div className="role-switcher workspace-personas" aria-label="Workspace persona"><span className="switcher-label">Viewing as</span>
            {roles.map(({ name, description }) => <button key={name} className={role === name ? 'role-button selected' : 'role-button'} aria-pressed={role === name}
              onClick={() => setRole(name)}><strong>{name}</strong><small>{description}</small></button>)}</div>}

          {fileName ? <div className="workspace-section">
            {answer && <p className="workspace-feedback" role="status">{answer}</p>}
            {view === 'overview' && <>
              <div className="workspace-data-note"><span>{datasetInfo.fileType} &#183; {datasetInfo.columns} fields</span><span>Data completeness {displayQuality.qualityScore}%</span>
                <span>{scopedRows === dataRows ? 'Complete dataset' : 'Current filtered view'}</span></div>
              <WorkspaceOverview rows={scopedRows} context={displayContext} fields={semanticFields} kpis={roleMetrics} role={role}
                onAsk={(question) => { setAnalystDraft(question); navigate('analyst') }} onQuality={() => navigate('quality')}
                onAggregationChange={(field, value) => setAggregationChoices((current) => ({ ...current, [field]: value }))} />
              {role !== 'Employee' && decisionInsights.length > 0 && <section className="panel overview-findings"><h3>Signals to investigate</h3>
                <ul>{decisionInsights.slice(0, role === 'Analyst' ? 3 : 2).map((finding) => <li key={finding.title}><strong>{finding.title}</strong> {finding.detail}</li>)}</ul>
              </section>}
            </>}
            {view === 'analyst' && <AnalysisRequest key={username + ':' + datasetId} sessionKey={'atlas:analysis:' + username + ':' + datasetId} datasetId={datasetId}
              role={role} scope={scope} includedRows={scopedRows.length} totalRows={dataRows.length} fields={semanticFields} typeOverrides={typeOverrides}
              semanticOverrides={semanticOverrides} keyColumns={businessKeyColumns} draft={analystDraft} onActivityUpdate={loadActivity} />}
            {view === 'explore' && <>
              <section className="panel filter-panel" aria-label="Dataset filters">
                <div className="panel-heading"><h2>Explore Data</h2><span>{filteredRows.length.toLocaleString()} of {dataRows.length.toLocaleString()} rows included</span></div>
                <div className="filter-controls">
                  <label>Search all fields<input value={rowSearch} maxLength={200} onChange={(event) => setRowSearch(event.target.value)} /></label>
                  <label>Category<select aria-label="Category" value={filterColumn} onChange={(event) => { setFilterColumn(event.target.value); setFilterValue('') }}>
                    <option value="">All categorical fields</option>{categoricalColumns.map((column) => <option key={column}>{column}</option>)}</select></label>
                  <label>Value<select aria-label="Value" value={filterValue} onChange={(event) => setFilterValue(event.target.value)} disabled={!filterColumn}>
                    <option value="">All values</option>{filterColumn && [...new Set(dataRows.map((row) => String(row[filterColumn] ?? '')))].filter(Boolean).sort().map((value) => <option key={value}>{value}</option>)}</select></label>
                  <label>From date<input type="date" value={dateFrom} onChange={(event) => setDateFrom(event.target.value)} disabled={!dateColumns.length} /></label>
                  <label>To date<input type="date" value={dateTo} onChange={(event) => setDateTo(event.target.value)} disabled={!dateColumns.length} /></label>
                  <label>Sort by<select value={sortColumn} onChange={(event) => setSortColumn(event.target.value)}><option value="">Original order</option>
                    {availableColumns.map((column) => <option key={column}>{column}</option>)}</select></label>
                  {dateColumns.length > 1 && <label>Date field<select value={dateField} onChange={(event) => setDateField(event.target.value)}>
                    <option value="">Earliest record date</option>{dateColumns.map((column) => <option key={column}>{column}</option>)}</select></label>}
                  <label>Numeric filter<select aria-label="Numeric filter" value={numberField} onChange={(event) => setNumberField(event.target.value)}><option value="">Any measure</option>{numericColumns.map((column) => <option key={column}>{column}</option>)}</select></label>
                  {numberField && <><label>Minimum<input type="number" value={numberMin} onChange={(event) => setNumberMin(event.target.value)} /></label>
                    <label>Maximum<input type="number" value={numberMax} onChange={(event) => setNumberMax(event.target.value)} /></label></>}
                  <button className="text-button" type="button" onClick={() => setSortDirection((current) => current === 'asc' ? 'desc' : 'asc')}>Sort {sortDirection === 'asc' ? 'ascending' : 'descending'}</button>
                  <button className="text-button" type="button" onClick={resetFilters}>Clear filters</button>
                </div>
                <p className="detail-footnote">Numeric bounds use the stored units. Filters apply to the overview, analysis, and filtered exports. The AI Analyst can also use the complete dataset.</p>
                <button className="text-button" onClick={() => exportCsv('filtered')}>Export filtered CSV</button>{' ? '}
                <button className="text-button" onClick={exportReport}>Export filtered JSON report</button>
              </section>
              <section className="panel"><h2>Record preview</h2><p>First {Math.min(25, filteredRows.length)} records in the current order.</p>
                <div className="workspace-table" tabIndex={0} aria-label="Scrollable record preview"><table><thead><tr>{availableColumns.map((column) => <th scope="col" key={column}>{column}</th>)}</tr></thead>
                  <tbody>{filteredRows.slice(0, 25).map((row, index) => <tr key={index}>{availableColumns.map((column) => <td key={column}>{String(row[column] ?? '').slice(0, 140)}</td>)}</tr>)}</tbody></table></div>
              </section>
            </>}
            {view === 'quality' && <>
              <AuditPanel displayContext={displayContext} insightContext={insightContext} missingPatterns={missingPatterns}
                categoricalProfile={categoricalProfile} categoricalSummary={categoricalSummary} typeOverrides={typeOverrides}
                businessKeyInput={businessKeyInput} businessKeyColumns={businessKeyColumns} invalidBusinessKeyNames={invalidBusinessKeyNames}
                businessKeyCheck={businessKeyCheck} onTypeOverrideChange={applyTypeOverride} onBusinessKeyInputChange={setBusinessKeyInput} />
              <section className="panel"><h2>Semantic field roles</h2><p>Roles guide aggregation and default field choices. Overrides stay with this dataset in this browser tab.</p>
                <div className="field-type-controls">{semanticFields.map((field) => <label key={field.column}>
                  <span>{field.column} ? {field.confidence} confidence</span><select value={semanticOverrides[field.column] ?? ''}
                    aria-label={'Business role for ' + field.column} disabled={field.role === 'sensitive'}
                    onChange={(event) => {
                      const values = { ...semanticOverrides }
                      if (event.target.value) values[field.column] = event.target.value
                      else delete values[field.column]
                      setSemanticSelection({ key: preferenceKey, values })
                      try { if (datasetId) sessionStorage.setItem(preferenceKey, JSON.stringify(values)) } catch { /* In-memory settings still apply. */ }
                    }}>
                    <option value="">Auto ({field.role})</option>{semanticRoles.filter((role) => role !== 'sensitive' && (field.numeric || !['revenue','profit','cost','quantity','amount','rate','margin','ratio','number'].includes(role))).map((value) => <option key={value}>{value}</option>)}
                  </select></label>)}</div>
              </section>
            </>}
            {view === 'charts' && <Suspense fallback={<p role="status">Loading chart tools...</p>}><LazyChartBuilder fileName={fileName}
              columns={chartXAxisOptions} numericColumns={numericColumns} chartType={chartType} xAxis={selectedXAxis} yAxis={selectedYAxis}
              groupBy={effectiveChartGroup} points={chartPoints} aggregation={aggregation} unit={chartUnit} weighted={Boolean(chartMeasure?.weighting)} onAggregationChange={setChartAggregation}
              onChartTypeChange={setChartType} onXAxisChange={setChartXAxis} onYAxisChange={(column) => { setChartYAxis(column); setChartAggregation('') }} onGroupChange={setChartGroup} onBack={() => navigate('overview')} /></Suspense>}
            {view === 'statistics' && <>
              <CorrelationHeatmap displayContext={displayContext} />
              <GroupComparisonPanel rows={scopedRows} columns={[...new Set([...categoricalColumns, ...availableColumns])]} numericColumns={numericColumns} />
            </>}
            {view === 'segments' && <SegmentAnalysisPanel rows={scopedRows} columns={availableColumns} preferredDimensions={categoricalColumns} measures={measures} />}
            {view === 'scenarios' && <Suspense fallback={<p role="status">Loading scenario planner...</p>}><ScenarioPlanner rows={scopedRows} numericColumns={scenarioColumns} costColumn={scenarioCost} profitColumn={scenarioProfit} /></Suspense>}
            {view === 'reports' && <section className="panel"><h2>Reports and Exports</h2>
              <p>Download {scopedRows.length.toLocaleString()} filtered records or the complete dataset. Reports use the active filtered view.</p>
              <div className="analyst-controls"><button className="share-button" onClick={() => exportCsv('filtered')}>Export filtered CSV</button>
                <button className="share-button" onClick={() => exportCsv('all')}>Export all CSV</button>
                <button className="share-button" onClick={exportReport}>Export filtered JSON report</button>
                <button className="share-button" onClick={exportAnalystBrief}>Export analyst brief</button></div>
            </section>}
          </div> : <div className="empty-state"><span className="empty-mark">+</span><h2>Nothing here yet</h2><p>Upload a CSV, Excel, or JSON file and Atlas will build a clear view for your role.</p>{isUploading && uploadStatus && <div className="upload-status" role="status" aria-live="polite"><div className="upload-status-message"><span className="upload-spinner" />{uploadStatus}</div><div className="upload-progress-track" role="progressbar" aria-label="Upload progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={uploadProgress}><span style={{ width: `${uploadProgress}%` }} /></div></div>}{answer && <div className="answer upload-error-detail" role="alert"><strong>Atlas could not load this file</strong><p>{answer}</p></div>}<div className="empty-actions"><label className={`upload-button empty-upload${isUploading ? ' upload-disabled' : ''}`} aria-disabled={isUploading}><span>{isUploading ? '…' : '+'}</span> {isUploading ? 'Working…' : 'Choose a file'}<input type="file" accept=".csv,.json,.xlsx" disabled={isUploading} onChange={(event) => { const file = event.currentTarget.files?.[0]; event.currentTarget.value = ''; if (file) void handleFileUpload(file) }} /></label><button className="text-button" onClick={() => void loadDemoDataset()} disabled={isUploading}>Try the demo dataset <span>→</span></button></div></div>}
          </>}
        </section>
      </main>
      {helpOpen && <div className="help-overlay" role="presentation" onClick={() => setHelpOpen(false)}><section className="help-card" role="dialog" aria-modal="true" aria-labelledby="help-title" onClick={(event) => event.stopPropagation()}><button className="help-close" onClick={() => setHelpOpen(false)} aria-label="Close help">×</button><p className="eyebrow">ATLAS QUICK GUIDE</p><h2 id="help-title">How to use Atlas</h2><ol><li>Upload a CSV, JSON, or XLSX file with a header row and data records.</li><li>Review the detected row count, fields, completeness, and calculated measures.</li><li>Use Chart builder to compare a measure by category, inspect a distribution, or plot two numeric fields.</li><li>Ask Atlas questions about the saved dataset. Answers use server-calculated summaries, not browser-supplied figures.</li><li>Export the current summary as JSON. Verify important findings against the source data before making high-stakes decisions.</li></ol><p className="help-note">Limits: browser upload up to 20 MB; server-saved dataset up to 7.5 MB after parsing. Deterministic answers and reports work without a Gemini key.</p><button className="login-button" onClick={() => setHelpOpen(false)}>Got it</button></section></div>}
    </div>
  )
}

export default App
