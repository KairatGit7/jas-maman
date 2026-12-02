"""HTTP contract for the bundled Jas Maman frontend."""

import re
import secrets
from collections import OrderedDict
from datetime import datetime, time, timedelta, timezone
from threading import Lock
from time import monotonic
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Path, Query, Request, Response
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, EmailStr, StringConstraints
from sqlalchemy import case, func, literal_column, or_, select, update
from sqlalchemy.dialects.mysql import insert
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.auth import (
    cookie_name, current_user, digest, dummy_hash, hasher, now,
    password_matches, session_token, set_session,
)
from app.gemini import GeminiError, answer_question
from app.models import AuditLog, LoginSession, SavedResource, ServiceRequest, User, UserProfile
from app.schemas import Password

CSRF_HEADER = "X-CSRF-Token"
TOKEN_PATTERN = re.compile(r"[A-Za-z0-9_-]{43}")
USERNAME = r"^[a-z0-9][a-z0-9_.-]{2,31}$"
ZONE = timezone(timedelta(hours=5))
Period = Literal["day", "week", "month"]
Page = Annotated[int, Query(ge=1, le=1_000_000)]
Limit = Annotated[int, Query(ge=1, le=100)]
ResourceKind = Literal["document", "material"]
ResourceId = Annotated[str, Path(pattern=r"^[a-z0-9-]{1,80}$")]


class PortalError(Exception):
    def __init__(self, status, code, fields=None, headers=None):
        self.status = status
        self.code = code
        self.fields = fields
        self.headers = headers


class Input(BaseModel):
    model_config = ConfigDict(extra="forbid")


class Login(Input):
    identifier: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=254)]
    password: Annotated[str, StringConstraints(min_length=1, max_length=128)]


class Registration(Input):
    fullName: Annotated[str, StringConstraints(strip_whitespace=True, min_length=3, max_length=120)]
    email: EmailStr
    username: Annotated[str, StringConstraints(strip_whitespace=True, to_lower=True, pattern=USERNAME)]
    password: Password


class ChangeStatus(Input):
    status: Literal["active", "blocked"]


class AssistantQuestion(Input):
    question: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=2000)]
    language: Literal["kk", "ru"]


class ActivityVisit(Input):
    kind: Literal["visit", "material"]
    target: Annotated[str, StringConstraints(min_length=1, max_length=80)]


ACTIVITY_TARGETS = {
    "visit": {"home", "documents", "support", "lesson", "development", "personal", "settings"},
    "material": {"documents", "first-lesson", "objective", "lesson-plan", "classroom-discipline",
                 "missed-lesson", "open-lesson", "teacher-portfolio", "assessment"},
}


class NewServiceRequest(Input):
    kind: Literal["consultation", "materials", "planning"]


class NewWorkspaceRequest(NewServiceRequest):
    section: Literal["support", "documents", "lesson", "development"]
    message: Annotated[str, StringConstraints(strip_whitespace=True, min_length=10, max_length=2000)]


class ServiceRequestReply(Input):
    message: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=2000)]


class AuthLimits:
    """Bounded local limits. The reverse proxy also limits distributed deployments."""

    def __init__(self):
        self.windows = OrderedDict()
        self.lock = Lock()

    def check(self, action, source, identity):
        timestamp = monotonic()
        keys = [(action, "source", digest(source), 40), (action, "account", digest(identity), 10)]
        with self.lock:
            while self.windows and next(iter(self.windows.values()))[0] <= timestamp:
                self.windows.popitem(last=False)
            for operation, group, key, maximum in keys:
                index = (operation, group, key)
                expiry, count = self.windows.get(index, (timestamp + 60, 0))
                if count >= maximum:
                    raise PortalError(429, "RATE_LIMITED", headers={"Retry-After": str(max(1, int(expiry - timestamp + 1)))})
                self.windows[index] = (expiry, count + 1)
            while len(self.windows) > 8192:
                self.windows.popitem(last=False)


def csrf_cookie(secure):
    return "__Host-jas_guest" if secure else "jas_guest"


def csrf_value(token):
    return digest("jas-csrf:" + token)


def guest_token(request):
    name = csrf_cookie(request.app.state.settings.cookie_secure)
    token = request.cookies.get(name, "")
    return token if TOKEN_PATTERN.fullmatch(token) else ""


