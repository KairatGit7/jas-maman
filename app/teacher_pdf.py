"""Text-based A4 templates for teachers' documents."""

import re
from functools import lru_cache
from html import escape
from io import BytesIO
from pathlib import Path

from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import CondPageBreak, LongTable, Paragraph, SimpleDocTemplate, TableStyle

FONT_DIR = Path(__file__).with_name("fonts")
LABELS = {
    "kk": {
        "lesson": "Оқу сабағының жоспары", "start": "Сабақ бастау парағы",
        "teacher": "Оқытушының аты-жөні", "topic": "Сабақ тақырыбы", "date": "Күні",
        "group": "Топ", "discipline": "Модуль немесе пән",
        "lessonTeacher": "Оқытушы", "lessonTopic": "Сабақтың тақырыбы", "courseGroup": "Курс, топ",
        "attendance": "Қатысқандар", "lessonDiscipline": "Модуль / пән атауы", "lessonType": "Сабақтың типі",
        "goals": "Сабақтың мақсаты, міндеттері", "assessmentCriteria": "Бағалау өлшемдері",
        "values": "Құндылықтарды қалыптастыру", "outcomes": "Күтілетін нәтиже",
        "lessonResources": "Ресурстар", "resources": "Қажетті ресурстар", "stages": "Сабақ барысы",
        "name": "Кезең", "details": "Мазмұны", "minutes": "мин", "teacherAction": "Оқытушының әрекеті",
        "learner": "Білім алушының әрекеті", "assessment": "Бағалау", "skills": "Қалыптасатын құзыреттер",
        "reflection": "Рефлексия", "homework": "Үй тапсырмасы", "opening": "Сабақтың басталуы",
        "notes": "Ескертулер",
    },
    "ru": {
        "lesson": "План учебного занятия", "start": "Лист начала занятия",
        "teacher": "ФИО преподавателя", "topic": "Тема занятия", "date": "Дата",
        "group": "Группа", "lessonType": "Тип занятия", "discipline": "Модуль или дисциплина",
        "lessonTeacher": "Преподаватель", "lessonTopic": "Тема занятия", "courseGroup": "Курс, группа",
        "attendance": "Присутствовали", "lessonDiscipline": "Название модуля / дисциплины",
        "goals": "Цели и задачи занятия", "assessmentCriteria": "Критерии оценивания",
        "values": "Формирование ценностей", "lessonResources": "Ресурсы",
        "outcomes": "Ожидаемые результаты", "resources": "Необходимые ресурсы", "stages": "Ход занятия",
        "name": "Этап", "details": "Содержание", "minutes": "мин", "teacherAction": "Действия преподавателя",
        "learner": "Действия обучающегося", "assessment": "Оценивание", "skills": "Формируемые компетенции",
        "reflection": "Рефлексия", "homework": "Домашнее задание", "opening": "Начало занятия",
        "notes": "Примечания",
    },
}


@lru_cache(maxsize=1)
def register_fonts() -> None:
    pdfmetrics.registerFont(TTFont("TeacherNoto", str(FONT_DIR / "NotoSans-Regular.ttf")))
    pdfmetrics.registerFont(TTFont("TeacherNotoBold", str(FONT_DIR / "NotoSans-Bold.ttf")))


def paragraph_markup(value) -> str:
    # ReportLab paragraphs accept markup, while form fields are plain text.
    clean = re.sub(r"[\x00-\x08\x0b-\x0c\x0e-\x1f\x7f]", "", str(value or "—"))
    return "<br/>".join(escape(line) or "&#160;" for line in clean.expandtabs(4).splitlines()) or "—"


