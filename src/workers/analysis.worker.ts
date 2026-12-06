import { buildBusinessContext, type BusinessContext, type DatasetRow } from '../lib/analysis-core.mjs'

type AnalysisRequest = {
  requestId: number
  rows: DatasetRow[]
  typeOverrides: Record<string, 'numeric' | 'date' | 'categorical'>
}

type AnalysisResponse = {
  requestId: number
  context?: BusinessContext
  error?: string
}

self.onmessage = (event: MessageEvent<AnalysisRequest>) => {
  const { requestId, rows, typeOverrides } = event.data
  try {
    const context = buildBusinessContext(rows, typeOverrides)
    const response: AnalysisResponse = { requestId, context }
    self.postMessage(response)
  } catch (error) {
    const response: AnalysisResponse = {
      requestId,
      error: error instanceof Error ? error.message : 'Analysis worker failed.',
    }
    self.postMessage(response)
  }
}
