import type { RequestKind, RequestRecord } from './api'

export type ResourceKind = 'document' | 'material'
export interface SavedItem { id: string; kind: ResourceKind; savedAt: string }
export type RequestSection = 'support' | 'documents' | 'lesson' | 'development'
export interface NewRequest { kind: RequestKind; section: RequestSection; message: string }
export type WorkspaceRequest = RequestRecord & { section?: RequestSection; message?: string }

export interface ProfileFields { fullName: string; phone: string; city: string }
export interface WorkspaceProfile extends ProfileFields {
  email: string
  username: string
  hasPhoto: boolean
}

export interface Stage {
  name: string
  planned?: string
  minutes?: number | null
  teacher: string
  learner: string
  assessment: string
  resources: string
}
export interface LessonFields {
  organization: string
  teacherName: string
  attendance: string
  discipline: string
  topic: string
  course: string
  group: string
  courseGroup: string
  date: string
  lessonType: string
  goals: string
  outcomes: string
  skills: string
  resources: string
  assessment: string
  values: string
  reflection: string
  homework: string
}
export interface LessonDraft {
  fields: LessonFields
  stages: Stage[]
  template: 'tvet' | 'extended'
}
export interface LessonPlan extends LessonDraft { id: string; updatedAt: string }
export interface LessonTemplate { id: string; name: string }

export interface TeacherPdf {
  id: string
  kind: 'lesson' | 'start'
  title: string
  sizeBytes: number
  createdAt: string
  language: 'kk' | 'ru'
}

export const developmentKinds = ['courses', 'certificates', 'studentAchievements', 'publications', 'achievements'] as const
export type DevelopmentKind = typeof developmentKinds[number]
export interface DevelopmentInput { kind: DevelopmentKind; title: string; date: string; description: string }
export interface Attachment { name: string; size: number; mime: string }
export interface DevelopmentRecord extends DevelopmentInput {
  id: string
  updatedAt: string
  attachment: Attachment | null
}

export type Bilingual = { kk: string; ru: string }
export interface RegulatoryDocument {
  id: string
  kind: 'order' | 'law' | 'resolution' | 'constitution'
  number: string
  adoptedAt: string
  checkedAt?: string
  pdfEdition?: string
  featuredSlot?: 1 | 2 | 3 | 4 | 5
  status?: 'current' | 'archived'
  title: Bilingual
  summary: Bilingual
  source: Bilingual
  pdf?: Partial<Bilingual>
}
