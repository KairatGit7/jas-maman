"""Add previously saved lesson plans to the review queue once."""

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import Settings
from app.db import make_engine
from app.models import TeacherLessonDraft, TeacherPdf, User, UserProfile
from app.teacher_documents import DraftInput, pdf_content
from app.teacher_pdf import render_teacher_pdf
from app.work_review import lesson_cover, lesson_filename, register_lesson_file


def import_lesson_reviews(db, storage, *, owner_id=None):
    pdf_query = select(TeacherPdf).join(User, TeacherPdf.owner_id == User.id).where(
        TeacherPdf.kind == "lesson", TeacherPdf.deleted_at.is_(None), User.role == "applicant",
    ).order_by(TeacherPdf.owner_id, TeacherPdf.created_at.desc(), TeacherPdf.id)
    draft_query = select(TeacherLessonDraft, UserProfile).join(User, TeacherLessonDraft.owner_id == User.id).join(
        UserProfile, UserProfile.user_id == User.id,
    ).where(User.role == "applicant").order_by(
        TeacherLessonDraft.owner_id, TeacherLessonDraft.updated_at.desc(), TeacherLessonDraft.id,
    )
    if owner_id is not None:
        pdf_query = pdf_query.where(TeacherPdf.owner_id == owner_id)
        draft_query = draft_query.where(TeacherLessonDraft.owner_id == owner_id)

    pdf_plans = set()
    pdf_count = draft_count = 0
    for pdf in db.scalars(pdf_query).all():
        cover = lesson_cover(pdf.snapshot["fields"])
        pdf_plans.add((pdf.owner_id, cover.date, cover.courseGroup.casefold(), pdf.title.strip().casefold()))
        _, inserted = register_lesson_file(
            db, pdf.owner_id, cover, lesson_filename(pdf.title), "application/pdf", pdf_content(pdf, storage),
            title=pdf.title, imported_at=pdf.created_at,
        )
        pdf_count += inserted

    for draft, profile in db.execute(draft_query).all():
        fields = draft.snapshot["fields"]
        if not (draft.snapshot.get("stages") or any(fields.get(name) for name in ("goals", "resources", "outcomes", "discipline"))):
            continue
        cover = lesson_cover(fields)
        title = fields["topic"]
        if (draft.owner_id, cover.date, cover.courseGroup.casefold(), title.strip().casefold()) in pdf_plans:
            continue
        snapshot = DraftInput.model_validate(draft.snapshot).model_dump(mode="json")
        language = "ru" if profile.language == "ru" else "kk"
        content = render_teacher_pdf("lesson", language, fields.get("teacherName") or profile.full_name, snapshot)
        _, inserted = register_lesson_file(
            db, draft.owner_id, cover, lesson_filename(title), "application/pdf", content, title=title,
            imported_at=draft.updated_at, action=f"submitted:draft:{draft.id}",
        )
        draft_count += inserted

    return pdf_count, draft_count


def main():
    settings = Settings()
    engine = make_engine(settings)
    try:
        with Session(engine) as db, db.begin():
            pdf_count, draft_count = import_lesson_reviews(db, settings.upload_dir)
    finally:
        engine.dispose()
    print(f"Added {pdf_count} saved PDFs and {draft_count} saved plans to the review queue.")


if __name__ == "__main__":
    main()