def render_teacher_pdf(kind: str, language: str, teacher: str, snapshot: dict) -> bytes:
    register_fonts()
    labels, fields = LABELS[language], snapshot["fields"]
    output = BytesIO()
    doc = SimpleDocTemplate(output, pagesize=A4, leftMargin=42, rightMargin=42, topMargin=36,
                            bottomMargin=43, title=labels[kind], author=teacher)
    grid = colors.HexColor("#bac4d2")
    body_style = ParagraphStyle("body", fontName="TeacherNoto", fontSize=10, leading=14,
                                textColor=colors.HexColor("#18243a"), splitLongWords=True)
    bold = ParagraphStyle("label", parent=body_style, fontName="TeacherNotoBold")
    title = ParagraphStyle("title", parent=bold, fontSize=17, leading=23, alignment=TA_CENTER,
                           spaceAfter=12, keepWithNext=True)
    institution = ParagraphStyle("organization", parent=body_style, alignment=TA_CENTER,
                                 spaceAfter=8, keepWithNext=True)
    heading = ParagraphStyle("heading", parent=bold, spaceBefore=9, spaceAfter=3, keepWithNext=True)
    cell = ParagraphStyle("cell", parent=body_style, fontSize=8.5, leading=12)
    cell_title = ParagraphStyle("cell-title", parent=cell, fontName="TeacherNotoBold")

    def p(value, style=body_style):
        return Paragraph(paragraph_markup(value), style)

    def table(rows, widths, repeat=0, section_rows=()):
        styles = [
            ("VALIGN", (0, 0), (-1, -1), "TOP"), ("GRID", (0, 0), (-1, -1), .45, grid),
            ("LEFTPADDING", (0, 0), (-1, -1), 6), ("RIGHTPADDING", (0, 0), (-1, -1), 6),
            ("TOPPADDING", (0, 0), (-1, -1), 6), ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
        ]
        if repeat:
            styles.append(("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#eef2f7")))
        for index in section_rows:
            styles.append(("BACKGROUND", (0, index), (-1, index), colors.HexColor("#f4f6f9")))
        return LongTable(rows, colWidths=[(doc.width - 12) * width for width in widths], repeatRows=repeat,
                         splitInRow=1, hAlign="LEFT", style=TableStyle(styles))

    def section(label, value):
        return [p(labels[label], heading), p(value)]

    body = []
    if fields.get("organization"):
        body.append(p(fields["organization"], institution))
    body.append(p(labels[kind], title))
    formatted_date = ".".join(reversed(fields["date"].split("-")))
    if kind == "lesson":
        details = [
            ("date", formatted_date), ("lessonTeacher", fields.get("teacherName") or teacher),
            ("courseGroup", fields.get("courseGroup") or ", ".join(filter(None, (fields["course"], fields["group"])))),
            ("attendance", fields.get("attendance", "") or " "), ("lessonDiscipline", fields["discipline"]),
            ("lessonTopic", fields["topic"]), ("lessonType", fields["lessonType"]),
        ]
    else:
        details = [("teacher", teacher), ("group", fields["group"]), ("date", formatted_date), ("topic", fields["topic"])]
    body.append(table([[p(labels[key], bold), p(value)] for key, value in details], (.33, .67)))

    if kind == "lesson":
        for key, label in (("goals", "goals"), ("assessment", "assessmentCriteria"), ("values", "values"),
                           ("outcomes", "outcomes"), ("resources", "lessonResources")):
            body.extend(section(label, fields.get(key, "")))
    if kind == "lesson" and snapshot["stages"]:
        body.extend([CondPageBreak(98), p(labels["stages"], heading)])
        rows = [[p(labels[key], cell_title) for key in ("name", "details")]]
        section_rows = []
        stage_details = (("teacher", "teacherAction"), ("learner", "learner"),
                         ("assessment", "assessment"), ("resources", "resources"))
        for stage in snapshot["stages"]:
            section_rows.append(len(rows))
            rows.append([p(f'{stage["minutes"]} {labels["minutes"]}', cell_title), p(stage["name"], cell_title)])
            for key, label in stage_details:
                if stage[key]:
                    rows.append([p(labels[label], cell), p(stage[key], cell)])
        body.append(table(rows, (.27, .73), repeat=1, section_rows=section_rows))
    extras = ("skills", "reflection", "homework") if kind == "lesson" else ("discipline", "opening", "resources", "notes")
    for key in extras:
        if fields.get(key):
            body.extend(section(key, fields[key]))

    def footer(canvas, document):
        canvas.setStrokeColor(grid)
        canvas.line(document.leftMargin, 31, A4[0] - document.rightMargin, 31)
        canvas.setFont("TeacherNoto", 8)
        canvas.setFillColor(colors.HexColor("#354355"))
        canvas.drawRightString(A4[0] - document.rightMargin, 20, str(document.page))

    doc.build(body, onFirstPage=footer, onLaterPages=footer)
    return output.getvalue()
