"""Text answers from the Gemini Developer API."""

import json
import logging
from time import sleep
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

logger = logging.getLogger(__name__)
RETRYABLE_STATUS = {408, 500, 502, 503, 504}


class GeminiError(Exception):
    def __init__(self, code: str):
        self.code = code


def answer_question(key: str, model: str, question: str, language: str) -> str:
    reply_language = "Kazakh" if language == "kk" else "Russian"
    body = {
        "systemInstruction": {"parts": [{"text": (
            "You are a teaching assistant for educators in Kazakhstan. "
            f"Answer in {reply_language}, using concise Markdown and practical examples. "
            "For regulations, acknowledge uncertainty and avoid inventing citations."
        )}]},
        "contents": [{"role": "user", "parts": [{"text": question}]}],
        "generationConfig": {"maxOutputTokens": 1536},
    }
    request = Request(
        f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent",
        data=json.dumps(body).encode("utf-8"),
        headers={"Content-Type": "application/json", "x-goog-api-key": key},
        method="POST",
    )
    for attempt in range(2):
        try:
            with urlopen(request, timeout=16) as response:
                payload = json.load(response)
            break
        except HTTPError as error:
            status = error.code
            error.close()
            if status == 429:
                raise GeminiError("RATE_LIMITED") from None
            code = "AI_TIMEOUT" if status in {408, 504} else "AI_UNAVAILABLE"
            logger.warning("Gemini returned HTTP %d", status)
            if status not in RETRYABLE_STATUS or attempt:
                raise GeminiError(code) from None
        except (TimeoutError, URLError, ConnectionError) as error:
            reason = error.reason if isinstance(error, URLError) else error
            code = "AI_TIMEOUT" if isinstance(reason, TimeoutError) else "AI_UNAVAILABLE"
            logger.warning("Gemini request failed: %s", code)
            if attempt:
                raise GeminiError(code) from None
        except (OSError, ValueError):
            raise GeminiError("AI_UNAVAILABLE") from None
        sleep(0.5)

    candidates = payload.get("candidates") or []
    parts = candidates[0].get("content", {}).get("parts", []) if candidates else []
    answer = "".join(part.get("text", "") for part in parts if not part.get("thought")).strip()
    if not answer:
        raise GeminiError("AI_NO_ANSWER")
    return answer
