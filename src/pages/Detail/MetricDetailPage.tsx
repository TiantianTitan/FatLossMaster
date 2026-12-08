import { ArrowLeft, Dumbbell, Flame, Footprints, Gauge, Moon, Pencil, Ruler, Utensils } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import type { BodyProfile, DailyRecord, DetailMetric, RecordSection } from '../../types/record'
import { activityLevels, calculateBMI, calculateCalorieDeficit, getDailyActivityCalories, getExerciseCalories, getFoodCalories, getProteinGrams } from '../../lib/calculations'
import { activityEntriesFor, foodEntriesFor, trainingBreakdown } from '../../lib/entries'
import { fullDisplayDate, relativeDateTitle } from '../../lib/date'
import { BodyEditor } from '../../components/forms/BodyEditor'
import { WeightEditor } from '../../components/forms/WeightEditor'
import { Toast } from '../../components/ui/Toast'
import { TrainingCalendar } from './TrainingCalendar'

type DetailMeta = { title:string; eyebrow:string; unit:string; icon:LucideIcon; section:RecordSection }

const detailMeta:Record<DetailMetric,DetailMeta> = {
  deficit:{ title:'热量缺口', eyebrow:'今日结果', unit:'kcal', icon:Flame, section:'summary' },
  protein:{ title:'蛋白质', eyebrow:'今日摄入', unit:'g', icon:Utensils, section:'food' },
  weight:{ title:'体重', eyebrow:'身体数据', unit:'kg', icon:Ruler, section:'summary' },
  exercise:{ title:'运动', eyebrow:'额外消耗', unit:'kcal', icon:Dumbbell, section:'activity' },
  sleep:{ title:'睡眠', eyebrow:'昨晚记录', unit:'h', icon:Moon, section:'sleep' },
  steps:{ title:'步数', eyebrow:'今日活动', unit:'步', icon:Footprints, section:'steps' },
  daily:{ title:'日常消耗', eyebrow:'活动档位', unit:'kcal', icon:Gauge, section:'daily' },
}

const metricValue = (metric:DetailMetric, record:DailyRecord, historical=false) => {
  if(metric==='deficit') return calculateCalorieDeficit(record)
  if(metric==='protein') return getProteinGrams(record)
  if(metric==='weight') return record.weightKg
  if(metric==='exercise') return getExerciseCalories(record) ?? (historical ? 0 : undefined)
  if(metric==='sleep') return record.sleepHours
  if(metric==='steps') return record.stepCount
  return getDailyActivityCalories(record)
}

const numberText = (value:number) => value.toLocaleString(undefined,{maximumFractionDigits:2})
const displayValue = (metric:DetailMetric,value:number) => metric==='deficit'
  ? `${value>=0?'缺口':'盈余'} ${numberText(Math.abs(value))}`
  : numberText(value)

function Sparkline({items,metric,unit}:{items:Array<{date:string;value:number}>;metric:DetailMetric;unit:string}) {
  const [selectedDate,setSelectedDate]=useState(items.at(-1)?.date)
  if(items.length<2)return <div className="detail-chart-empty"><span/>再记录 {2-items.length} 条即可查看趋势</div>
  const values=items.map(item=>item.value),min=Math.min(...values),max=Math.max(...values),range=max-min||1
  const points=items.map((item,index)=>({item,x:8+index*(304/(items.length-1)),y:82-((item.value-min)/range)*68}))
  const selected=items.find(item=>item.date===selectedDate)??items.at(-1)!
  const select=(date:string)=>setSelectedDate(date)
  return <div className="detail-interactive-chart"><div className="detail-node-info" aria-live="polite"><span>{relativeDateTitle(selected.date)}</span><strong>{displayValue(metric,selected.value)} <small>{metric==='deficit'?'kcal':unit}</small></strong></div><svg className="detail-sparkline" viewBox="0 0 320 96" role="img" aria-label="近期趋势"><polyline points={points.map(point=>`${point.x},${point.y}`).join(' ')}/>{points.map(({item,x,y})=><g key={item.date} className={item.date===selected.date?'selected':''}><circle className="detail-visible-dot" cx={x} cy={y} r="4"/><circle className="detail-hit-dot" cx={x} cy={y} r="14" role="button" tabIndex={0} aria-label={`${relativeDateTitle(item.date)}，${displayValue(metric,item.value)} ${metric==='deficit'?'kcal':unit}`} onClick={()=>select(item.date)} onKeyDown={event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();select(item.date)}}}/></g>)}</svg></div>
}

