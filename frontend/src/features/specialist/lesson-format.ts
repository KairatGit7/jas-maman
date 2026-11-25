import type { Message } from '../../i18n/preferences'
import type { LessonDraft, LessonFields, LessonStartFields, Stage } from '../../types/workspace'

export const identityFields = [
  ['group', 'group'], ['date', 'lessonDate'], ['topic', 'topic'], ['organization', 'organization'],
  ['discipline', 'discipline'], ['course', 'course'], ['lessonType', 'lessonType'],
] as const satisfies ReadonlyArray<readonly [keyof LessonFields, Message]>

export const contentFields = [['goals', 'goals'], ['outcomes', 'outcomes'], ['resources', 'resources']] as const
export const supplementalFields = [
  ['skills', 'skills'], ['assessment', 'assessment'], ['reflection', 'reflection'], ['homework', 'homework'],
] as const
export const stageFields = [
  ['teacher', 'teacherActions'], ['learner', 'learnerActions'], ['assessment', 'assessment'], ['resources', 'resources'],
] as const

export const startFields = [
  ['group', 'group'], ['date', 'lessonDate'], ['topic', 'topic'],
  ['organization', 'organization'], ['discipline', 'discipline'],
] as const
export const startDetails = [['opening', 'lessonOpening'], ['resources', 'resources'], ['notes', 'lessonNotes']] as const

export const newStage = (): Stage => ({ name: '', minutes: 10, teacher: '', learner: '', assessment: '', resources: '' })
export const newLesson = (): LessonDraft => ({
  template: 'tvet',
  fields: {
    organization: '', discipline: '', topic: '', course: '', group: '', date: '', lessonType: '',
    goals: '', outcomes: '', skills: '', resources: '', assessment: '', reflection: '', homework: '',
  },
  stages: [newStage()],
})
export const newStart = (): LessonStartFields => ({
  organization: '', discipline: '', group: '', date: '', topic: '', opening: '', resources: '', notes: '',
})
export const stageMinutesValid = (draft: LessonDraft) => draft.stages.every(stage =>
  Number.isInteger(stage.minutes) && stage.minutes >= 1 && stage.minutes <= 480)
export const totalMinutes = (draft: LessonDraft) => draft.stages.reduce((sum, stage) => sum + (stage.minutes || 0), 0)
