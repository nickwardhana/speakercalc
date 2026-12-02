import { useState, type KeyboardEvent } from 'react'

interface Props {
  label: string
  value: number
  /** Decimal places shown when not editing. */
  decimals: number
  step?: number
  unit?: string
  onCommit: (value: number) => void
}

/**
 * A number input that applies its value when you leave the field or
 * press Enter, not on every keystroke. Typing "1" on the way to "15"
 * should not count as a 1 m room. Escape abandons the edit.
 */
export function NumberField({ label, value, decimals, step, unit, onCommit }: Props) {
  const [draft, setDraft] = useState<string | null>(null)

  function commit() {
    if (draft !== null && draft.trim() !== '') {
      onCommit(Number(draft))
    }
    setDraft(null)
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter') e.currentTarget.blur()
    if (e.key === 'Escape') {
      setDraft(null)
      e.currentTarget.blur()
    }
  }

  return (
    <label className="field">
      <span>
        {label}
        {unit ? ` (${unit})` : ''}
      </span>
      <input
        type="number"
        inputMode="decimal"
        step={step}
        value={draft ?? value.toFixed(decimals)}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={onKeyDown}
      />
    </label>
  )
}
