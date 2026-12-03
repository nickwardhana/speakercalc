import { Suspense, lazy, useEffect, useReducer, useState } from 'react'
import realLibrary from '../data/speakers.json'
import { initialState, roomReducer } from './room/room'
import { mergeLibrary, parseLibraryText, validateLibrary, type SpeakerModel } from './speakers/library'
import { ListenerPanel } from './components/ListenerPanel'
import { AddPanel } from './components/AddPanel'
import { LibraryPanel, type ImportReport } from './components/LibraryPanel'
import { RoomView } from './components/RoomView'
import { SpeakerPanel } from './components/SpeakerPanel'
import { StagePanel } from './components/StagePanel'
import { VenuePanel } from './components/VenuePanel'
import { Toolbar } from './components/Toolbar'
import { placingAction, samePlacing, type Placing } from './components/placing'
import type { Point } from './acoustics/geometry'

/** The 3D view loads only when it is first opened, so the 2D plan starts quickly. */
const Room3D = lazy(() => import('./components/Room3D'))

/** The checked library in data/speakers.json, loaded when the app starts. */
const startingModels = validateLibrary(realLibrary).models

function App() {
  const [state, dispatch] = useReducer(roomReducer, initialState)
  const [models, setModels] = useState<SpeakerModel[]>(startingModels)
  const [selectedModelId, setSelectedModelId] = useState<string | null>(startingModels[0]?.id ?? null)
  const [showSoundMap, setShowSoundMap] = useState(true)
  const [view, setView] = useState<'2d' | '3d'>('2d')
  const [report, setReport] = useState<ImportReport | null>(null)
  // A menu choice waiting for a click on the plan to say where it goes.
  const [placing, setPlacing] = useState<Placing | null>(null)

  // Delete or Backspace removes the selected speaker or listener, wherever the focus is,
  // unless the user is typing in a box.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setPlacing(null)
        return
      }
      if (e.key !== 'Delete' && e.key !== 'Backspace') return
      const target = e.target as HTMLElement | null
      if (target?.closest('input, textarea, select, [contenteditable="true"]')) return
      if (e.defaultPrevented) return
      e.preventDefault()
      dispatch({ type: 'removeSelected' })
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const selectedModel = models.find((m) => m.id === selectedModelId)

  // In the 2D plan a menu choice waits for a click on the room; pressing it again cancels.
  // The 3D view has no click-to-place, so it adds the item in its usual spot straight away.
  function choose(p: Placing) {
    if (view === '3d') {
      const action = placingAction(p, selectedModel)
      if (action) dispatch(action)
      return
    }
    setPlacing((current) => (samePlacing(current, p) ? null : p))
  }

  function place(at: Point) {
    if (!placing) return
    const action = placingAction(placing, selectedModel, at)
    if (action) dispatch(action)
    setPlacing(null)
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
      <Toolbar
        room={state.room}
        dispatch={dispatch}
        placing={placing}
        onChoose={choose}
        canAdd={Boolean(selectedModel)}
        showSoundMap={showSoundMap}
        onToggleSoundMap={() => setShowSoundMap((on) => !on)}
        view={view}
        onViewChange={(v) => {
          setPlacing(null)
          setView(v)
        }}
      />
      {state.error && (
        <p className="error" role="alert">
          {state.error}
        </p>
      )}
      <main className="layout">
        <div className="left-column">
          <VenuePanel room={state.room} dispatch={dispatch} />
          <LibraryPanel
            models={models}
            selectedModelId={selectedModelId}
            onSelectModel={setSelectedModelId}
            onImportFile={importFile}
            report={report}
            onDismissReport={() => setReport(null)}
          />
          <SpeakerPanel state={state} dispatch={dispatch} models={models} />
          <StagePanel room={state.room} dispatch={dispatch} />
        </div>
        {view === '2d' ? (
          <RoomView
            state={state}
            dispatch={dispatch}
            models={models}
            showSoundMap={showSoundMap}
            placing={placing}
            onPlace={place}
            onCancelPlace={() => setPlacing(null)}
          />
        ) : (
          <Suspense fallback={<section className="room-panel">Loading the 3D view…</section>}>
            <Room3D state={state} dispatch={dispatch} models={models} showSoundMap={showSoundMap} />
          </Suspense>
        )}
        <div className="right-column">
          <AddPanel
            state={state}
            dispatch={dispatch}
            models={models}
            placing={placing}
            onChoose={choose}
            canAddFlown={Boolean(selectedModel)}
          />
          <ListenerPanel state={state} dispatch={dispatch} models={models} />
        </div>
      </main>
    </>
  )
}

export default App
