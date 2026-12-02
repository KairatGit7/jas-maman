export type Role = 'admin' | 'specialist'
export type AccountStatus = 'active' | 'blocked'
export type Period = 'day' | 'week' | 'month'
export type Sort = 'recent' | 'name' | 'activity'
export type RequestKind = 'consultation' | 'materials' | 'planning'
export type RequestStatus = 'open' | 'closed'

export interface SessionUser {
  id: string
  fullName: string
  username: string
  role: Role
}
export interface LoginInput { identifier: string; password: string }
export interface RegisterInput { fullName: string; email: string; username: string; password: string }
export interface Specialist {
  hasPhoto: boolean
  id: string
  fullName: string
  displayName: string
  username: string
  status: AccountStatus
  requestCount: number
  registeredAt: string
}
export interface SpecialistDetail extends Specialist {
  email: string
  role: Role
  phone: string | null
  city: string | null
  lastActiveAt: string | null
  todayRequestCount: number
}

export interface SubmittedWork {
  id: number
  title: string
  statement: string
  status: 'submitted' | 'approved' | 'rejected'
  createdAt: string
  decisionNote: string | null
}
export interface SubmittedFile { id: number; original_name: string }
export interface RequestRecord {
  id: string
  userId: string
  kind: RequestKind
  status: RequestStatus
  createdAt: string
  reply?: { message: string; createdAt: string }
}
export interface Page<T> { items: T[]; total: number; page: number; limit: number }
export interface Statistics {
  totalSpecialists: number
  newRegistrations: number
  totalRequests: number
  todayRequests: number
  points: { date: string; count: number }[]
}
export interface TopUser { id: string; displayName: string; requestCount: number }
