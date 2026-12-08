import { useRef, useState, type FormEvent } from 'react'
import { todayKey } from '../../lib/date'
import { parseArithmeticExpression } from '../../lib/numbers'
import type { DailyRecord } from '../../types/record'
import { ExpressionInput } from '../ui/ExpressionInput'
import { Modal } from '../ui/Modal'

type WeightEditorProps = {
  initialDate: string
  records: DailyRecord[]
  onSave: (date: string, weightKg: number) => Promise<void>
  onClose: () => void
}

export function WeightEditor({ initialDate, records, onSave, onClose }: WeightEditorProps) {
  const weightAt = (day: string) => records.find(record => record.date === day)?.weightKg?.toString() ?? ''
  const dateInput = useRef<HTMLInputElement>(null)
  const [date, setDate] = useState(initialDate)
  const [raw, setRaw] = useState(() => weightAt(initialDate))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const selectDate = (nextDate: string) => {
    setDate(nextDate)
    setRaw(weightAt(nextDate))
    setError('')
  }

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (saving) return

    if (!dateInput.current?.validity.valid || date > todayKey()) {
      setError('请选择今天或更早的日期')
      return
    }
    const weightKg = parseArithmeticExpression(raw)
    if (weightKg == null || weightKg < 10 || weightKg > 500) {
      setError('请输入 10–500 kg 的体重')
      return
    }

    setSaving(true)
    setError('')
    try {
      await onSave(date, weightKg)
    } catch {
      setError('保存失败，请重试')
      setSaving(false)
    }
  }

  return <Modal title="记录体重" onClose={onClose} dismissible={!saving}>
    <form className="entry-form weight-editor" onSubmit={submit} noValidate aria-busy={saving}>
      <fieldset className="weight-editor-fields" disabled={saving}>
        <label>
          <span>日期</span>
          <input ref={dateInput} type="date" className="weight-date-input" value={date} min="0001-01-01" max={todayKey()} required onChange={event => selectDate(event.target.value)}/>
        </label>
        <label>
          <span>体重</span>
          <ExpressionInput raw={raw} onRawChange={value => { setRaw(value); setError('') }} unit="kg" label="体重" placeholder="例如 72,5" required/>
        </label>
      </fieldset>
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="body-editor-actions">
        <button type="submit" className="primary-button" disabled={saving}>{saving ? '保存中…' : '保存体重'}</button>
      </div>
    </form>
  </Modal>
}
