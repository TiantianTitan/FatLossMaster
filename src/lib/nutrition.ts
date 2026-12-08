export const MAX_FOOD_CALORIES = 20_000

export const foodMacros = [
  { key: 'proteinGrams', label: '蛋白质', max: 1_000 },
  { key: 'carbGrams', label: '碳水', max: 2_000 },
  { key: 'fatGrams', label: '脂肪', max: 2_000 },
] as const

export type FoodMacro = (typeof foodMacros)[number]['key']

export const validNutritionAmount = (value: unknown, max: number): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= max
