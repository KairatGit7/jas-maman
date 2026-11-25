import { AlignmentType, Document, HeadingLevel, Packer, Paragraph, Table, TableCell, TableRow, TextRun, WidthType } from 'docx'
import type { Message } from '../../i18n/preferences'
import type { LessonDraft } from '../../types/workspace'
import { contentFields, identityFields, stageColumns, totalMinutes, visibleSupplement } from './lesson-format'

export function lessonDocx(draft: LessonDraft, t: (key: Message, vars?: Record<string, string | number>) => string) {
  const { fields, stages } = draft
  const paragraph = (text: string) => new Paragraph({ text, spacing: { after: 120 } })
  const lines = (text: string) => (text.trim() || '—').split(/\r?\n/).map(paragraph)
  const label = (name: Message, value: string) => new Paragraph({
    children: [new TextRun({ text: t(name) + ' — ', bold: true }), new TextRun(value.trim() || '—')],
    spacing: { after: 100 },
  })
  const heading = (text: string) => new Paragraph({ text, heading: HeadingLevel.HEADING_2 })
  const cell = (value: string, head = false) => new TableCell({
    children: head ? [new Paragraph({ children: [new TextRun({ text: value, bold: true })] })] : lines(value),
    shading: head ? { fill: 'E9EFFF' } : undefined,
    margins: { top: 90, bottom: 90, left: 90, right: 90 },
  })
  const sections = [
    ...(fields.organization ? [new Paragraph({ text: fields.organization, alignment: AlignmentType.CENTER })] : []),
    new Paragraph({ text: t('lesson'), heading: HeadingLevel.TITLE, alignment: AlignmentType.CENTER }),
    new Paragraph({ text: fields.topic, heading: HeadingLevel.HEADING_1 }),
    ...identityFields.slice(1, 7).filter(([key]) => !['topic', 'course', 'group'].includes(key))
      .map(([key, message]) => label(message, fields[key])),
    heading('1. ' + t('planBase')),
    ...identityFields.filter(([key]) => ['course', 'group', 'lessonType'].includes(key))
      .map(([key, message]) => label(message, fields[key])),
    ...contentFields.flatMap(([key, message], index) => [heading(`${index + 2}. ${t(message)}`), ...lines(fields[key])]),
    heading('5. ' + t('progressStages')),
    paragraph(t('minuteTotal', { count: totalMinutes(draft) })),
    ...(stages.length ? [new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        new TableRow({ tableHeader: true, children: stageColumns.map(([, message]) => cell(t(message), true)) }),
        ...stages.map(stage => new TableRow({
          children: stageColumns.map(([key]) => cell(String(stage[key]))),
        })),
      ],
    })] : []),
    ...visibleSupplement(draft).flatMap(([key, message]) => [heading(t(message)), ...lines(fields[key])]),
  ]
  const document = new Document({
    styles: { default: { document: { run: { font: 'Arial', size: 22 } } } },
    sections: [{ properties: { page: { margin: { top: 900, right: 900, bottom: 900, left: 900 } } }, children: sections }],
  })
  return Packer.toBlob(document)
}
