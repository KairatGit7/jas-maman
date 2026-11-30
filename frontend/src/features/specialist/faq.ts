import kk from './faq.kk.md?raw'
import ru from './faq.ru.md?raw'

const ids = ['first-lesson', 'objective', 'lesson-plan', 'classroom-discipline',
  'missed-lesson', 'open-lesson', 'teacher-portfolio', 'assessment']

function parse(content: string) {
  return content.trim().split(/^## /m).slice(1).map(section => {
    const titleEnd = section.indexOf('\n')
    return { title: section.slice(0, titleEnd).trim(), answer: section.slice(titleEnd).trim() }
  })
}

const kazakh = parse(kk)
const russian = parse(ru)

export const faqMaterials = ids.map((id, index) => ({
  id,
  title: { kk: kazakh[index].title, ru: russian[index].title },
  answer: { kk: kazakh[index].answer, ru: russian[index].answer },
}))
