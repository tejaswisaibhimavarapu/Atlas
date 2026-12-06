import type { DatasetRow } from '../lib/analysis'

interface FilterPanelProps {
  rowSearch: string
  filterColumn: string
  filterValue: string
  dateFrom: string
  dateTo: string
  sortColumn: string
  sortDirection: 'asc' | 'desc'
  filteredRowCount: number
  totalRowCount: number
  categoricalColumns: string[]
  availableColumns: string[]
  dateColumnsAvailable: boolean
  dataRows: DatasetRow[]
  onRowSearchChange: (v: string) => void
  onFilterColumnChange: (v: string) => void
  onFilterValueChange: (v: string) => void
  onDateFromChange: (v: string) => void
  onDateToChange: (v: string) => void
  onSortColumnChange: (v: string) => void
  onSortDirectionToggle: () => void
  onClearFilters: () => void
}

export function FilterPanel({
  rowSearch, filterColumn, filterValue, dateFrom, dateTo,
  sortColumn, sortDirection, filteredRowCount, totalRowCount,
  categoricalColumns, availableColumns, dateColumnsAvailable, dataRows,
  onRowSearchChange, onFilterColumnChange, onFilterValueChange,
  onDateFromChange, onDateToChange, onSortColumnChange, onSortDirectionToggle, onClearFilters,
}: FilterPanelProps) {
  return (
    <section className="panel filter-panel" aria-label="Dataset filters">
      <div className="panel-heading">
        <div><p className="eyebrow">INTERACTIVE ANALYTICS</p><h2>Filter the active view</h2></div>
        <span className="quality-help">{filteredRowCount.toLocaleString()} of {totalRowCount.toLocaleString()} rows included</span>
      </div>
      <div className="filter-controls">
        <label>Search all fields<input value={rowSearch} onChange={(event) => onRowSearchChange(event.target.value)} placeholder="Search values" /></label>
        <label>Category<select value={filterColumn} onChange={(event) => { onFilterColumnChange(event.target.value); onFilterValueChange('') }}>
          <option value="">All categorical fields</option>
          {categoricalColumns.map((column) => <option key={column} value={column}>{column}</option>)}
        </select></label>
        <label>Value<select value={filterValue} onChange={(event) => onFilterValueChange(event.target.value)} disabled={!filterColumn}>
          <option value="">All values</option>
          {filterColumn && [...new Set(dataRows.map((row) => String(row[filterColumn] ?? '')))].filter(Boolean).sort().map((value) => <option key={value}>{value}</option>)}
        </select></label>
        <label>From date<input type="date" value={dateFrom} onChange={(event) => onDateFromChange(event.target.value)} disabled={!dateColumnsAvailable} /></label>
        <label>To date<input type="date" value={dateTo} onChange={(event) => onDateToChange(event.target.value)} disabled={!dateColumnsAvailable} /></label>
        <label>Sort by<select value={sortColumn} onChange={(event) => onSortColumnChange(event.target.value)}>
          <option value="">Original order</option>
          {availableColumns.map((column) => <option key={column}>{column}</option>)}
        </select></label>
        <button className="text-button" type="button" onClick={onSortDirectionToggle}>Sort {sortDirection === 'asc' ? 'ascending ↑' : 'descending ↓'}</button>
        <button className="text-button" type="button" onClick={onClearFilters}>Clear filters</button>
      </div>
    </section>
  )
}
