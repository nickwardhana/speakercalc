import { useRef } from 'react'
import { Upload, X } from 'lucide-react'
import type { SpeakerModel } from '../speakers/library'
import { modelLabel } from '../speakers/library'
import { SpeakerDrawing } from './SpeakerDrawing'

export interface ImportReport {
  fileName: string
  imported: number
  problems: string[]
}

interface Props {
  models: SpeakerModel[]
  selectedModelId: string | null
  onSelectModel: (id: string) => void
  onImportFile: (file: File) => void
  report: ImportReport | null
  onDismissReport: () => void
}

export function LibraryPanel({
  models,
  selectedModelId,
  onSelectModel,
  onImportFile,
  report,
  onDismissReport,
}: Props) {
  const fileRef = useRef<HTMLInputElement>(null)

  return (
    <section className="side-panel library" aria-label="Speaker library">
      <h2>Speaker library</h2>
      <ul className="model-list">
        {models.map((m) => {
          const selected = m.id === selectedModelId
          return (
            <li key={m.id}>
              <button
                type="button"
                className={`model${selected ? ' selected' : ''}`}
                aria-pressed={selected}
                onClick={() => onSelectModel(m.id)}
              >
                <SpeakerDrawing modelId={m.id} width={30} height={50} />
                <span>
                  <strong>{modelLabel(m)}</strong>
                  <small>
                    {m.sensitivityDb} dB, {m.powerContinuousW} W, {m.coverageHorizontalDeg}° wide
                  </small>
                </span>
              </button>
            </li>
          )
        })}
      </ul>

      <input
        ref={fileRef}
        type="file"
        accept=".json,application/json"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0]
          if (file) onImportFile(file)
          e.target.value = ''
        }}
      />
      <button type="button" className="import" onClick={() => fileRef.current?.click()}>
        <Upload size={16} aria-hidden="true" /> Import speaker data
      </button>
      <p className="hint">Pick a model, then use Add main or Add delay to place it.</p>

      {report && (
        <div className={`import-report${report.problems.length ? ' has-problems' : ''}`} role="status">
          <button type="button" className="dismiss" aria-label="Close import report" onClick={onDismissReport}>
            <X size={16} aria-hidden="true" />
          </button>
          <p>
            <strong>{report.fileName}:</strong> imported {report.imported}{' '}
            {report.imported === 1 ? 'model' : 'models'}
            {report.problems.length > 0 && `, skipped ${report.problems.length}`}.
          </p>
          {report.problems.length > 0 && (
            <ul>
              {report.problems.map((p, i) => (
                <li key={i}>{p}</li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  )
}
