import { useReducer } from 'react'
import { initialState, roomReducer } from './room/room'
import { RoomView } from './components/RoomView'
import { SpeakerPanel } from './components/SpeakerPanel'
import { Toolbar } from './components/Toolbar'

function App() {
  const [state, dispatch] = useReducer(roomReducer, initialState)

  return (
    <>
      <Toolbar room={state.room} dispatch={dispatch} />
      {state.error && (
        <p className="error" role="alert">
          {state.error}
        </p>
      )}
      <main className="layout">
        <SpeakerPanel state={state} dispatch={dispatch} />
        <RoomView state={state} dispatch={dispatch} />
      </main>
    </>
  )
}

export default App
