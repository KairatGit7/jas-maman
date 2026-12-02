import type { ApiRequest } from '../api/client'
import { ApiError } from '../api/errors'
import { validAttachment, validPhoto } from '../features/specialist/files'
import type { SessionUser } from '../types/api'
import { developmentKinds, type DevelopmentInput, type DevelopmentRecord, type LessonDraft, type LessonPlan, type NewRequest, type ProfileFields, type ResourceKind, type SavedItem, type WorkspaceProfile, type WorkspaceRequest } from '../types/workspace'

const prefix = 'jas-maman-demo:v1:workspace:'
function read<T>(key: string, fallback: T): T {
  try { return JSON.parse(sessionStorage.getItem(prefix + key) ?? 'null') ?? fallback }
  catch { return fallback }
}
const write = (key: string, value: unknown) => sessionStorage.setItem(prefix + key, JSON.stringify(value))
const valid = (condition: unknown) => { if (!condition) throw new ApiError(422, 'VALIDATION_FAILED') }
const missing = (): never => { throw new ApiError(404, 'NOT_FOUND') }

export function addedRequests() { return read<WorkspaceRequest[]>('requests', []) }

export function workspaceProfile(user: SessionUser) {
  return read<ProfileFields & { hasPhoto?: boolean }>(`${user.id}:profile`, {
    fullName: user.fullName, phone: '', city: '',
  })
}

function blobs(key: string, action: 'get' | 'put' | 'delete', value?: Blob): Promise<Blob | undefined> {
  return new Promise((resolve, reject) => {
    const opening = indexedDB.open('jas-maman-demo-files', 1)
    opening.onupgradeneeded = () => opening.result.createObjectStore('blobs')
    opening.onerror = () => reject(opening.error)
    opening.onsuccess = () => {
      const db = opening.result
      const transaction = db.transaction('blobs', action === 'get' ? 'readonly' : 'readwrite')
      const store = transaction.objectStore('blobs')
      const request = action === 'get' ? store.get(key) : action === 'delete' ? store.delete(key) : store.put(value, key)
      transaction.oncomplete = () => { db.close(); resolve(request.result instanceof Blob ? request.result : undefined) }
      transaction.onabort = () => { db.close(); reject(transaction.error) }
    }
  })
}

