import type { Message } from '../../i18n/preferences'
import type { LessonDraft, LessonFields, Stage } from '../../types/workspace'

export const stageColumns = [
  ['name', 'stage'], ['minutes', 'minutes'], ['teacher', 'teacherActions'],
  ['learner', 'learnerActions'], ['assessment', 'assessment'], ['resources', 'resources'],
] as const satisfies ReadonlyArray<readonly [keyof Stage, Message]>

export const identityFields = [
  ['organization', 'organization'], ['discipline', 'discipline'], ['topic', 'topic'],
  ['teacher', 'teacherName'], ['course', 'course'], ['group', 'group'], ['date', 'lessonDate'], ['lessonType', 'lessonType'],
] as const satisfies ReadonlyArray<readonly [keyof LessonFields, Message]>

export const contentFields = [
  ['goals', 'goals'], ['outcomes', 'outcomes'], ['resources', 'resources'],
] as const
export const supplementalFields = [
  ['skills', 'skills'], ['assessment', 'assessment'], ['reflection', 'reflection'], ['homework', 'homework'],
] as const

export const newStage = (): Stage => ({ name: '', minutes: 10, teacher: '', learner: '', assessment: '', resources: '' })
export const newLesson = (teacher: string): LessonDraft => ({
  template: 'tvet',
  fields: {
    organization: '', discipline: '', topic: '', teacher, course: '', group: '', date: '', lessonType: '',
    goals: '', outcomes: '', skills: '', resources: '', assessment: '', reflection: '', homework: '',
  },
  stages: [newStage()],
})
export const stageMinutesValid = (draft: LessonDraft) => draft.stages.every(stage =>
  Number.isInteger(stage.minutes) && stage.minutes >= 1 && stage.minutes <= 480)
export const totalMinutes = (draft: LessonDraft) => draft.stages.reduce((sum, stage) => sum + (stage.minutes || 0), 0)

export function visibleSupplement(draft: LessonDraft) {
  return supplementalFields.filter(([key]) => draft.template === 'extended' || draft.fields[key].trim())
}
