import { Pencil, Plus, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { ActivityEntry, FoodEntry } from '../../types/record'
import { Modal } from '../ui/Modal'
import { parseArithmeticExpression } from '../../lib/numbers'
import { foodMacros, MAX_FOOD_CALORIES, validNutritionAmount, type FoodMacro } from '../../lib/nutrition'
import type { MealEstimate } from '../../lib/mealEstimate'
import { removeEntryById, restoreEntryAt, trainingTypeLabel } from '../../lib/entries'
import { UndoToast } from '../ui/UndoToast'
import { ExpressionInput } from '../ui/ExpressionInput'
import { MealPhotoEstimate } from './MealPhotoEstimate'

export type EntryKind = 'food' | 'activity'
export type Entry = FoodEntry | ActivityEntry

const macroText = (entry: FoodEntry) => foodMacros.flatMap(({ key, label }) => {
  const amount = entry[key]
  return amount == null ? [] : [`${label} ${amount.toLocaleString()} g`]
}).join(' · ')

export function EntrySection({ kind, entries, recentEntries=[], onChange }: { kind: EntryKind; entries: Entry[]; recentEntries?:Entry[]; onChange: (entries: Entry[]) => Promise<boolean> }) {
  const [editing, setEditing] = useState<Entry | null | undefined>(undefined)
  const [editorVersion, setEditorVersion] = useState(0)
  const [changeError,setChangeError]=useState(''),[deleted,setDeleted]=useState<{entry:Entry;index:number}|null>(null),[undoing,setUndoing]=useState(false),[removingId,setRemovingId]=useState<string>()
  const sectionRef=useRef<HTMLElement>(null),restoreAfterSave=useRef(false)
  const undoTimer=useRef<number>(undefined)
  const isFood = kind === 'food'
  useEffect(()=>{if(editing!==undefined||!restoreAfterSave.current)return;restoreAfterSave.current=false;let timer=0;const frame=requestAnimationFrame(()=>{timer=window.setTimeout(()=>sectionRef.current?.closest<HTMLElement>('.record-anchor')?.scrollIntoView({block:'start',behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'}),320)});return()=>{cancelAnimationFrame(frame);window.clearTimeout(timer)}},[editing])
  useEffect(()=>()=>window.clearTimeout(undoTimer.current),[])
  const save = async(entry: Entry) => {
    const wasAdding=editing===null
    const next = editing ? entries.map(item => item.id === editing.id ? entry : item) : [...entries, entry]
    const saved=await onChange(next);if(saved){setChangeError('');restoreAfterSave.current=wasAdding;setEditing(undefined)}return saved
  }
  const saveAndContinue = async(entry: Entry) => { const saved=await onChange([...entries, entry]);if(saved){setChangeError('');setEditorVersion(version => version + 1)}return saved }
  const remove=async(entry:Entry)=>{const result=removeEntryById(entries,entry.id);if(!result.removed)return;setRemovingId(entry.id);const saved=await onChange(result.entries);setRemovingId(undefined);if(!saved){setChangeError('删除失败，请重试');return}setChangeError('');setDeleted(result.removed);window.clearTimeout(undoTimer.current);undoTimer.current=window.setTimeout(()=>setDeleted(null),5000)}
  const undoDelete=async()=>{if(!deleted||undoing)return;window.clearTimeout(undoTimer.current);setUndoing(true);const saved=await onChange(restoreEntryAt(entries,deleted.entry,deleted.index));setUndoing(false);if(saved){setDeleted(null);setChangeError('')}else{setChangeError('恢复失败，请重试');undoTimer.current=window.setTimeout(()=>setDeleted(null),5000)}}
  return <section ref={sectionRef} className="form-section entry-section">
    <div className="form-title-row"><h2>{isFood ? '膳食记录' : '运动记录'}</h2><button onClick={() => setEditing(null)}><Plus size={15}/>{isFood ? '添加膳食' : '添加运动'}</button></div>
    <div className="entry-card">
      {entries.length === 0 ? <button className="entry-empty" onClick={() => setEditing(null)}><Plus size={20}/><span>{isFood ? '添加今天吃过的食物或餐点' : '添加健身、跑步等额外消耗'}</span></button> : entries.map(entry => {
        const nutrients = isFood ? macroText(entry as FoodEntry) : ''
        return <div className="entry-row" key={entry.id}>
          <div><strong>{entry.name}</strong><span>{!isFood && `${trainingTypeLabel((entry as ActivityEntry).trainingType)} · `}{entry.calories.toLocaleString()} kcal</span>{nutrients && <span className="entry-macros">{nutrients}</span>}</div>
          <button disabled={removingId!=null} onClick={() => setEditing(entry)} aria-label={`修改${entry.name}`}><Pencil size={16}/></button>
          <button disabled={removingId!=null} className="entry-delete" onClick={() => remove(entry)} aria-label={`删除${entry.name}`}><Trash2 size={16}/></button>
        </div>
      })}
    </div>
    {changeError&&<p className="form-error" role="alert">{changeError}</p>}
    {editing !== undefined && <EntryEditor
      key={editorVersion}
      kind={kind}
      entry={editing}
      recentEntries={recentEntries}
      onSave={save}
      onSaveAndContinue={editing ? undefined : saveAndContinue}
      onClose={() => setEditing(undefined)}
    />}
    {deleted&&<UndoToast message={`已删除“${deleted.entry.name}”`} onUndo={undoDelete} undoing={undoing}/>}
  </section>
}

type SaveEntry = (entry: Entry) => boolean | void | Promise<boolean | void>

const macroDraft = (entry?: FoodEntry | MealEstimate) => ({
  proteinGrams: entry?.proteinGrams?.toString() ?? '',
  carbGrams: entry?.carbGrams?.toString() ?? '',
  fatGrams: entry?.fatGrams?.toString() ?? '',
})

export function EntryEditor({ kind, entry, recentEntries = [], onSave, onSaveAndContinue, onClose }: {
  kind: EntryKind
  entry: Entry | null
  recentEntries?: Entry[]
  onSave: SaveEntry
  onSaveAndContinue?: SaveEntry
  onClose: () => void
}) {
  const isFood = kind === 'food'
  const food = isFood && entry ? entry as FoodEntry : undefined
  const photoEnabled = isFood && !entry && import.meta.env.VITE_FATLOSS_PHOTO_HOBBY_ENABLED === '1'
  const [name, setName] = useState(entry?.name ?? '')
  const [calories, setCalories] = useState(entry?.calories.toString() ?? '')
  const [macros, setMacros] = useState(() => macroDraft(food))
  const [showExtraMacros, setShowExtraMacros] = useState(food?.carbGrams != null || food?.fatGrams != null)
  const [trainingType, setTrainingType] = useState<ActivityEntry['trainingType']>(entry && 'trainingType' in entry ? entry.trainingType : undefined)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [analyzing, setAnalyzing] = useState(false)
  const busy = saving || analyzing

  const applyPreset = (item: Entry) => {
    setName(item.name)
    setCalories(item.calories.toString())
    if (isFood) {
      const recent = item as FoodEntry
      setMacros(macroDraft(recent))
      setShowExtraMacros(recent.carbGrams != null || recent.fatGrams != null)
    } else {
      setTrainingType((item as ActivityEntry).trainingType)
    }
    setError('')
  }

  const applyEstimate = (estimate: MealEstimate) => {
    setName(estimate.foods.join('、'))
    setCalories(estimate.calories.toString())
    setMacros(macroDraft(estimate))
    setShowExtraMacros(true)
    setError('')
  }

  const run = async (action: SaveEntry) => {
    if (busy) return
    if (!isFood && !trainingType) { setError('请选择有氧或无氧'); return }
    const value = parseArithmeticExpression(calories)
    if (!validNutritionAmount(value, isFood ? MAX_FOOD_CALORIES : 10_000) || value === 0) {
      setError('请输入有效的热量')
      return
    }
    const base = { id: entry?.id ?? crypto.randomUUID(), name: name.trim() || (isFood ? '快速记录' : '运动记录'), calories: value }
    let next: Entry
    if (isFood) {
      const amounts: Partial<Record<FoodMacro, number>> = {}
      for (const { key, label, max } of foodMacros) {
        if (!macros[key].trim()) continue
        const amount = parseArithmeticExpression(macros[key])
        if (!validNutritionAmount(amount, max)) { setError(`请输入有效的${label}`); return }
        amounts[key] = amount
      }
      next = { ...base, ...amounts }
    } else {
      next = { ...base, trainingType, ...(entry && 'includedInSteps' in entry ? { includedInSteps: entry.includedInSteps } : {}) }
    }

    setSaving(true)
    setError('')
    try {
      if (await action(next) === false) setError('保存失败，请重试')
    } catch { setError('保存失败，请重试') }
    finally { setSaving(false) }
  }

  const calorieLabel = isFood ? '膳食热量' : '运动消耗'
  const submit = (event: React.FormEvent) => { event.preventDefault(); void run(onSave) }
  return <Modal title={`${entry ? '修改' : '添加'}${isFood ? '膳食' : '运动'}`} onClose={onClose} dismissible={!saving}>
    <form className="entry-form" onSubmit={submit}>
      {photoEnabled && <MealPhotoEstimate analyzing={analyzing} disabled={saving} onAnalyzingChange={setAnalyzing} onEstimate={applyEstimate}/>}
      <fieldset className="entry-fields" disabled={busy}>
        {!entry && recentEntries.length > 0 && <div className="recent-entry-presets">
          <span>最近使用</span>
          <div>{recentEntries.map(item => <button type="button" key={`${item.name}-${item.calories}`} onClick={() => applyPreset(item)}>
            <strong>{item.name}</strong>
            <small>{!isFood && `${trainingTypeLabel((item as ActivityEntry).trainingType)} · `}{item.calories.toLocaleString()} kcal{'proteinGrams' in item && item.proteinGrams != null ? ` · ${item.proteinGrams.toLocaleString()} g` : ''}</small>
          </button>)}</div>
        </div>}
        <label><span>名称 <small>可选</small></span><input placeholder={isFood ? '例如：鸡胸肉午餐' : '例如：力量训练'} value={name} onChange={event => setName(event.target.value)}/></label>
        {!isFood && <fieldset className="training-type-picker"><legend>运动类型</legend><div>{(['aerobic', 'anaerobic'] as const).map(type => <button type="button" key={type} className={trainingType === type ? 'selected' : ''} aria-pressed={trainingType === type} onClick={() => { setTrainingType(type); setError('') }}>{trainingTypeLabel(type)}</button>)}</div></fieldset>}
        <label><span>{calorieLabel}</span><ExpressionInput raw={calories} onRawChange={raw => { setCalories(raw); setError('') }} autoFocus={!photoEnabled} unit="kcal" label={calorieLabel} placeholder={isFood ? '如 450×80÷100' : '如 300+120'}/></label>
        {isFood && foodMacros.filter(({ key }) => key === 'proteinGrams' || showExtraMacros).map(({ key, label }) => <label key={key}>
          <span>{label}</span>
          <ExpressionInput raw={macros[key]} onRawChange={raw => { setMacros(previous => ({ ...previous, [key]: raw })); setError('') }} unit="g" label={label} placeholder="可选"/>
        </label>)}
        {isFood && !showExtraMacros && <button type="button" className="entry-extra-macros" onClick={() => setShowExtraMacros(true)}><Plus size={15} aria-hidden="true"/>碳水与脂肪</button>}
      </fieldset>
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="entry-form-actions">
        {onSaveAndContinue && <button className="secondary-button" type="button" disabled={busy} onClick={() => void run(onSaveAndContinue)}>保存并继续添加</button>}
        <button className="primary-button" type="submit" disabled={busy}>{saving ? '保存中…' : entry ? '保存修改' : '完成'}</button>
      </div>
    </form>
  </Modal>
}
