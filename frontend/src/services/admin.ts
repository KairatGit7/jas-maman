import { api } from '../api/client'
import type { AccountStatus, Page, Period, RequestRecord, Sort, Specialist, SpecialistDetail, Statistics, TopUser } from '../types/api'

const userPath = (id: string) => `/api/admin/users/${encodeURIComponent(id)}` as const
export const adminService = {
  users: (q: string, sort: Sort, page: number, signal?: AbortSignal) =>
    api<Page<Specialist>>({ path: '/api/admin/users', query: { q, sort, page, limit: 20 }, signal }),
  user: (id: string, signal?: AbortSignal) =>
    api<SpecialistDetail>({ path: userPath(id), signal }),
  setStatus: (id: string, status: AccountStatus) =>
    api<SpecialistDetail>({ path: `${userPath(id)}/status`, method: 'PATCH', body: { status } }),
  statistics: (period: Period, signal?: AbortSignal) =>
    api<Statistics>({ path: '/api/admin/statistics', query: { period }, signal }),
  top: (period: Period, signal?: AbortSignal) =>
    api<TopUser[]>({ path: '/api/admin/statistics/top-users', query: { period }, signal }),
  requests: (page: number, signal?: AbortSignal) =>
    api<Page<RequestRecord>>({ path: '/api/admin/requests', query: { page, limit: 20 }, signal }),
  replyToRequest: (id: string, message: string) =>
    api<RequestRecord>({ path: `/api/admin/requests/${encodeURIComponent(id)}/reply`, method: 'PUT', body: { message } }),
  history: (id: string, page: number, signal?: AbortSignal) =>
    api<Page<RequestRecord>>({ path: `${userPath(id)}/requests`, query: { page, limit: 10 }, signal }),
}
