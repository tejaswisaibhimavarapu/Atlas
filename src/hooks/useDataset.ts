import { useRef, useState } from 'react'
import Papa from 'papaparse'
import readXlsxFile, { readSheet } from 'read-excel-file/browser'
import AnalysisWorker from '../workers/analysis.worker?worker'
import { analyzeRows, buildBusinessContext, type BusinessContext, type DatasetRow } from '../lib/analysis'
import { makeUniqueHeaders, normalizeJsonRows } from '../lib/data-import'

type MiniChartPoint = { month: string; value: number }
type DatasetInfo = { rows: number; columns: number; columnNames: string[]; fileType: string }
type InsightContext = BusinessContext
import { aggregateRows, isLikelyIdentifier, metricsForRole, type Metric, type NumericStat } from '../lib/analysis'

type SavedDataset = {
  id: number
  fileName: string
  fileType: string
  rows?: DatasetRow[]
  sizeBytes?: number
  at: string
  typeOverrides?: Record<string, 'numeric' | 'date' | 'categorical'>
}

function applyInsights(
  rows: DatasetRow[],
  fileType: string,
  context: InsightContext,
  setDatasetInfo: (info: DatasetInfo) => void,
  setDataMetrics: (value: Metric[]) => void,
  setDataChart: (value: MiniChartPoint[]) => void,
  setInsightContext: (value: InsightContext) => void,
  setQuality: (value: { missingCells: number; qualityScore: number }) => void,
) {
  const columnNames = context.columnNames
  const analysis = { rows: context.rows, columns: columnNames, numericStats: context.numericStats, missingCells: context.missingCells, qualityScore: context.qualityScore }
  setDatasetInfo({ rows: context.rows, columns: columnNames.length, columnNames, fileType })
  setInsightContext(context)
  setQuality({ missingCells: context.missingCells, qualityScore: context.qualityScore })
  setDataMetrics(metricsForRole(analysis, 'Analyst'))

  const measure = context.numericStats.find((stat: NumericStat) => /sales|revenue|profit|amount|quantity/i.test(stat.column)) ?? context.numericStats[0]
  const dimension = columnNames.find((column) => !context.numericStats.some((stat: NumericStat) => stat.column === column) && !context.fieldProfiles.some((field) => field.column === column && field.type === 'date') && !isLikelyIdentifier(column))
  if (!measure || !dimension) { setDataChart([]); return }
  const grouped = aggregateRows(rows, dimension, measure.column, dimension).sort((a, b) => Number(b[measure.column]) - Number(a[measure.column])).slice(0, 6)
  const max = Math.max(...grouped.map((row: DatasetRow) => Math.abs(Number(row[measure.column]) || 0)), 1)
  setDataChart(grouped.map((row: DatasetRow) => ({ month: String(row[dimension] ?? 'Unlabelled'), value: Math.max(4, Math.round(Math.abs(Number(row[measure.column]) || 0) / max * 100)) })))
}

