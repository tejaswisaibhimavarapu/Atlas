import { useState } from 'react'
import { type DatasetRow } from '../lib/analysis'

type Role = 'Executive' | 'Manager' | 'Analyst' | 'Employee'

export function useAskAtlas(
  getState: () => {
    dataRows: DatasetRow[]
    fileName: string
    datasetId: number | null
    role: Role
    businessKeyColumns: string[]
    typeOverrides: Record<string, 'numeric' | 'date' | 'categorical'>
  },
  onActivityUpdate: () => Promise<void>,
) {
  const [question, setQuestion] = useState('')
  const [answer, setAnswer] = useState('')
  const [isAsking, setIsAsking] = useState(false)

  const askQuestion = async () => {
    const { dataRows, fileName, datasetId, role, businessKeyColumns, typeOverrides } = getState()
    const currentQuestion = question.trim()
    if (!currentQuestion || isAsking) return
    if (!dataRows.length || !fileName) { setAnswer('Upload a valid dataset with at least one data row before asking Atlas a question.'); return }
    if (!datasetId) { setAnswer('Atlas can analyze this file locally, but Ask Atlas requires it to be saved. Upload a smaller dataset or resolve the save error first.'); return }
    setIsAsking(true)
    setQuestion('')
    setAnswer('Atlas is reading your data...')

    try {
      const result = await fetch('/api/ask', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: currentQuestion, role, datasetId, keyColumns: businessKeyColumns, typeOverrides }),
      })
      let payload: { answer?: string; error?: string }
      try {
        payload = await result.json() as { answer?: string; error?: string }
      } catch {
        throw new Error(`Atlas API returned a non-JSON response (HTTP ${result.status}). Check that npm run dev:api is running and inspect its terminal.`)
      }
      if (!result.ok) throw new Error(payload.error ?? `The request failed with HTTP ${result.status}.`)
      setAnswer(payload.answer ?? 'Gemini returned no answer.')
      await onActivityUpdate()
    } catch (error) {
      setAnswer(error instanceof Error ? error.message : 'Gemini could not answer right now.')
    } finally {
      setIsAsking(false)
    }
  }

  return { question, setQuestion, answer, setAnswer, isAsking, askQuestion }
}
