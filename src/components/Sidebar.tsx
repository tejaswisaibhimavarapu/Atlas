import { DatasetLibrary } from './DatasetLibrary'
import type { SavedDataset } from './DatasetLibrary'

type View = 'overview' | 'activity' | 'charts'
type HistoryItem = { id: string; type: 'upload' | 'question'; fileName: string; label: string; role: string; at: string }

interface SidebarProps {
  username: string
  role: string
  view: View
  history: HistoryItem[]
  datasets: SavedDataset[]
  fileName: string
  onViewChange: (v: View) => void
  onOpenDataset: (id: number) => void
  onDeleteDataset: (id: number) => void
  onExportReport: () => void
  onHelpOpen: () => void
  onLogout: () => void
}

export function Sidebar({
  username, role, view, history, datasets, fileName,
  onViewChange, onOpenDataset, onDeleteDataset,
  onExportReport, onHelpOpen, onLogout,
}: SidebarProps) {
  return (
    <aside className="sidebar">
      <div className="brand"><span className="brand-mark">A</span><span>Atlas</span></div>
      <nav className="main-nav" aria-label="Main navigation">
        <button className={view === 'overview' ? 'nav-item active' : 'nav-item'} onClick={() => onViewChange('overview')}><span className="nav-icon">◫</span>Overview</button>
        <button className={view === 'activity' ? 'nav-item active' : 'nav-item'} onClick={() => onViewChange('activity')}><span className="nav-icon">◷</span>Recent activity</button>
        <button className="nav-item" onClick={() => onViewChange('charts')}><span className="nav-icon">⌁</span>Chart builder</button>
        <button className="nav-item" onClick={onExportReport} disabled={!fileName}><span className="nav-icon">↗</span>Export report</button>
      </nav>
      {history.length > 0 && <div className="history-mini"><p>RECENT ACTIVITY</p>{history.slice(0, 4).map((item) => <div className="history-item" key={item.id}><span className={item.type === 'upload' ? 'history-dot upload-dot' : 'history-dot question-dot'} /> <span><strong>{item.fileName}</strong><small>{item.label}</small></span></div>)}</div>}
      <DatasetLibrary datasets={datasets} onOpen={(id) => onOpenDataset(id)} onDelete={(id) => onDeleteDataset(id)} />
      <div className="sidebar-bottom">
        <button className="nav-item" onClick={onHelpOpen}><span className="nav-icon">?</span>Help center</button>
        <div className="profile"><span className="avatar">{username.slice(0, 2).toUpperCase()}</span><span><strong>{username}</strong><small>{role} view</small></span><button className="more logout-button" onClick={onLogout} aria-label="Sign out">↪</button></div>
      </div>
    </aside>
  )
}