export function useDataset(
  onChartAxisChange: (x: string, y: string) => void,
  onAnswerChange: (msg: string) => void,
  onUploadProgress: (p: number) => void,
  onUploadStatus: (s: string) => void,
  onUploadingChange: (v: boolean) => void,
  onQuestionReset: () => void,
) {
  const [datasetId, setDatasetId] = useState<number | null>(null)
  const [datasets, setDatasets] = useState<SavedDataset[]>([])
  const [dataRows, setDataRows] = useState<DatasetRow[]>([])
  const [fileName, setFileName] = useState('')
  const [typeOverrides, setTypeOverrides] = useState<Record<string, 'numeric' | 'date' | 'categorical'>>({})
  const [businessKeyInput, setBusinessKeyInput] = useState('')
  const [sheetOptions, setSheetOptions] = useState<string[]>([])
  const [datasetInfo, setDatasetInfo] = useState<DatasetInfo>({ rows: 0, columns: 0, columnNames: [], fileType: '' })
  const [dataMetrics, setDataMetrics] = useState<Metric[]>([])
  const [dataChart, setDataChart] = useState<MiniChartPoint[]>([])
  const [dataQuality, setDataQuality] = useState({ missingCells: 0, qualityScore: 100 })
  const [insightContext, setInsightContext] = useState<InsightContext>(() => buildBusinessContext([]))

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
    applyInsights(rows, fileType, context, setDatasetInfo, setDataMetrics, setDataChart, setInsightContext, setDataQuality)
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

  const resetDatasetState = () => {
    setDatasetId(null)
    setTypeOverrides({})
    setBusinessKeyInput('')
    setFileName('')
    setDataRows([])
    setDatasetInfo({ rows: 0, columns: 0, columnNames: [], fileType: '' })
    setDataMetrics([])
    setDataChart([])
    setInsightContext(buildBusinessContext([]))
    setDataQuality({ missingCells: 0, qualityScore: 0 })
  }

  const loadDatasets = async () => {
    const result = await fetch('/api/datasets', { credentials: 'include' })
    if (!result.ok) throw new Error('Saved datasets could not be loaded.')
    const payload = await result.json() as { datasets: SavedDataset[] }
    setDatasets(payload.datasets)
  }

  const restoreLatestDataset = async () => {
    const result = await fetch('/api/datasets/latest', { credentials: 'include' })
    if (!result.ok) return
    const payload = await result.json() as { dataset: SavedDataset | null }
    if (!payload.dataset) return
    const saved = payload.dataset
    if (!saved.rows) return
    setDatasetId(saved.id)
    setTypeOverrides(saved.typeOverrides ?? {})
    setBusinessKeyInput('')
    setFileName(saved.fileName)
    setDataRows(saved.rows)
    onChartAxisChange(Object.keys(saved.rows[0] ?? {})[0] ?? '', Object.keys(saved.rows[0] ?? {})[1] ?? '')
    void updateInsights(saved.rows, saved.fileType, saved.typeOverrides ?? {}).catch(() => onAnswerChange('The saved dataset could not be analyzed.'))
  }

  const openDataset = async (id: number, setView: (v: string) => void) => {
    const result = await fetch(`/api/datasets/${id}`, { credentials: 'include' })
    if (!result.ok) throw new Error('The selected dataset could not be opened.')
    const payload = await result.json() as { dataset: SavedDataset }
    const saved = payload.dataset
    if (!saved.rows) return
    setDatasetId(saved.id)
    setTypeOverrides(saved.typeOverrides ?? {})
    setBusinessKeyInput('')
    setFileName(saved.fileName)
    setDataRows(saved.rows)
    onChartAxisChange(Object.keys(saved.rows[0] ?? {})[0] ?? '', Object.keys(saved.rows[0] ?? {})[1] ?? '')
    void updateInsights(saved.rows, saved.fileType, saved.typeOverrides ?? {}).catch(() => onAnswerChange('The selected dataset could not be analyzed.'))
    setView('overview')
  }

  const deleteDataset = async (id: number) => {
    const dataset = datasets.find((item) => item.id === id)
    if (dataset && !window.confirm(`Delete ${dataset.fileName}? This cannot be undone.`)) return
    const result = await fetch(`/api/datasets/${id}`, { method: 'DELETE', credentials: 'include' })
    if (result.ok) {
      setDatasets((current) => current.filter((dataset) => dataset.id !== id))
      if (datasetId === id) {
        resetDatasetState()
        onAnswerChange('')
      }
    } else {
      onAnswerChange('The dataset could not be deleted. Please retry.')
    }
  }

  const saveDataset = async (name: string, fileType: string, rows: DatasetRow[]): Promise<number | null> => {
    try {
      const result = await fetch('/api/datasets', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ fileName: name, fileType, rows, typeOverrides }) })
      const payload = await result.json() as { datasetId?: number; error?: string }
      if (!result.ok || !Number.isSafeInteger(payload.datasetId)) {
        setDatasetId(null)
        onAnswerChange(payload.error ?? 'The dataset was analyzed locally but could not be saved. Save a smaller dataset before using Ask Atlas.')
        return null
      }
      setDatasetId(payload.datasetId!)
      await loadDatasets()
      return payload.datasetId!
    } catch {
      setDatasetId(null)
      onAnswerChange('The dataset was analyzed locally but could not be saved to the server. Ask Atlas requires a saved dataset; check that the API is running and try a smaller file.')
      return null
    }
  }

  const applyTypeOverride = (column: string, selectedType: string) => {
    const next = { ...typeOverrides }
    if (selectedType === 'auto') delete next[column]
    else if (selectedType === 'numeric' || selectedType === 'date' || selectedType === 'categorical') next[column] = selectedType
    setTypeOverrides(next)
    if (dataRows.length && fileName) void updateInsights(dataRows, datasetInfo.fileType, next).catch(() => onAnswerChange('The active dataset could not be re-analyzed.'))
    if (datasetId) {
      void fetch(`/api/datasets/${datasetId}/preferences`, { method: 'PATCH', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ typeOverrides: next }) }).then((result) => {
        if (!result.ok) onAnswerChange('The field override was applied locally but could not be saved.')
      }).catch(() => onAnswerChange('The field override was applied locally but could not be saved.'))
    }
  }

  const loadDemoDataset = async (addHistory: (item: { type: 'upload' | 'question'; fileName: string; label: string }) => Promise<void>) => {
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
    onChartAxisChange('Region', 'Sales')
    void updateInsights(rows, fileType).catch(() => onAnswerChange('The demo dataset could not be analyzed.'))
    const savedDatasetId = await saveDataset('atlas-demo-sales.json', fileType, rows)
    if (savedDatasetId) {
      try { await addHistory({ type: 'upload', fileName: 'atlas-demo-sales.json', label: 'Loaded built-in demo dataset' }) } catch { onAnswerChange('The demo dataset was saved, but its activity record could not be saved.') }
    }
  }

  const handleFileUpload = async (
    file: File,
    addHistory: (item: { type: 'upload' | 'question'; fileName: string; label: string }) => Promise<void>,
  ) => {
    cancelAnalysisWorker()
    if (sheetChoiceResolverRef.current) chooseSheet(null)
    const extension = file.name.split('.').pop()?.toLowerCase() ?? ''
    if (file.size > 20 * 1024 * 1024) {
      onAnswerChange('This browser demo supports uploads up to 20 MB. Use a smaller file to avoid slow parsing.')
      onUploadStatus('Upload blocked: file exceeds 20 MB.')
      onUploadProgress(0)
      return
    }
    const fileType = extension === 'xlsx' ? 'EXCEL' : extension.toUpperCase()
    onUploadingChange(true)
    onUploadProgress(5)
    onUploadStatus(`Preparing ${file.name}…`)
    onAnswerChange('')
    onQuestionReset()
    setFileName('')
    setDatasetId(null)
    setTypeOverrides({})
    setBusinessKeyInput('')
    setDataRows([])
    setDatasetInfo({ rows: 0, columns: 0, columnNames: [], fileType: '' })
    setDataMetrics([])
    setDataChart([])
    setInsightContext(buildBusinessContext([]))
    setDataQuality({ missingCells: 0, qualityScore: 0 })

    await new Promise<void>((resolve) => window.requestAnimationFrame(() => resolve()))
    try {
      let rows: DatasetRow[] = []
      onUploadProgress(18)
      onUploadStatus(`Reading ${extension.toUpperCase()} file…`)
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
      onUploadProgress(48)
      onUploadStatus(`Analyzing ${rows.length.toLocaleString()} rows…`)
      await new Promise<void>((resolve) => window.requestAnimationFrame(() => resolve()))
      const columns = analyzeRows(rows).columns
      if (!columns.length) throw new Error('No column headers were found in the uploaded file.')
      setFileName(file.name)
      setDataRows(rows)
      onChartAxisChange(columns[0] ?? '', columns[1] ?? '')
      await updateInsights(rows, fileType)
      onUploadProgress(82)
      onUploadStatus(`Saving ${rows.length.toLocaleString()} rows…`)
      const savedDatasetId = await saveDataset(file.name, fileType, rows)
      try {
        await addHistory({ type: 'upload', fileName: file.name, label: `Uploaded ${rows.length.toLocaleString()} rows` })
      } catch {
        onAnswerChange('The dataset was saved, but its activity record could not be saved.')
      }
      const workbookNote = extension === 'xlsx' ? ' Only the first worksheet is imported from Excel workbooks.' : ''
      onUploadProgress(100)
      onUploadStatus(savedDatasetId
        ? `Ready: ${rows.length.toLocaleString()} rows across ${columns.length} columns.${workbookNote}`
        : `Analyzed locally: ${rows.length.toLocaleString()} rows across ${columns.length} columns. Saving failed, so Ask Atlas is unavailable until the save issue is fixed.${workbookNote}`)
    } catch (error) {
      setFileName('')
      setDataRows([])
      setDatasetInfo({ rows: 0, columns: 0, columnNames: [], fileType: '' })
      setDataMetrics([])
      setDataChart([])
      setInsightContext(buildBusinessContext([]))
      setDataQuality({ missingCells: 0, qualityScore: 0 })
      const message = error instanceof Error ? error.message : 'Check that the file is a valid CSV, JSON, or XLSX workbook.'
      onAnswerChange(`Upload failed: ${message}`)
      onUploadProgress(0)
      onUploadStatus(`Upload failed: ${message}`)
    } finally {
      onUploadingChange(false)
    }
  }

  return {
    datasetId, setDatasetId,
    datasets, setDatasets,
    dataRows, setDataRows,
    fileName, setFileName,
    typeOverrides, setTypeOverrides,
    businessKeyInput, setBusinessKeyInput,
    sheetOptions,
    datasetInfo, setDatasetInfo,
    dataMetrics, setDataMetrics,
    dataChart, setDataChart,
    dataQuality, setDataQuality,
    insightContext, setInsightContext,
    analysisWorkerRef,
    sheetChoiceResolverRef,
    cancelAnalysisWorker,
    analyzeInWorker,
    updateInsights,
    requestSheetSelection,
    chooseSheet,
    resetDatasetState,
    loadDatasets,
    restoreLatestDataset,
    openDataset,
    deleteDataset,
    saveDataset,
    applyTypeOverride,
    loadDemoDataset,
    handleFileUpload,
  }
}
