import type { FoodEntry } from '../types/record'
import { foodMacros, MAX_FOOD_CALORIES, validNutritionAmount, type FoodMacro } from './nutrition'

export const MAX_MEAL_PHOTO_BYTES = 1_000_000
export const MEAL_ESTIMATE_PATH = '/api/meal-estimate'
export const MEAL_PHOTO_ACCESS_CODE_PATTERN = /^[0-9a-f]{32}$/i

export type MealEstimate = Required<Pick<FoodEntry, 'calories' | FoodMacro>> & { foods: string[] }

export function parseMealEstimate(value: unknown): MealEstimate | undefined {
  if (value == null || typeof value !== 'object') return
  const { foods, calories, ...amounts } = value as Record<string, unknown>
  if (!Array.isArray(foods) || foods.length === 0 || foods.length > 8 ||
      !foods.every((food): food is string => typeof food === 'string' && food.trim().length > 0) ||
      !validNutritionAmount(calories, MAX_FOOD_CALORIES) || calories === 0) return

  const macros = {} as Record<FoodMacro, number>
  for (const { key, max } of foodMacros) {
    const amount = amounts[key]
    if (!validNutritionAmount(amount, max)) return
    macros[key] = Math.round(amount * 100) / 100
  }
  const roundedCalories = Math.round(calories * 100) / 100
  if (roundedCalories === 0) return
  return { foods: foods.map(food => food.trim().replace(/\s+/g, ' ').slice(0, 40)), calories: roundedCalories, ...macros }
}
