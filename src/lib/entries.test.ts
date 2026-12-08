import { describe, expect, it } from 'vitest'
import type { DailyRecord } from '../types/record'
import { activityEntriesFor, activityEntryPatch, foodEntriesFor, foodEntryPatch, recentActivityEntriesFor, recentFoodEntriesFor, removeEntryById, restoreEntryAt, trainingBreakdown } from './entries'

const legacy: DailyRecord = { id: '1', date: '2026-09-23', foodCalories: 2100, proteinGrams: 150, exerciseCalories: 350, createdAt: 'now', updatedAt: 'now' }

describe('entry migration and totals', () => {
  it('exposes legacy totals as editable entries', () => {
    expect(foodEntriesFor(legacy)).toEqual([{ id: 'legacy-food', name: '历史膳食记录', calories: 2100, proteinGrams: 150 }])
    expect(activityEntriesFor(legacy)).toEqual([{ id: 'legacy-activity', name: '历史运动记录', calories: 350 }])
  })
  it('keeps compatibility totals in sync with item lists', () => {
    expect(foodEntryPatch([{ id: 'a', name: '午餐', calories: 800.5, proteinGrams: 50.25 }, { id: 'b', name: '加餐', calories: 200.25, proteinGrams: 10.5 }])).toMatchObject({ foodCalories: 1000.75, proteinGrams: 60.75 })
    expect(activityEntryPatch([{ id: 'a', name: '力量训练', calories: 300.5 }])).toMatchObject({ exerciseCalories: 300.5 })
  })
  it('sums only recorded meal macros and retains the difference between blank and zero', () => {
    const [old] = foodEntriesFor(legacy)
    expect(foodEntryPatch([old]).carbGrams).toBeUndefined()
    expect(foodEntryPatch([old, { id: 'a', name: '午餐', calories: 450, carbGrams: 40.25, fatGrams: 0 }])).toMatchObject({ carbGrams: 40.25, fatGrams: 0 })
    const [previous] = foodEntriesFor({ ...legacy, carbGrams: 65.5, fatGrams: 12.5 })
    expect(foodEntryPatch([previous, { id: 'a', name: '午餐', calories: 450, carbGrams: 24.5, fatGrams: 8 }])).toMatchObject({ carbGrams: 90, fatGrams: 20.5 })
    expect(foodEntryPatch([]).fatGrams).toBeUndefined()
  })
  it('keeps aerobic, anaerobic and older unclassified exercise distinct', () => {
    expect(trainingBreakdown({...legacy,activityEntries:[{id:'a',name:'跑步',calories:180,trainingType:'aerobic'},{id:'b',name:'力量',calories:220,trainingType:'anaerobic'},{id:'c',name:'旧记录',calories:90}]})).toEqual({aerobic:180,anaerobic:220,unclassified:90})
    expect(trainingBreakdown(legacy)).toEqual({aerobic:0,anaerobic:0,unclassified:350})
  })
  it('returns the latest named entries without duplicate names or legacy totals', () => {
    const records:DailyRecord[]=[
      { ...legacy, id:'old', date:'2026-09-20', foodEntries:[{id:'1',name:'鸡胸肉',calories:300,proteinGrams:45},{id:'2',name:'燕麦',calories:250}],activityEntries:[{id:'3',name:'跑步',calories:280}] },
      { ...legacy, id:'new', date:'2026-09-24', foodEntries:[{id:'4',name:'鸡胸肉',calories:320,proteinGrams:48},{id:'5',name:'快速记录',calories:100}],activityEntries:[{id:'6',name:'跑步',calories:300},{id:'7',name:'力量训练',calories:240}] },
    ]
    expect(recentFoodEntriesFor(records)).toEqual([{id:'4',name:'鸡胸肉',calories:320,proteinGrams:48},{id:'2',name:'燕麦',calories:250}])
    expect(recentActivityEntriesFor(records)).toEqual([{id:'7',name:'力量训练',calories:240},{id:'6',name:'跑步',calories:300}])
  })
  it('limits recent entries', () => {
    const record:DailyRecord={...legacy,foodEntries:Array.from({length:6},(_,index)=>({id:String(index),name:`食物${index}`,calories:100+index}))}
    expect(recentFoodEntriesFor([record],3).map(item=>item.name)).toEqual(['食物5','食物4','食物3'])
  })
  it('restores a deleted entry to its original position without duplicating it', () => {
    const entries=[{id:'a',name:'早餐',calories:400},{id:'b',name:'午餐',calories:700},{id:'c',name:'晚餐',calories:600}]
    const removed=removeEntryById(entries,'b')
    expect(removed.entries.map(item=>item.id)).toEqual(['a','c'])
    expect(removed.removed).toMatchObject({entry:{id:'b'},index:1})
    const restored=restoreEntryAt(removed.entries,removed.removed!.entry,removed.removed!.index)
    expect(restored.map(item=>item.id)).toEqual(['a','b','c'])
    expect(restoreEntryAt(restored,removed.removed!.entry,1)).toBe(restored)
  })
})
