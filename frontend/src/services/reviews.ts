import { api, isDemo } from '../api/client'
import { ApiError } from '../api/errors'
import type { Page } from '../types/api'
import type { DevelopmentInput } from '../types/workspace'

export type WorkKind = 'lesson' | 'development'
export type WorkStatus = 'submitted' | 'approved' | 'rejected'
export type Decision = Exclude<WorkStatus, 'submitted'>
type SubmissionBase = {
  id: number; title: string; status: WorkStatus; ownerName: string; ownerId: string
  fileName: string | null; createdAt: string; comment: string | null
}
export type Submission = SubmissionBase & (
  { kind: 'lesson'; detail: { date: string; courseGroup: string } } |
  { kind: 'development'; detail: DevelopmentInput & { recordId: string } }
)
export type Score = Record<WorkKind, number>
export type RatedSpecialist = Score & { id: string; name: string }
type StaffFile = { name: string | null }
const unavailable = () => Promise.reject(new ApiError(501, 'FEATURE_NOT_READY'))
const missing = { name: null }
const noItems = (page: number): Page<Submission> => ({ items: [], total: 0, page, limit: 10 })

export const reviewService = {
  myWork: (kind: WorkKind, page: number, signal: AbortSignal) => isDemo ? Promise.resolve(noItems(page)) :
    api<Page<Submission>>({ path: '/api/specialist/submissions', query: { kind, page }, signal }),
  submitLesson: (date: string, courseGroup: string, file: File) => {
    const body = new FormData()
    body.set('date', date); body.set('courseGroup', courseGroup); body.set('file', file)
    return isDemo ? unavailable() : api<{ id: number }>({ path: '/api/specialist/submissions/lessons', method: 'POST', body })
  },
  submitDevelopment: (id: string) => isDemo ? unavailable() : api<{ id: number }>({
    path: `/api/specialist/development/${encodeURIComponent(id)}/submit`, method: 'POST',
  }),
  submitSavedLesson: (id: string) => isDemo ? unavailable() : api<{ id: number }>({
    path: `/api/specialist/submissions/lessons/${encodeURIComponent(id)}`, method: 'POST',
  }),
  queue: (page: number, owner: string, status: WorkStatus | '', signal: AbortSignal, kind?: WorkKind) =>
    isDemo ? Promise.resolve(noItems(page)) : api<Page<Submission>>({
      path: '/api/admin/submissions', query: { page, ...(owner && { owner }), ...(status && { status }), ...(kind && { kind }) },
      signal,
    }),
  decide: (id: number, decision: Decision, comment: string) =>
    api<void>({ path: `/api/admin/submissions/${id}/decision`, method: 'POST', body: { decision, comment } }),
  file: (id: number, admin: boolean) => api<Blob>({
    path: `/api/${admin ? 'admin' : 'specialist'}/submissions/${id}/download`, response: 'blob',
  }),
  rating: (signal: AbortSignal) => isDemo ? Promise.resolve([] as RatedSpecialist[]) :
    api<RatedSpecialist[]>({ path: '/api/admin/work-rating', signal }),
  myRating: (signal: AbortSignal) => isDemo ? Promise.resolve({ lesson: 0, development: 0, rank: null }) :
    api<Score & { rank: number | null }>({ path: '/api/specialist/work-rating', signal }),
  staffFile: (signal: AbortSignal) => isDemo ? Promise.resolve(missing) :
    api<StaffFile>({ path: '/api/admin/staff-file', signal }),
  uploadStaff: (file: File) => {
    const body = new FormData()
    body.set('file', file)
    return isDemo ? unavailable() : api<StaffFile>({ path: '/api/admin/staff-file', method: 'PUT', body })
  },
  downloadStaff: (exportAccounts: boolean) => isDemo ? unavailable() : api<Blob>({
    path: exportAccounts ? '/api/admin/staff-file/export' : '/api/admin/staff-file/download', response: 'blob',
  }),
}
