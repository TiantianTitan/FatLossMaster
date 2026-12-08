import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import endpoint from '../../api/meal-estimate'
import { MAX_MEAL_PHOTO_BYTES, parseMealEstimate } from './mealEstimate'

const code = 'a'.repeat(32)
const api = 'https://openrouter.ai/api/v1'
const origin = 'https://fatloss.example'
const jpeg = Uint8Array.of(0xff, 0xd8, 0xff, 0xd9)
const plate = { foods: [' 米饭 ', '西红柿炒蛋'], calories: 610.36, proteinGrams: 28.5, carbGrams: 63.2, fatGrams: 0 }
const account = (remaining = 12) => Response.json({ data: { is_free_tier: true, free_model_daily_requests: { remaining } } })
const completion = (data: unknown, cost?: number) => Response.json({ usage: { cost }, choices: [{ message: { content: JSON.stringify(data) } }] })

const photoRequest = (overrides: HeadersInit = {}, photo = jpeg) => new Request(`${origin}/api/meal-estimate`, {
  method: 'POST', body: new Uint8Array(photo), headers: { Origin: origin, Authorization: `Bearer ${code}`, 'Content-Type': 'image/jpeg', ...overrides },
})

describe('meal photo API', () => {
  const upstream = vi.fn<typeof fetch>()

  beforeEach(() => {
    upstream.mockReset()
    vi.stubGlobal('fetch', upstream)
    vi.stubEnv('VERCEL', '1')
    vi.stubEnv('VITE_FATLOSS_PHOTO_HOBBY_ENABLED', '1')
    vi.stubEnv('FATLOSS_OPENROUTER_API_KEY', 'fake-test-key')
    vi.stubEnv('FATLOSS_PHOTO_ACCESS_CODE', code)
  })

  afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
  })

  it.each(['VERCEL', 'VITE_FATLOSS_PHOTO_HOBBY_ENABLED', 'FATLOSS_OPENROUTER_API_KEY', 'FATLOSS_PHOTO_ACCESS_CODE'])(
    'does not contact the provider without %s', async variable => {
      vi.stubEnv(variable, '')
      expect((await endpoint.fetch(photoRequest())).status).toBe(503)
      expect(upstream).not.toHaveBeenCalled()
    },
  )

  it('only accepts an authenticated, same-origin POST with a bounded JPEG', async () => {
    expect((await endpoint.fetch(new Request(`${origin}/api/meal-estimate`))).status).toBe(405)
    expect((await endpoint.fetch(photoRequest({ Authorization: `Bearer ${'b'.repeat(32)}` }))).status).toBe(401)
    expect((await endpoint.fetch(photoRequest({ Origin: 'https://another.example' }))).status).toBe(403)
    expect((await endpoint.fetch(photoRequest({ 'Content-Type': 'image/png' }))).status).toBe(415)
    expect((await endpoint.fetch(photoRequest({}, Uint8Array.of(1, 2, 3, 4)))).status).toBe(400)
    expect((await endpoint.fetch(photoRequest({ 'Content-Length': String(MAX_MEAL_PHOTO_BYTES + 1) }))).status).toBe(413)
    expect((await endpoint.fetch(photoRequest({}, new Uint8Array(MAX_MEAL_PHOTO_BYTES + 1)))).status).toBe(413)
    expect(upstream).not.toHaveBeenCalled()
  })

  it.each([
    [{ is_free_tier: false, free_model_daily_requests: { remaining: 12 } }, 503],
    [{ is_free_tier: true }, 503],
    [{ is_free_tier: true, free_model_daily_requests: { remaining: '12' } }, 503],
    [{ is_free_tier: true, free_model_daily_requests: { remaining: 0 } }, 429],
  ])('blocks image forwarding when free access is not confirmed or exhausted', async (data, status) => {
    upstream.mockResolvedValueOnce(Response.json({ data }))
    expect((await endpoint.fetch(photoRequest())).status).toBe(status)
    expect(upstream).toHaveBeenCalledExactlyOnceWith(`${api}/key`, expect.objectContaining({ redirect: 'error' }))
  })

  it('sends one zero-price inference request and returns only the validated text estimate', async () => {
    upstream.mockResolvedValueOnce(account()).mockResolvedValueOnce(completion(plate, 0))
    const response = await endpoint.fetch(photoRequest())
    expect(response.status).toBe(200)
    expect(response.headers.get('Cache-Control')).toBe('no-store')
    expect(await response.json()).toEqual({ ...plate, foods: ['米饭', '西红柿炒蛋'] })
    expect(upstream).toHaveBeenCalledTimes(2)
    const [[keyUrl, keyRequest], [modelUrl, modelRequest]] = upstream.mock.calls
    expect(keyUrl).toBe(`${api}/key`)
    expect(keyRequest?.body).toBeUndefined()
    expect(modelUrl).toBe(`${api}/chat/completions`)
    expect(modelRequest).toMatchObject({ method: 'POST', redirect: 'error' })
    const body = JSON.parse(String(modelRequest?.body))
    expect(body).toMatchObject({
      model: 'openrouter/free', provider: { max_price: { prompt: 0, completion: 0, image: 0, request: 0 }, allow_fallbacks: false, require_parameters: true, data_collection: 'deny' },
      usage: { include: true },
      messages: [{ role: 'user', content: [{ type: 'text' }, { type: 'image_url', image_url: { url: 'data:image/jpeg;base64,/9j/2Q==' } }] }],
    })
    expect(body).not.toHaveProperty('models')
    expect(body).not.toHaveProperty('tools')
  })

  it.each([undefined, 0.001])('refuses estimates without a verified zero charge', async cost => {
    upstream.mockResolvedValueOnce(account()).mockResolvedValueOnce(completion(plate, cost))
    expect((await endpoint.fetch(photoRequest())).status).toBe(503)
    expect(upstream).toHaveBeenCalledTimes(2)
  })

  it.each([402, 429])('handles provider status %s without retrying', async status => {
    upstream.mockResolvedValueOnce(account()).mockResolvedValueOnce(new Response(null, { status }))
    expect((await endpoint.fetch(photoRequest())).status).toBe(status)
    expect(upstream).toHaveBeenCalledTimes(2)
  })

  it('does not use a result without identified food', async () => {
    upstream.mockResolvedValueOnce(account()).mockResolvedValueOnce(completion({ ...plate, foods: [] }, 0))
    expect((await endpoint.fetch(photoRequest())).status).toBe(422)
  })
})

describe('meal estimate schema', () => {
  it('requires all four numbers, accepts zero macros and normalizes decimal places', () => {
    expect(parseMealEstimate({ ...plate, calories: 610.364 })).toEqual({ ...plate, foods: ['米饭', '西红柿炒蛋'] })
    for (const invalid of [
      { foods: [' '] }, { calories: 0 }, { proteinGrams: -1 }, { carbGrams: '63.2' },
      { fatGrams: undefined }, { fatGrams: 5000 }, { proteinGrams: Infinity },
    ]) expect(parseMealEstimate({ ...plate, ...invalid })).toBeUndefined()
  })
})