export function MetricDetailPage({ metric, record, records, bodyDefaults, proteinTargetGrams, onBack, onEdit, onUpdateBody, onUpdateWeight }: {
  metric: DetailMetric
  record: DailyRecord
  records: DailyRecord[]
  bodyDefaults: BodyProfile
  proteinTargetGrams?: number
  onBack: () => void
  onEdit: (section: RecordSection) => void
  onUpdateBody: (body: BodyProfile) => Promise<void>
  onUpdateWeight: (date: string, weightKg: number) => Promise<void>
}) {
  const [editingBody,setEditingBody]=useState(false)
  const [weightDate, setWeightDate] = useState<string>()
  const [savedWeightDate, setSavedWeightDate] = useState<string>()
  useEffect(() => {
    if (!savedWeightDate) return
    const timer = window.setTimeout(() => setSavedWeightDate(undefined), 1800)
    return () => window.clearTimeout(timer)
  }, [savedWeightDate])

  const isWeight = metric === 'weight'
  const today = record.date
  const meta=detailMeta[metric],Icon=meta.icon
  const current=isWeight?bodyDefaults.weightKg:metricValue(metric,record)
  const history = useMemo(() => records
    .filter(item => item.date <= today)
    .sort((a, b) => b.date.localeCompare(a.date))
    .map(item => ({ date: item.date, value: metricValue(metric, item, true) }))
    .filter((item): item is { date: string; value: number } => item.value != null)
    .slice(0, 8), [metric, records, today])
  const chartItems=[...history].reverse()
  const hasTrend=chartItems.length>=2
  const foodEntries=foodEntriesFor(record),activityEntries=activityEntriesFor(record)
  const training=trainingBreakdown(record)
  const protein=getProteinGrams(record),proteinPercent=proteinTargetGrams&&protein!=null?Math.round(protein/proteinTargetGrams*100):undefined
  const activityName=activityLevels.find(level=>level.id===(record.activityLevel??'sedentary'))?.name??'静坐办公'
  const facts = metric==='deficit' ? [
    ['摄入',getFoodCalories(record), 'kcal'],['静息',record.restingCalories,'kcal'],['日常',getDailyActivityCalories(record),'kcal'],['运动',getExerciseCalories(record),'kcal'],
  ] : metric==='protein' ? [
    ['每日目标',proteinTargetGrams,'g'],['完成度',proteinPercent==null?'—':`${proteinPercent}%`,''],['膳食记录',foodEntries.length,'项'],['今日摄入',getFoodCalories(record),'kcal'],
  ] : metric==='weight' ? [
    ['身高',bodyDefaults.heightCm,'cm'],['BMI',calculateBMI(bodyDefaults.weightKg,bodyDefaults.heightCm), ''],['腰围',bodyDefaults.waistCm,'cm'],
  ] : metric==='exercise' ? [
    ['有氧',training.aerobic,'kcal'],['无氧',training.anaerobic,'kcal'],['运动记录',activityEntries.length,'项'],...(training.unclassified>0?[['未分类',training.unclassified,'kcal']]:[]),
  ] : metric==='steps' ? [
    ['热量计算','不计入',''],
  ] : metric==='daily' ? [
    ['活动档位',activityName,''],['静息消耗',record.restingCalories,'kcal'],
  ] : []
  let heroLabel = meta.eyebrow
  if (metric === 'deficit' && current != null) heroLabel = current >= 0 ? '今日热量缺口' : '今日热量盈余'
  if (isWeight && history[0]) heroLabel = history[0].date === today ? '今日记录' : fullDisplayDate(history[0].date)

  const openWeight = (date: string) => {
    setSavedWeightDate(undefined)
    setWeightDate(date)
  }
  const saveWeight = async (date: string, weightKg: number) => {
    await onUpdateWeight(date, weightKg)
    setWeightDate(undefined)
    setSavedWeightDate(date)
  }

  return <main className="page metric-detail-page">
    <header className="detail-nav"><button type="button" onClick={onBack} aria-label="返回首页"><ArrowLeft size={22}/></button><span>{isWeight ? '体重记录' : '今日详情'}</span><i/></header>
    <section className={`detail-hero detail-${metric}`}><div className="detail-hero-icon"><Icon size={22}/></div><p>{heroLabel}</p><strong>{current==null?'—':metric==='deficit'?numberText(Math.abs(current)):numberText(current)} <small>{current!=null&&meta.unit}</small></strong><h1>{meta.title}</h1></section>
    {metric==='exercise'&&<TrainingCalendar records={records} todayRecord={record}/>}
    {facts.length>0&&<section className="detail-facts" aria-label="今日数据">{facts.map(([label,value,unit])=><div key={label}><span>{label}</span><strong>{typeof value==='number'?numberText(value):value??'—'} <small>{value!=null&&unit}</small></strong></div>)}</section>}
    {isWeight ? <div className="detail-weight-actions">
      <button type="button" className="detail-edit-button" onClick={() => openWeight(today)}><Pencil size={17} aria-hidden="true"/>记录体重</button>
      <button type="button" className="detail-profile-button" onClick={() => setEditingBody(true)}>编辑身体资料</button>
    </div> : <button type="button" className="detail-edit-button" onClick={() => onEdit(meta.section)}><Pencil size={17}/>编辑今日记录</button>}
    <section className={`detail-history-card ${hasTrend?'':'compact'}`}><div className="detail-section-head"><div><span>最近 {history.length} 条记录</span><h2>近期变化</h2></div><em>{hasTrend?meta.unit:`${history.length}/2`}</em></div><Sparkline items={chartItems} metric={metric} unit={meta.unit}/></section>
    <section className="detail-list">
      <div className="detail-section-head"><div><span>按日期</span><h2>记录</h2></div></div>
      {history.length === 0 ? <div className="detail-list-empty">暂无历史记录</div> : history.map(({ date, value }) => {
        const label = relativeDateTitle(date)
        const measurement = <strong>{displayValue(metric, value)} <small>{meta.unit}</small></strong>
        return isWeight ? <button type="button" className="detail-list-row detail-weight-row" key={date} onClick={() => openWeight(date)} aria-label={`修改${fullDisplayDate(date)}的体重，${numberText(value)} kg`}>
          <span>{label}</span>{measurement}<Pencil size={15} aria-hidden="true"/>
        </button> : <div className="detail-list-row" key={date}><span>{label}</span>{measurement}</div>
      })}
    </section>
    {editingBody&&<BodyEditor value={bodyDefaults} onClose={()=>setEditingBody(false)} onSave={async body=>{await onUpdateBody(body);setEditingBody(false)}}/>}
    {weightDate && <WeightEditor initialDate={weightDate} records={records} onSave={saveWeight} onClose={() => setWeightDate(undefined)}/>}
    {savedWeightDate && <Toast>{savedWeightDate === today ? '今日体重已保存' : `已保存${fullDisplayDate(savedWeightDate)}的体重`}</Toast>}
  </main>
}
