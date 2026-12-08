import { Camera, Check, LoaderCircle } from 'lucide-react'
import { useEffect, useId, useRef, useState, type ChangeEvent } from 'react'
import { MAX_MEAL_PHOTO_BYTES, MEAL_ESTIMATE_PATH, MEAL_PHOTO_ACCESS_CODE_PATTERN, parseMealEstimate, type MealEstimate } from '../../lib/mealEstimate'

const ACCESS_CODE_KEY = 'light-balance:meal-photo-code'
const MAX_SOURCE_BYTES = 24 * 1024 * 1024
const PHOTO_EDGE = 1_280

function readCode() {
  try { return localStorage.getItem(ACCESS_CODE_KEY) ?? '' } catch { return '' }
}

function rememberCode(code: string) {
  try {
    if (code) localStorage.setItem(ACCESS_CODE_KEY, code)
    else localStorage.removeItem(ACCESS_CODE_KEY)
  } catch { /* The code can still be used during this editing session. */ }
}

async function preparePhoto(file: File) {
  if (file.size > MAX_SOURCE_BYTES) throw new Error('照片太大，请选择较小的照片')
  const url = URL.createObjectURL(file)
  try {
    const image = new Image()
    image.src = url
    await image.decode()
    const scale = Math.min(1, PHOTO_EDGE / Math.max(image.naturalWidth, image.naturalHeight))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale))
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale))
    const drawing = canvas.getContext('2d', { alpha: false })
    if (!drawing) throw new Error('无法处理这张照片，请手动填写')
    drawing.drawImage(image, 0, 0, canvas.width, canvas.height)
    // Re-encode the pixels before upload so the original file and metadata stay on the device.
    const jpeg = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.78))
    if (jpeg?.type !== 'image/jpeg' || jpeg.size > MAX_MEAL_PHOTO_BYTES) throw new Error('无法压缩这张照片，请换一张')
    return jpeg
  } finally {
    URL.revokeObjectURL(url)
  }
}

type PhotoStatus = { kind: 'ready' | 'error' | 'paused'; text: string }

export function MealPhotoEstimate({ analyzing, disabled, onAnalyzingChange, onEstimate }: {
  analyzing: boolean
  disabled: boolean
  onAnalyzingChange: (value: boolean) => void
  onEstimate: (estimate: MealEstimate) => void
}) {
  const fileInput = useRef<HTMLInputElement>(null)
  const request = useRef<AbortController | null>(null)
  const disclosureId = useId()
  const [code, setCode] = useState(readCode)
  const [showCode, setShowCode] = useState(false)
  const [status, setStatus] = useState<PhotoStatus>()

  useEffect(() => () => {
    request.current?.abort()
    request.current = null
  }, [])

  const choosePhoto = () => {
    if (!MEAL_PHOTO_ACCESS_CODE_PATTERN.test(code.trim())) {
      if (showCode) setStatus({ kind: 'error', text: '请输入 32 位拍照口令' })
      setShowCode(true)
      return
    }
    fileInput.current?.click()
  }

  const cancel = () => {
    request.current?.abort()
    request.current = null
    onAnalyzingChange(false)
  }

  const submitPhoto = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    const accessCode = code.trim()
    if (!file || request.current || disabled || !MEAL_PHOTO_ACCESS_CODE_PATTERN.test(accessCode)) return

    const controller = new AbortController()
    request.current = controller
    setStatus(undefined)
    onAnalyzingChange(true)
    const timer = window.setTimeout(() => controller.abort(), 32_000)
    try {
      let jpeg: Blob
      try { jpeg = await preparePhoto(file) } catch {
        if (request.current === controller) setStatus({ kind: 'error', text: '无法读取这张照片，请换一张或手动填写' })
        return
      }
      if (request.current !== controller) return
      const response = await fetch(MEAL_ESTIMATE_PATH, {
        method: 'POST',
        headers: { Authorization: `Bearer ${accessCode}`, 'Content-Type': 'image/jpeg' },
        body: jpeg,
        cache: 'no-store',
        credentials: 'omit',
        signal: controller.signal,
      })
      if (request.current !== controller) return

      if (response.status === 401) {
        rememberCode('')
        setShowCode(true)
        setStatus({ kind: 'error', text: '拍照口令不正确，请核对后重试' })
        return
      }
      if (response.status === 429 || response.status === 402) {
        setStatus({ kind: 'paused', text: '免费识图额度暂不可用，请手动填写' })
        return
      }
      if (!response.ok && response.status !== 422) {
        setStatus({ kind: 'paused', text: '免费识图暂不可用，请手动填写' })
        return
      }
      const estimate = response.ok && response.headers.get('content-type')?.includes('application/json')
        ? parseMealEstimate(await response.json())
        : undefined
      if (request.current !== controller) return
      if (!estimate) {
        setStatus({ kind: 'error', text: '这张照片暂时无法估算，请换一张或手动填写' })
        return
      }
      rememberCode(accessCode)
      setShowCode(false)
      onEstimate(estimate)
      setStatus({ kind: 'ready', text: '已预填估值，请核对后保存' })
    } catch {
      if (request.current === controller) setStatus({ kind: 'error', text: '识图连接中断，请重试或手动填写' })
    } finally {
      window.clearTimeout(timer)
      if (request.current === controller) {
        request.current = null
        onAnalyzingChange(false)
      }
    }
  }

  return <div className="meal-photo">
    <div className="meal-photo-controls">
      <button type="button" className="meal-photo-button" aria-describedby={disclosureId} onClick={choosePhoto}
        disabled={disabled || analyzing || status?.kind === 'paused'}>
        {analyzing ? <LoaderCircle size={18} className="meal-photo-spinner" aria-hidden="true"/> : <Camera size={18} aria-hidden="true"/>}
        {analyzing ? '正在估算…' : '拍照估算'}
      </button>
      {analyzing && <button type="button" className="meal-photo-cancel" onClick={cancel}>取消</button>}
    </div>
    <input ref={fileInput} type="file" accept="image/*" aria-label="餐盘照片" hidden onChange={submitPhoto}/>
    {showCode && <label className="meal-photo-code">
      <span>拍照口令</span>
      <input type="password" autoComplete="off" autoCapitalize="none" spellCheck={false} value={code} disabled={analyzing || disabled}
        placeholder="粘贴口令" onChange={event => { setCode(event.target.value); setStatus(undefined) }}
        onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); choosePhoto() } }}/>
    </label>}
    <p id={disclosureId} className="meal-photo-note">照片会发送给在线识图服务</p>
    {status && <p className="meal-photo-status" role={status.kind === 'ready' ? 'status' : 'alert'}>
      {status.kind === 'ready' && <Check size={14} aria-hidden="true"/>}{status.text}
    </p>}
  </div>
}
