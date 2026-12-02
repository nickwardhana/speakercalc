import { useReducer, useState } from 'react'
import realLibrary from '../data/speakers.json'
import { initialState, roomReducer, type Role } from './room/room'
import { mergeLibrary, parseLibraryText, validateLibrary, type SpeakerModel } from './speakers/library'
import { ListenerPanel } from './components/ListenerPanel'
import { LibraryPanel, type ImportReport } from './components/LibraryPanel'
import { RoomView } from './components/RoomView'
import { SpeakerPanel } from './components/SpeakerPanel'
import { Toolbar } from './components/Toolbar'

/** The checked library in data/speakers.json, loaded when the app starts. */
const startingModels = validateLibrary(realLibrary).models

function App() {
  const [state, dispatch] = useReducer(roomReducer, initialState)
  const [models, setModels] = useState<SpeakerModel[]>(startingModels)
  const [selectedModelId, setSelectedModelId] = useState<string | null>(startingModels[0]?.id ?? null)
  const [showSoundMap, setShowSoundMap] = useState(true)
  const [report, setReport] = useState<ImportReport | null>(null)

  const selectedModel = models.find((m) => m.id === selectedModelId)

  function addSpeaker(role: Role) {
    if (selectedModel) dispatch({ type: 'addSpeaker', role, model: selectedModel })
  }

  async function importFile(file: File) {
    let text: string
    try {
      text = await file.text()
    } catch {
      setReport({ fileName: file.name, imported: 0, problems: ['The file could not be read.'] })
      return
    }
    const result = parseLibraryText(text)
    setModels((current) => mergeLibrary(current, result.models))
    setReport({ fileName: file.name, imported: result.models.length, problems: result.problems })
    if (!selectedModelId && result.models[0]) setSelectedModelId(result.models[0].id)
  }

  return (
    <>
      <Toolbar room={state.room} dispatch={dispatch} onAdd={addSpeaker} canAdd={Boolean(selectedModel)}
        showSoundMap={showSoundMap}
        onToggleSoundMap={() => setShowSoundMap((on) => !on)}
      />
      {state.error && (
        <p className="error" role="alert">
          {state.error}
        </p>
      )}
      <main className="layout">
        <div className="left-column">
          <LibraryPanel
            models={models}
            selectedModelId={selectedModelId}
            onSelectModel={setSelectedModelId}
            onImportFile={importFile}
            report={report}
            onDismissReport={() => setReport(null)}
          />
          <SpeakerPanel state={state} dispatch={dispatch} models={models} />
        </div>
        <RoomView state={state} dispatch={dispatch} models={models} showSoundMap={showSoundMap} />
        <ListenerPanel state={state} dispatch={dispatch} models={models} />
      </main>
    </>
  )
}

export default App
