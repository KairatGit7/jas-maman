from typing import Annotated, Literal

from pydantic import AfterValidator, BaseModel, EmailStr, Field, StringConstraints


def require_nonblank(password: str) -> str:
    if not password.strip():
        raise ValueError("Use at least one non-space character")
    return password


Password = Annotated[str, StringConstraints(min_length=6, max_length=128), AfterValidator(require_nonblank)]
Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=160)]
Note = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=500)]


class Register(BaseModel):
    email: EmailStr
    password: Password
    full_name: Name


class Login(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)


class Profile(BaseModel):
    full_name: Name
    phone: str | None = Field(default=None, max_length=32)
    city: str | None = Field(default=None, max_length=100)
    language: Literal["kk", "ru", "en"] = "kk"


class Submission(BaseModel):
    title: Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=180)]
    statement: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=4000)]


class Decision(BaseModel):
    decision: Literal["approved", "rejected"]
    note: Note


class Recovery(BaseModel):
    email: EmailStr


class Reset(BaseModel):
    token: str = Field(pattern=r"^[A-Za-z0-9_-]{43}$")
    password: Password
