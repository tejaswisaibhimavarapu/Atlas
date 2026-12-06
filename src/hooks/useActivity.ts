import { useState } from 'react'

type Role = 'Executive' | 'Manager' | 'Analyst' | 'Employee'
type HistoryItem = { id: string; type: 'upload' | 'question'; fileName: string; label: string; role: Role; at: string }

export function useActivity(getRole: () => Role) {
  const [history, setHistory] = useState<HistoryItem[]>([])

  const loadActivity = async () => {
    const result = await fetch('/api/activity', { credentials: 'include' })
    if (!result.ok) throw new Error('Recent activity could not be loaded.')
    const payload = await result.json() as { activity: HistoryItem[] }
    setHistory(payload.activity)
  }

  const addHistory = async (item: Omit<HistoryItem, 'id' | 'at' | 'role'>) => {
    const role = getRole()
    const nextItem: HistoryItem = { ...item, id: crypto.randomUUID(), at: new Date().toISOString(), role }
    const result = await fetch('/api/activity', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...item, role }) })
    if (!result.ok) throw new Error('The activity record could not be saved.')
    setHistory((current) => [nextItem, ...current].slice(0, 100))
  }

  return { history, setHistory, loadActivity, addHistory }
}