def check_csrf(request, session_only=False):
    origin = request.headers.get("origin")
    expected = request.app.state.settings.app_origin
    token = session_token(request) or ("" if session_only else guest_token(request))
    header = request.headers.get(CSRF_HEADER, "")
    if origin != expected or not token or not header.isascii() or not secrets.compare_digest(header, csrf_value(token)):
        raise PortalError(403, "CSRF_FAILED")


def user_payload(user):
    return {
        "id": user.public_id, "fullName": user.profile.full_name, "username": user.username,
        "role": "admin" if user.role == "admin" else "specialist",
    }


def timestamp(value):
    return value.replace(tzinfo=timezone.utc).isoformat() if value is not None else None


def display_name(full_name):
    return " ".join(full_name.split()[:2])


def specialist_payload(user, full_name, count, has_photo):
    return {
        "id": user.public_id, "fullName": full_name, "displayName": display_name(full_name),
        "username": user.username, "status": user.status, "requestCount": count,
        "registeredAt": timestamp(user.created_at), "hasPhoto": bool(has_photo),
    }


def period_bounds(period):
    today = datetime.now(ZONE).date()
    first = today - timedelta(days={"day": 0, "week": 6, "month": 29}[period])

    def utc_midnight(date):
        return datetime.combine(date, time(), ZONE).astimezone(timezone.utc).replace(tzinfo=None)

    return first, today, utc_midnight(first), utc_midnight(today), utc_midnight(today + timedelta(days=1))


def page_data(items, total, page, limit):
    return {"items": items, "total": total, "page": page, "limit": limit}


def get_portal_user(db, identifier, *, specialist_only=False, lock=False):
    query = select(User).where(User.public_id == str(identifier))
    if specialist_only:
        query = query.where(User.role == "applicant")
    if lock:
        query = query.with_for_update()
    user = db.scalar(query)
    if user is None:
        raise PortalError(404, "NOT_FOUND")
    return user


def specialist_detail(db, user):
    from app.portal_files import has_profile_photo

    _, _, _, today, end = period_bounds("day")
    owned = ServiceRequest.user_id == user.id
    total = db.scalar(select(func.count()).select_from(ServiceRequest).where(owned))
    daily = db.scalar(select(func.count()).select_from(ServiceRequest).where(
        owned, ServiceRequest.created_at >= today, ServiceRequest.created_at < end,
    ))
    return {
        **specialist_payload(user, user.profile.full_name, total, db.scalar(select(has_profile_photo(user.id)))),
        "email": user.email,
        "lastActiveAt": timestamp(user.last_active_at), "todayRequestCount": daily,
        "role": "admin" if user.role == "admin" else "specialist",
        "phone": user.profile.phone, "city": user.profile.city,
    }


def service_request_payload(row, public_id):
    payload = {
        "id": row.public_id, "userId": public_id, "kind": row.kind,
        "status": row.status, "createdAt": timestamp(row.created_at),
    }
    if row.section is not None:
        payload["section"] = row.section
    if row.message is not None:
        payload["message"] = row.message
    if row.reply_message is not None:
        payload["reply"] = {"message": row.reply_message, "createdAt": timestamp(row.replied_at)}
    return payload


def list_service_requests(db, page, limit, user=None):
    query = select(ServiceRequest, User.public_id).join(User, User.id == ServiceRequest.user_id)
    counter = select(func.count()).select_from(ServiceRequest)
    if user is not None:
        query = query.where(ServiceRequest.user_id == user.id)
        counter = counter.where(ServiceRequest.user_id == user.id)
    rows = db.execute(query.order_by(ServiceRequest.created_at.desc(), ServiceRequest.id.desc())
                      .offset((page - 1) * limit).limit(limit))
    items = [service_request_payload(row, public_id) for row, public_id in rows]
    return page_data(items, db.scalar(counter), page, limit)


