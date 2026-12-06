export type SavedDataset = { id: number; fileName: string; fileType: string; at: string }

type DatasetLibraryProps = {
  datasets: SavedDataset[]
  onOpen: (id: number) => void
  onDelete: (id: number) => void
}

export function DatasetLibrary({ datasets, onOpen, onDelete }: DatasetLibraryProps) {
  if (!datasets.length) return null
  return <div className="dataset-library"><p>SAVED DATASETS</p>{datasets.slice(0, 5).map((dataset) => <div className="dataset-library-item" key={dataset.id}><button onClick={() => onOpen(dataset.id)} title={`Open ${dataset.fileName}`}><span className="dataset-library-icon">▤</span><span><strong>{dataset.fileName}</strong><small>{dataset.fileType} · {new Date(dataset.at).toLocaleDateString()}</small></span></button><button className="dataset-delete" onClick={() => onDelete(dataset.id)} aria-label={`Delete ${dataset.fileName}`}>×</button></div>)}</div>
}
