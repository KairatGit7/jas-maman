from datetime import UTC, datetime, timedelta, timezone
from uuid import uuid4

from sqlalchemy import func, select
from sqlalchemy.dialects.mysql import insert

from app.models import UserActivity

ACTIVITY_ZONE = timezone(timedelta(hours=5))
WINDOW_DAYS = 7
POINTS = {
    "login": 1, "visit": 1, "material": 2, "assistant": 3,
    "question": 4, "work": 5,
}


def record_activity(db, user_id, activity_type, subject=None):
    """Write in the caller's transaction and count a named action once per local day."""
    instant = datetime.now(UTC)
    statement = insert(UserActivity).values(
        user_id=user_id, activity_date=instant.astimezone(ACTIVITY_ZONE).date(),
        activity_type=activity_type, subject=subject if subject is not None else uuid4().hex,
        points=POINTS[activity_type], created_at=instant.replace(tzinfo=None),
    )
    db.execute(statement.on_duplicate_key_update(points=UserActivity.points))


def activity_summary(db, user_id):
    today = datetime.now(ACTIVITY_ZONE).date()
    first = today - timedelta(days=WINDOW_DAYS - 1)
    query = select(UserActivity.activity_date, func.sum(UserActivity.points), func.count()).where(
        UserActivity.user_id == user_id, UserActivity.activity_date.between(first, today),
    ).group_by(UserActivity.activity_date)
    daily = {day: (int(points), count) for day, points, count in db.execute(query)}
    days = []
    for offset in range(WINDOW_DAYS):
        day = first + timedelta(days=offset)
        points, actions = daily.get(day, (0, 0))
        days.append({"date": day.isoformat(), "points": points, "actions": actions})
    return {"days": days, "score": sum(day["points"] for day in days),
            "actions": sum(day["actions"] for day in days), "activeDays": len(daily)}