def make_portal_router(get_db):
    from app.activity import activity_summary, record_activity

    router = APIRouter(prefix="/api")
    limits = AuthLimits()
    Db = Annotated[Session, Depends(get_db)]

    def signed_in(request: Request, db: Db):
        try:
            return current_user(request, db)
        except HTTPException as error:
            raise PortalError(401, "UNAUTHENTICATED") from error

    Member = Annotated[User, Depends(signed_in)]

    def admin(user: Member):
        if user.role != "admin":
            raise PortalError(403, "FORBIDDEN")
        return user

    Admin = Annotated[User, Depends(admin)]

    def specialist_member(user: Member):
        if user.role != "applicant":
            raise PortalError(403, "FORBIDDEN")
        return user

    Specialist = Annotated[User, Depends(specialist_member)]

    from app.development import mount_development

    mount_development(router, Db, Specialist)

    @router.get("/specialist/activity")
    def personal_activity(db: Db, user: Specialist):
        return activity_summary(db, user.id)

    @router.post("/specialist/activity", status_code=204)
    def track_activity(data: ActivityVisit, request: Request, db: Db, user: Specialist):
        check_csrf(request, session_only=True)
        if data.target not in ACTIVITY_TARGETS[data.kind]:
            raise PortalError(422, "VALIDATION_FAILED")
        record_activity(db, user.id, data.kind, data.target)
        db.commit()

    @router.get("/specialist/saved")
    def saved_resources(db: Db, user: Specialist):
        resources = db.scalars(select(SavedResource).where(
            SavedResource.owner_id == user.id, SavedResource.is_saved.is_(True),
        ).order_by(SavedResource.saved_at.desc(), SavedResource.kind, SavedResource.resource_id))
        return [{"id": item.resource_id, "kind": item.kind, "savedAt": timestamp(item.saved_at)} for item in resources]

    @router.put("/specialist/saved/{kind}/{identifier}", status_code=204)
    def save_resource(kind: ResourceKind, identifier: ResourceId, request: Request, db: Db, user: Specialist):
        check_csrf(request, session_only=True)
        saved_at = now()
        statement = insert(SavedResource).values(
            owner_id=user.id, kind=kind, resource_id=identifier, is_saved=True, saved_at=saved_at,
        )
        db.execute(statement.on_duplicate_key_update([
            ("saved_at", case((SavedResource.is_saved.is_(False), saved_at), else_=SavedResource.saved_at)),
            ("is_saved", True),
        ]))
        db.commit()

    @router.delete("/specialist/saved/{kind}/{identifier}", status_code=204)
    def remove_saved_resource(kind: ResourceKind, identifier: ResourceId, request: Request, db: Db, user: Specialist):
        check_csrf(request, session_only=True)
        db.execute(update(SavedResource).where(
            SavedResource.owner_id == user.id, SavedResource.kind == kind, SavedResource.resource_id == identifier,
        ).values(is_saved=False))
        db.commit()

    @router.get("/specialist/requests")
    def specialist_requests(db: Db, user: Specialist, page: Page = 1, limit: Limit = 10):
        return list_service_requests(db, page, limit, user)

    @router.post("/specialist/requests", status_code=201)
    def create_specialist_request(data: NewWorkspaceRequest, request: Request, db: Db, user: Specialist):
        check_csrf(request, session_only=True)
        row = create_service_request(db, user, **data.model_dump())
        return service_request_payload(row, user.public_id)

    @router.post("/specialist/assistant/replies")
    def ask_assistant(data: AssistantQuestion, request: Request, db: Db, user: Specialist):
        check_csrf(request, session_only=True)
        settings = request.app.state.settings
        key = settings.gemini_api_key.get_secret_value().strip()
        if not key:
            raise PortalError(503, "AI_NOT_CONFIGURED")
        limits.check("assistant", request.client.host if request.client else "", str(user.id))
        try:
            answer = answer_question(key, settings.gemini_model, data.question, data.language)
        except GeminiError as error:
            status = {"RATE_LIMITED": 429, "AI_NO_ANSWER": 422, "AI_TIMEOUT": 504}.get(error.code, 502)
            raise PortalError(status, error.code) from None
        record_activity(db, user.id, "assistant")
        db.commit()
        return {"answer": answer}

    @router.get("/auth/me")
    def me(request: Request, response: Response, db: Db):
        settings = request.app.state.settings
        try:
            user = signed_in(request, db)
        except PortalError:
            token = guest_token(request) or secrets.token_urlsafe(32)
            result = JSONResponse({"error": {"code": "UNAUTHENTICATED"}}, status_code=401,
                                  headers={CSRF_HEADER: csrf_value(token)})
            result.set_cookie(csrf_cookie(settings.cookie_secure), token, max_age=1800,
                              httponly=True, secure=settings.cookie_secure, samesite="lax")
            result.delete_cookie(cookie_name(settings.cookie_secure), httponly=True,
                                 secure=settings.cookie_secure, samesite="lax")
            return result
        response.headers[CSRF_HEADER] = csrf_value(session_token(request))
        return user_payload(user)

    @router.post("/auth/register", status_code=201)
    def register(data: Registration, request: Request, db: Db):
        check_csrf(request)
        email = str(data.email).lower()
        limits.check("register", request.client.host if request.client else "", email)
        user = User(email=email, username=data.username, password_hash=hasher.hash(data.password),
                    profile=UserProfile(full_name=data.fullName))
        db.add(user)
        try:
            db.commit()
        except IntegrityError as error:
            db.rollback()
            if error.orig.args[0] != 1062:
                raise
            fields = {}
            if db.scalar(select(User.id).where(User.email == email)) is not None:
                fields["email"] = "emailTaken"
            if db.scalar(select(User.id).where(User.username == data.username)) is not None:
                fields["username"] = "usernameTaken"
            raise PortalError(409, "CONFLICT", fields) from None
        return user_payload(user)

    @router.post("/auth/login")
    def login(data: Login, request: Request, response: Response, db: Db):
        check_csrf(request)
        settings = request.app.state.settings
        identifier = data.identifier.lower()
        limits.check("login", request.client.host if request.client else "", identifier)
        criterion = User.email == identifier if "@" in identifier else User.username == identifier
        user = db.scalar(select(User).where(criterion))
        if not password_matches(data.password, user.password_hash if user else dummy_hash) or user is None:
            raise PortalError(401, "INVALID_CREDENTIALS")
        original_hash = user.password_hash
        user = db.get(User, user.id, populate_existing=True, with_for_update=True)
        if user.password_hash != original_hash:
            raise PortalError(401, "INVALID_CREDENTIALS")
        if user.status != "active":
            raise PortalError(403, "ACCOUNT_BLOCKED")
        response.headers[CSRF_HEADER] = csrf_value(set_session(db, response, user, settings))
        response.delete_cookie(csrf_cookie(settings.cookie_secure), httponly=True,
                               secure=settings.cookie_secure, samesite="lax")
        return user_payload(user)

    @router.post("/auth/logout", status_code=204)
    def logout(request: Request, response: Response, db: Db):
        settings = request.app.state.settings
        token = session_token(request)
        if token:
            check_csrf(request, session_only=True)
            row = db.get(LoginSession, digest(token), with_for_update=True)
            if row and row.revoked_at is None:
                row.revoked_at = now()
                db.commit()
        response.delete_cookie(cookie_name(settings.cookie_secure), httponly=True,
                               secure=settings.cookie_secure, samesite="lax")
        response.headers[CSRF_HEADER] = ""

    @router.get("/admin/users")
    def specialists(db: Db, _admin: Admin, q: Annotated[str, Query(max_length=120)] = "",
                    sort: Literal["recent", "name", "activity"] = "recent", page: Page = 1, limit: Limit = 20):
        from app.portal_files import has_profile_photo

        total_requests = (select(func.count()).select_from(ServiceRequest)
                          .where(ServiceRequest.user_id == User.id).correlate(User).scalar_subquery())
        joined = select(User, UserProfile.full_name, total_requests.label("request_count"),
                        has_profile_photo(User.id).label("has_photo")).join(UserProfile)
        counter = select(func.count()).select_from(User).join(UserProfile)
        filters = []
        if q.strip():
            filters.append(or_(UserProfile.full_name.contains(q.strip(), autoescape=True),
                               User.username.contains(q.strip(), autoescape=True),
                               User.email.contains(q.strip(), autoescape=True)))
        order = {"recent": User.created_at.desc(), "name": UserProfile.full_name,
                 "activity": total_requests.desc()}
        rows = db.execute(joined.where(*filters).order_by(order[sort], User.id.desc())
                          .offset((page - 1) * limit).limit(limit))
        return page_data([specialist_payload(*row) for row in rows], db.scalar(counter.where(*filters)), page, limit)

    @router.get("/admin/users/{identifier}")
    def specialist(identifier: UUID, db: Db, _admin: Admin):
        return specialist_detail(db, get_portal_user(db, identifier))

    @router.patch("/admin/users/{identifier}/status")
    def change_status(identifier: UUID, data: ChangeStatus, request: Request, db: Db, actor: Admin):
        check_csrf(request, session_only=True)
        user = get_portal_user(db, identifier, specialist_only=True, lock=True)
        if user.status != data.status:
            user.status = data.status
            if data.status == "blocked":
                user.session_version += 1
            db.add(AuditLog(actor_id=actor.id, action=f"specialist_{data.status}",
                            subject_type="user", subject_id=user.id))
            db.commit()
        return specialist_detail(db, user)

    @router.get("/admin/statistics")
    def statistics(db: Db, _admin: Admin, period: Period = "week"):
        first, today, start, today_start, end = period_bounds(period)
        # The interval unit is SQL syntax, so use a fixed expression rather than a bind.
        local_day = func.date(func.timestampadd(literal_column("HOUR"), 5, ServiceRequest.created_at))
        points = dict(db.execute(select(local_day, func.count()).where(
            ServiceRequest.created_at >= start, ServiceRequest.created_at < end
        ).group_by(local_day)).all())
        people = select(func.count()).select_from(User).where(User.role == "applicant")
        return {
            "totalSpecialists": db.scalar(people),
            "newRegistrations": db.scalar(people.where(User.created_at >= start, User.created_at < end)),
            "totalRequests": db.scalar(select(func.count()).select_from(ServiceRequest)),
            "todayRequests": db.scalar(select(func.count()).select_from(ServiceRequest).where(
                ServiceRequest.created_at >= today_start, ServiceRequest.created_at < end
            )),
            "points": [{"date": date.isoformat(), "count": points.get(date, 0)}
                       for offset in range((today - first).days + 1)
                       for date in (first + timedelta(days=offset),)],
        }

    @router.get("/admin/statistics/top-users")
    def top_users(db: Db, _admin: Admin, period: Period = "week"):
        _, _, start, _, end = period_bounds(period)
        count = func.count(ServiceRequest.id)
        rows = db.execute(select(User.public_id, UserProfile.full_name, count).join(
            UserProfile, UserProfile.user_id == User.id
        ).join(ServiceRequest, ServiceRequest.user_id == User.id).where(
            User.role == "applicant", ServiceRequest.created_at >= start, ServiceRequest.created_at < end
        ).group_by(User.public_id, UserProfile.full_name).order_by(count.desc(), User.public_id).limit(3))
        return [{"id": identifier, "displayName": display_name(name), "requestCount": total}
                for identifier, name, total in rows]

    @router.get("/admin/requests")
    def requests(db: Db, _admin: Admin, page: Page = 1, limit: Limit = 20):
        return list_service_requests(db, page, limit)

    @router.put("/admin/requests/{identifier}/reply")
    def reply_to_request(identifier: UUID, data: ServiceRequestReply, request: Request, db: Db, actor: Admin):
        check_csrf(request, session_only=True)
        row = db.scalar(select(ServiceRequest).where(ServiceRequest.public_id == str(identifier)).with_for_update())
        if row is None:
            raise PortalError(404, "NOT_FOUND")
        if row.reply_message != data.message:
            if row.status != "open":
                raise PortalError(409, "REQUEST_ALREADY_CLOSED")
            row.reply_message = data.message
            row.replied_at = now()
            row.status = "closed"
            db.add(AuditLog(actor_id=actor.id, action="request_replied", subject_type="service_request", subject_id=row.id))
            db.commit()
        public_id = db.scalar(select(User.public_id).where(User.id == row.user_id))
        return service_request_payload(row, public_id)

    @router.get("/admin/users/{identifier}/requests")
    def history(identifier: UUID, db: Db, _admin: Admin, page: Page = 1, limit: Limit = 20):
        return list_service_requests(db, page, limit, get_portal_user(db, identifier))

    @router.post("/service-requests", status_code=201)
    def service_request(data: NewServiceRequest, request: Request, db: Db, user: Member):
        check_csrf(request, session_only=True)
        row = create_service_request(db, user, kind=data.kind)
        return {"id": row.public_id}

    def create_service_request(db, user, **fields):
        user = db.get(User, user.id, with_for_update=True, populate_existing=True)
        if user.role != "applicant" or user.status != "active":
            raise PortalError(403, "FORBIDDEN")
        row = ServiceRequest(user_id=user.id, **fields)
        user.last_active_at = now()
        db.add(row)
        record_activity(db, user.id, "question")
        db.commit()
        return row

    from app.teacher_documents import register_teacher_documents
    from app.admin_work import mount_admin_work
    from app.work_review import mount_work_review

    register_teacher_documents(router, get_db, signed_in)
    mount_admin_work(router, Db, Admin)
    mount_work_review(router, Db, Specialist, Admin)
    return router
