import type { Message } from '../../i18n/preferences'
import type { LessonDraft, LessonFields, Stage } from '../../types/workspace'

export const identityFields = [
  ['discipline', 'lessonDiscipline'], ['topic', 'lessonTopic'], ['lessonType', 'lessonType'],
] as const satisfies ReadonlyArray<readonly [keyof LessonFields, Message]>

export const contentFields = [
  ['goals', 'goals', true], ['assessment', 'assessmentCriteria', false], ['values', 'lessonValues', false],
  ['outcomes', 'outcomes', true], ['resources', 'lessonResources', true],
] as const
export const stageColumns = [
  ['name', 'lessonStage'], ['planned', 'plannedActivity'], ['teacher', 'teacherActions'],
  ['learner', 'learnerActions'], ['assessment', 'stageAssessment'],
] as const

export const newStage = (): Stage => ({ name: '', planned: '', teacher: '', learner: '', assessment: '', resources: '' })
export const enteredStages = (stages: Stage[]) => stages.filter(stage =>
  stage.minutes != null || stage.resources.trim() || stageColumns.some(([key]) => stage[key]?.trim()))

export const newLesson = (): LessonDraft => ({
  template: 'tvet',
  fields: {
    organization: '', teacherName: '', attendance: '', discipline: '', topic: '', course: '', group: '', courseGroup: '', date: '',
    lessonType: '', goals: '', assessment: '', values: '', outcomes: '', resources: '', skills: '', reflection: '', homework: '',
  },
  stages: [newStage()],
})

export function patchPanelExample(): LessonDraft {
  const draft = newLesson()
  return { ...draft, fields: { ...draft.fields,
    date: '17.11.2026',
    teacherName: 'Ахасов Есбол Багланбекулы',
    courseGroup: '1-курс, RET-61b',
    discipline: 'Кабельдік монтаждау жұмыстарын орындау',
    topic: 'Патч-панельді монтаждау, жалғау',
    lessonType: 'Білімдерді, іскерліктерді, дағдыларды жетілдіру',
    goals: `Білім алушыларды патч-панельдің түрлерімен, құрылымымен және атқаратын қызметімен таныстыру, оларға монтаждау тәсілдерін үйрету.

Патч-панельдің құрылымы мен атқаратын қызметін түсіндіру;
Патч-панель түрлерімен және қолданылу аймақтарымен таныстыру;
TIA/EIA 568B стандарттарының айырмашылықтарын меңгерту.`,
    assessment: 'Патч-панельдің құрылысын және қызметін біледі.',
    values: `- Тәуелсіздік және отаншылдық;
- Бірлік және ынтымақ;
- Әділдік және жауапкершілік;
- Заң және тәртіп;
- Еңбекқорлық және кәсіби біліктілік;
- Жасампаздық және жаңашылдық.`,
    outcomes: `- Патч-панельдің түрлерін және олардың қолданылу аймағын ажырата алады;
- Монтаждау үшін қажетті құралдарды дұрыс таңдап қолдана алады;
- Кабельдерді патч-панельге дұрыс жалғау ретін меңгереді.`,
    resources: `1) Ахметов Ж. Қ., Қалиев А. А. Ақпараттық-коммуникациялық желілер негіздері (оқу құралы, Алматы, 2017 ж.).
2) Мультимедиалық тақта.
3) Кабельдер (қос ширатпа CAT5e, CAT6a).
4) ҚКЖ (стенд).
5) Коммутаторлар, патч-панельдер.
6) https://wordwall, https://www.deepseek.com/en, https://youtu.be/RhGl7hLgpHY?si=yiw6l`,
  } }
}
