type Theme = 'light' | 'dark'

interface TopbarProps {
  fileName: string
  theme: Theme
  filteredRowCount: number
  totalRowCount: number
  onThemeToggle: () => void
  onViewActivity: () => void
  onExportFilteredCsv: () => void
  onExportAllCsv: () => void
  onExportReport: () => void
}

export function Topbar({
  fileName, theme, filteredRowCount, totalRowCount,
  onThemeToggle, onViewActivity, onExportFilteredCsv, onExportAllCsv, onExportReport,
}: TopbarProps) {
  return (
    <header className="topbar">
      <div className="breadcrumb"><span>Workspace</span><b>/</b><strong>{fileName || 'Analytics workspace'}</strong></div>
      <div className="top-actions">
        <span className="updated"><span className="live-dot" />Updated just now</span>
        <button className="icon-button" aria-label={`Switch to ${theme === 'light' ? 'dark' : 'light'} theme`} onClick={onThemeToggle}>{theme === 'light' ? '☾' : '☀'}</button>
        <button className="icon-button" aria-label="Open recent activity" onClick={onViewActivity}>♧</button>
        <button className="share-button" onClick={onExportFilteredCsv} disabled={!fileName}>Export filtered CSV ({filteredRowCount}) <span>↓</span></button>
        <button className="share-button" onClick={onExportAllCsv} disabled={!fileName}>Export all CSV ({totalRowCount}) <span>↓</span></button>
        <button className="share-button" onClick={onExportReport} disabled={!fileName}>Export filtered JSON report <span>↓</span></button>
      </div>
    </header>
  )
}
