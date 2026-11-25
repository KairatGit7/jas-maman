import { api, isDemo } from '../api/client'
import { ApiError } from '../api/errors'
import type { Page, SessionUser } from '../types/api'
import type { DevelopmentInput, DevelopmentRecord, LessonDraft, LessonPlan, LessonStartFields, TeacherPdf, TeacherPdfKind, NewRequest, ProfileFields, RegulatoryDocument, ResourceKind, SavedItem, WorkspaceProfile, WorkspaceRequest } from '../types/workspace'

const prefix = '/api/specialist'
const recordPath = (collection: 'plans' | 'development', id: string) => `${prefix}/${collection}/${encodeURIComponent(id)}` as const

function missingRoute(error: unknown) {
  return error instanceof ApiError && (error.status === 405 || (error.status === 404 && error.code !== 'NOT_FOUND'))
}

async function feature<T>(request: Parameters<typeof api>[0]): Promise<T> {
  try { return await api<T>({ ...request, legacyCabinet: request.method !== undefined && request.method !== 'GET' }) }
  catch (error) {
    if (missingRoute(error)) throw new ApiError(501, 'FEATURE_NOT_READY')
    throw error
  }
}

const pdfPath = (kind: TeacherPdfKind) => kind === 'lesson' ? `${prefix}/lesson-pdfs` as const : `${prefix}/lesson-start-pdfs` as const

function pdfApi<T>(request: Parameters<typeof api>[0]) {
  if (isDemo) return Promise.reject(new ApiError(501, 'FEATURE_NOT_READY'))
  return feature<T>(request)
}

type LegacyProfile = { email: string; full_name: string; phone: string | null; city: string | null; language: 'kk' | 'ru' | 'en' }
function fromLegacy(data: LegacyProfile, user: SessionUser): WorkspaceProfile {
  return { email: data.email, fullName: data.full_name, phone: data.phone ?? '', city: data.city ?? '', username: user.username, hasPhoto: false }
}

export const workspaceService = {
  documents: async (signal: AbortSignal) => {
    try { return await api<RegulatoryDocument[]>({ path: `${prefix}/documents`, signal }) }
    catch (error) { if (missingRoute(error)) return []; throw error }
  },
  saved: (signal?: AbortSignal) => feature<SavedItem[]>({ path: `${prefix}/saved`, signal }),
  setSaved: (kind: ResourceKind, id: string, saved: boolean) =>
    feature<void>({ path: `${prefix}/saved/${kind}/${encodeURIComponent(id)}`, method: saved ? 'PUT' : 'DELETE' }),
  plans: (signal?: AbortSignal) => feature<LessonPlan[]>({ path: `${prefix}/plans`, signal }),
  savePlan: (draft: LessonDraft, id?: string) => feature<LessonPlan>({
    path: id ? recordPath('plans', id) : `${prefix}/plans`, method: id ? 'PATCH' : 'POST', body: draft,
  }),
  teacherPdfs: (kind: TeacherPdfKind, signal?: AbortSignal) => pdfApi<TeacherPdf[]>({ path: pdfPath(kind), signal }),
  createLessonPdf: (draft: LessonDraft, language: 'kk' | 'ru') =>
    pdfApi<TeacherPdf>({ path: pdfPath('lesson'), method: 'POST', body: { ...draft, language } }),
  createLessonStartPdf: (fields: LessonStartFields, language: 'kk' | 'ru') =>
    pdfApi<TeacherPdf>({ path: pdfPath('start'), method: 'POST', body: { fields, language } }),
  getTeacherPdf: (kind: TeacherPdfKind, id: string) =>
    pdfApi<Blob>({ path: `${pdfPath(kind)}/${encodeURIComponent(id)}/download`, response: 'blob' }),
  removeTeacherPdf: (kind: TeacherPdfKind, id: string) =>
    pdfApi<void>({ path: `${pdfPath(kind)}/${encodeURIComponent(id)}`, method: 'DELETE' }),
  history: (page: number, signal?: AbortSignal) => feature<Page<WorkspaceRequest>>({
    path: `${prefix}/requests`, query: { page, limit: 10 }, signal,
  }),
  sendRequest: (request: NewRequest) => feature<WorkspaceRequest>({ path: `${prefix}/requests`, method: 'POST', body: request }),
  development: (signal?: AbortSignal) => feature<DevelopmentRecord[]>({ path: `${prefix}/development`, signal }),
  saveRecord: (input: DevelopmentInput, file?: File, id?: string) => {
    let body: object = input
    if (file) {
      const data = new FormData()
      data.set('record', JSON.stringify(input))
      data.set('file', file)
      body = data
    }
    return feature<DevelopmentRecord>({ path: id ? recordPath('development', id) : `${prefix}/development`, method: id ? 'PATCH' : 'POST', body })
  },
  deleteRecord: (id: string) => feature<void>({ path: recordPath('development', id), method: 'DELETE' }),
  attachment: (id: string) => feature<Blob>({ path: `${recordPath('development', id)}/file`, response: 'blob' }),
  profile: async (user: SessionUser, signal?: AbortSignal) => {
    try { return await api<WorkspaceProfile>({ path: `${prefix}/profile`, signal }) }
    catch (error) {
      if (!missingRoute(error)) throw error
      return fromLegacy(await api<LegacyProfile>({ path: '/api/me', signal }), user)
    }
  },
  updateProfile: async (input: ProfileFields, user: SessionUser, language: 'kk' | 'ru') => {
    try { return await api<WorkspaceProfile>({ path: `${prefix}/profile`, method: 'PATCH', legacyCabinet: true, body: input }) }
    catch (error) {
      if (!missingRoute(error)) throw error
      return fromLegacy(await api<LegacyProfile>({ path: '/api/me', method: 'PUT', legacyCabinet: true,
        body: { full_name: input.fullName, phone: input.phone || null, city: input.city || null, language } }), user)
    }
  },
  photo: (signal?: AbortSignal) => feature<Blob>({ path: `${prefix}/profile/photo`, response: 'blob', signal }),
  savePhoto: (file: File) => {
    const body = new FormData()
    body.set('file', file)
    return feature<WorkspaceProfile>({ path: `${prefix}/profile/photo`, method: 'PUT', body })
  },
}