export async function workspaceMock(request: ApiRequest, user: SessionUser & { email: string },
  nameChanged: (name: string) => void, previousRequests: WorkspaceRequest[], developmentSaved: (id: string) => void) {
  if (user.role !== 'specialist') throw new ApiError(403, 'FORBIDDEN')
  const { path, method = 'GET', body, query } = request
  const [, , , resource, id, action] = path.split('/').map(decodeURIComponent)
  const key = (resource: string) => `${user.id}:${resource}`
  const updatedAt = new Date().toISOString()

  if (resource === 'documents' && method === 'GET') return []
  if (resource === 'profile') {
    const fields = workspaceProfile(user)
    const result = (): WorkspaceProfile => ({
      ...fields, email: user.email, username: user.username, hasPhoto: !!fields.hasPhoto,
    })
    if (id === 'photo') {
      if (method === 'GET') return await blobs(key('photo'), 'get') ?? missing()
      if (method === 'PUT' && body instanceof FormData) {
        const file = body.get('file')
        if (!(file instanceof File) || !validPhoto(file)) throw new ApiError(422, 'VALIDATION_FAILED')
        await blobs(key('photo'), 'put', file)
        fields.hasPhoto = true
        write(key('profile'), fields)
        return result()
      }
    }
    if (!id && method === 'GET') return result()
    if (!id && method === 'PATCH') {
      const { fullName, phone, city } = body as ProfileFields
      valid(fullName.trim().length >= 2 && fullName.length <= 160 && phone.length <= 32 && city.length <= 100)
      Object.assign(fields, { fullName: fullName.trim(), phone: phone.trim(), city: city.trim() })
      write(key('profile'), fields)
      nameChanged(fields.fullName)
      return result()
    }
  }
  if (resource === 'saved') {
    const items = read<SavedItem[]>(key('saved'), [])
    if (method === 'GET') return items
    const kind = id as ResourceKind
    valid((kind === 'document' || kind === 'material') && /^[a-z0-9-]{1,80}$/.test(action ?? ''))
    const remaining = items.filter(item => item.id !== action || item.kind !== kind)
    if (method === 'PUT') {
      if (remaining.length === items.length) write(key('saved'), [{ id: action, kind, savedAt: updatedAt }, ...items])
      return
    }
    if (method === 'DELETE') { write(key('saved'), remaining); return }
  }
  if (resource === 'requests') {
    if (method === 'GET') {
      const page = Math.max(1, Number(query?.page) || 1)
      const limit = Math.min(100, Math.max(1, Number(query?.limit) || 10))
      const all = previousRequests.filter(item => item.userId === user.id)
      return { items: all.slice((page - 1) * limit, page * limit), total: all.length, page, limit }
    }
    if (method === 'POST') {
      const { kind, section, message } = body as NewRequest
      valid(['consultation', 'materials', 'planning'].includes(kind) &&
        ['support', 'documents', 'lesson', 'development'].includes(section) &&
        message.trim().length >= 10 && message.length <= 2000)
      const item: WorkspaceRequest = { id: crypto.randomUUID(), userId: user.id, kind, section,
        message: message.trim(), createdAt: updatedAt, status: 'open' }
      write('requests', [item, ...addedRequests()])
      return item
    }
  }
  if (resource === 'plans') {
    const records = read<LessonPlan[]>(key('plans'), [])
    if (method === 'GET') return records
    if (method === 'POST' || method === 'PATCH') {
      if (id && !records.some(item => item.id === id)) missing()
      const { stages, fields, template } = body as LessonDraft
      valid(['tvet', 'extended'].includes(template) && fields.topic.trim().length >= 2 &&
        Object.values(fields).every(value => typeof value === 'string' && value.length <= 4000) &&
        stages.length <= 30 && stages.every(stage => stage.minutes == null ||
          (Number.isInteger(stage.minutes) && stage.minutes >= 1 && stage.minutes <= 480)))
      const item: LessonPlan = { fields, stages, template, id: id || crypto.randomUUID(), updatedAt }
      write(key('plans'), [item, ...records.filter(record => record.id !== item.id)])
      return item
    }
  }
  if (resource === 'development') {
    const records = read<DevelopmentRecord[]>(key('development'), [])
    if (!id && method === 'GET') return records
    const selected = id ? records.find(item => item.id === id) ?? missing() : undefined
    if (selected && action === 'file' && method === 'GET') return await blobs(key(selected.id), 'get') ?? missing()
    if (selected && method === 'DELETE') {
      if (selected.attachment) await blobs(key(selected.id), 'delete')
      write(key('development'), records.filter(item => item.id !== id))
      return
    }
    if (method === 'POST' || method === 'PATCH') {
      const payload = body instanceof FormData ? JSON.parse(String(body.get('record'))) : body
      const { kind, title, description, date } = payload as DevelopmentInput
      valid(developmentKinds.includes(kind) && title.trim().length >= 2 && title.length <= 160 &&
        description.length <= 4000 && (date === '' || /^\d{4}-\d{2}-\d{2}$/.test(date)))
      const item: DevelopmentRecord = { kind, title: title.trim(), description, date, updatedAt,
        id: selected?.id ?? crypto.randomUUID(), attachment: selected?.attachment ?? null }
      if (body instanceof FormData) {
        const file = body.get('file')
        if (!(file instanceof File) || !validAttachment(file)) throw new ApiError(422, 'VALIDATION_FAILED')
        await blobs(key(item.id), 'put', file)
        item.attachment = { name: file.name, size: file.size, mime: file.type }
      }
      write(key('development'), [item, ...records.filter(record => record.id !== item.id)])
      developmentSaved(item.id)
      return item
    }
  }
  return missing()
}
