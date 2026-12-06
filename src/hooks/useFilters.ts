import { useMemo, useState } from 'react'
import { toFiniteNumber, type DatasetRow } from '../lib/analysis'

export function useFilters(dataRows: DatasetRow[], dateColumns: string[]) {
  const [rowSearch, setRowSearch] = useState('')
  const [filterColumn, setFilterColumn] = useState('')
  const [filterValue, setFilterValue] = useState('')
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [sortColumn, setSortColumn] = useState('')
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('asc')

  const filteredRows = useMemo(() => {
    const search = rowSearch.trim().toLocaleLowerCase()
    const next = dataRows.filter((row) => {
      if (search && !Object.values(row).some((value) => String(value ?? '').toLocaleLowerCase().includes(search))) return false
      if (filterColumn && filterValue && String(row[filterColumn] ?? '') !== filterValue) return false
      if (dateFrom || dateTo) {
        const rowDates = dateColumns.map((column) => new Date(String(row[column] ?? '')).getTime()).filter(Number.isFinite)
        if (!rowDates.length) return false
        const earliest = Math.min(...rowDates)
        if (dateFrom && earliest < new Date(`${dateFrom}T00:00:00Z`).getTime()) return false
        if (dateTo && earliest > new Date(`${dateTo}T23:59:59Z`).getTime()) return false
      }
      return true
    })
    if (!sortColumn) return next
    return [...next].sort((left, right) => {
      const a = left[sortColumn]
      const b = right[sortColumn]
      const numericA = toFiniteNumber(a)
      const numericB = toFiniteNumber(b)
      const comparison = numericA !== null && numericB !== null
        ? numericA - numericB
        : String(a ?? '').localeCompare(String(b ?? ''))
      return sortDirection === 'asc' ? comparison : -comparison
    })
  }, [dataRows, rowSearch, filterColumn, filterValue, dateFrom, dateTo, dateColumns, sortColumn, sortDirection])

  const clearFilters = () => {
    setRowSearch('')
    setFilterColumn('')
    setFilterValue('')
    setDateFrom('')
    setDateTo('')
    setSortColumn('')
    setSortDirection('asc')
  }

  return {
    rowSearch, setRowSearch,
    filterColumn, setFilterColumn,
    filterValue, setFilterValue,
    dateFrom, setDateFrom,
    dateTo, setDateTo,
    sortColumn, setSortColumn,
    sortDirection, setSortDirection,
    filteredRows,
    clearFilters,
  }
}
