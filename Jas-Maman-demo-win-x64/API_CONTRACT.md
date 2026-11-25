# REST API «Жас маман»

[openapi.yaml](openapi.yaml) содержит схему OpenAPI 3.1.1 для всех 11 операций. Формат данных — UTF-8 JSON, кроме ответа 204. Серверу не требуется конкретный язык, БД или ORM. Типы клиента находятся в [src/types/api.ts](src/types/api.ts), вызовы API — в [src/services](src/services).

## Подключение

Поставляемая сборка настроена на same-origin FastAPI из родительского проекта. Запускайте её через `START.bat`. Кабинет по адресу `/cabinet` также вызывает `POST /api/service-requests` с `{"kind":"consultation"}`, `{"kind":"materials"}` или `{"kind":"planning"}`. Операция требует сессию специалиста и CSRF-токен, сохраняет запрос в MySQL и возвращает HTTP 201 с его UUID в поле `id`.

1. Разместите приложение и API под одним origin. Отдавайте API на /api/*, файлы сборки на /assets/* и index.html для клиентских маршрутов /, /register, /admin и /dashboard. Ответы API и ошибок /api/* не должны заменяться index.html.
2. В production установите VITE_USE_MOCK_API=false, оставьте VITE_API_BASE_URL пустым и выполните npm run build. Публикуйте содержимое dist.
3. Для локального backend добавьте в .env.local VITE_USE_MOCK_API=false и, например, API_PROXY_TARGET=http://127.0.0.1:8000. Перезапустите Vite. Прокси сохраняет префикс /api. Для HTTPS-окружения можно вместо прокси задать VITE_API_BASE_URL=https://api.example.edu (без /api). Эта настройка задаётся при сборке.
4. При отдельных origin разрешите только точный origin приложения, credentials, методы GET/POST/PATCH и заголовки Content-Type и X-CSRF-Token. Явно откройте X-CSRF-Token и Retry-After через Access-Control-Expose-Headers; настройте OPTIONS и Vary: Origin. Размещайте домены по возможности в пределах одного сайта либо используйте same-origin прокси для надёжной работы cookie.

## Аутентификация и права

| Метод | Путь | Успех | Условия |
| --- | --- | --- | --- |
| POST | /api/auth/login | 200 и SessionUser | identifier и password. Сервер выдаёт cookie сессии и возвращает реальную роль. |
| POST | /api/auth/register | 201 и RegisteredUser | fullName, email, username, password. Роль specialist назначает сервер. Сессия не создаётся. |
| POST | /api/auth/logout | 204 | Отзывает сессию и удаляет cookie. Идемпотентен при её отсутствии. |
| GET | /api/auth/me | 200 и SessionUser | Для гостя или истёкшей сессии возвращает 401. |
| GET | /api/admin/users | 200 и SpecialistPage | Только admin. Список специалистов. |
| GET | /api/admin/users/{id} | 200 и SpecialistDetail | Только admin. Идентификатор специалиста. |
| PATCH | /api/admin/users/{id}/status | 200 и SpecialistDetail | Только admin. Тело { "status": "active" } или { "status": "blocked" }. |
| GET | /api/admin/statistics | 200 и Statistics | Только admin. Сводка и ряд за period. |
| GET | /api/admin/statistics/top-users | 200 и массив TopUser | Только admin. До трёх специалистов за period. |
| GET | /api/admin/requests | 200 и RequestPage | Только admin. Запросы от новых к старым. |
| GET | /api/admin/users/{id}/requests | 200 и RequestPage | Только admin. История специалиста от новых к старым. |

- Аутентифицированная сессия использует непрозрачный идентификатор в cookie __Host-jas_session с атрибутами HttpOnly, Secure, Path=/ и SameSite=Lax для same-site развёртывания. Не устанавливайте Domain для __Host-. Через HTTP локально допустима отдельная development-конфигурация cookie без префикса __Host- и Secure. Идентификатор сессии не возвращается в JSON.
- GET /api/auth/me возвращает X-CSRF-Token как для 200, так и для гостевого 401. При необходимости 401 выдаёт краткоживущую анонимную cookie для привязки CSRF. Клиент держит этот токен в памяти и отправляет в X-CSRF-Token для POST и PATCH. Сервер проверяет токен, связанный с текущей сессией, и Origin. Login выдаёт новый cookie-сеанс и соответствующий токен. Logout истекает cookie и передаёт пустой X-CSRF-Token для сброса. При выдаче нового токена возвращайте его в заголовке. Обычным GET не следует менять действующий токен, чтобы параллельные запросы могли безопасно завершиться.
- Любой /api/admin/* проверяет сессию, актуальный статус аккаунта и роль admin на сервере. Специалист получает 403. Для объектов проверяйте допустимость доступа и роль целевого аккаунта независимо от знания UUID. Блокировка атомарно отзывает активные сессии цели и запрещает новый вход. Разблокировка разрешает новый вход. Смена статуса идемпотентна.
- Проверяйте все данные на сервере. Имена и почта проходят проверку и нормализацию. Логин — 3–32 символа, ASCII, нижний регистр, первый символ — буква или цифра. Уникальность email и логина должна гарантироваться атомарно. Дополнительные поля регистрации, включая role, отклоняются. Публичная регистрация создаёт только specialist. Создание admin выполняет доверенный серверный процесс.
- Для паролей используйте Argon2id с индивидуальной солью и параметрами, подобранными для сервера. Принимайте 12–128 символов, в том числе длинные фразы с буквами, цифрами и специальным символом по правилам схемы. Не обрезайте пароль и не записывайте его, хеш, cookie или CSRF-токены в ответы и журналы. Применяйте лимиты попыток входа и регистрации по аккаунту и источнику, а при 429 возвращайте Retry-After.
- Устанавливайте Cache-Control: no-store для сессии и персональных данных, HTTPS в production, X-Content-Type-Options: nosniff и CSP на оболочке SPA. Базовая CSP для same-origin включает default-src 'self', object-src 'none', base-uri 'none', frame-ancestors 'none', form-action 'self', style-src-attr 'unsafe-inline'. Последняя директива обслуживает позиционирование Recharts и длину полос рейтинга. Для отдельного API добавьте его origin в connect-src. Фиксируйте смену статуса в серверном журнале аудита с ID администратора, ID специалиста, временем и результатом.

## Списки и агрегаты

- Списки возвращают { "items": [], "total": 0, "page": 1, "limit": 20 }. Нумерация с 1, limit 1–100, total после поиска до пагинации. Страница за пределами списка возвращает пустой items. Порядок должен быть устойчивым при равенстве, например с дополнительным сравнением UUID.
- Для /users поддержите q по ФИО и логину без учёта регистра. Сортировки recent — новые первыми, name — по displayName, activity — по requestCount от большего. displayName содержит имя и фамилию там, где их можно выделить из ФИО, иначе полное имя. Элемент списка исключает email, пароль и хеш. Карточка добавляет email, lastActiveAt и todayRequestCount.
- day, week, month — последний 1, 7 и 30 календарных дней включительно по Asia/Qyzylorda (UTC+05:00). Верните точки от ранней даты к поздней, включая нули. Период применяется к points, newRegistrations и рейтингу. Счётчики totalSpecialists и totalRequests относятся ко всему времени. todayRequests и todayRequestCount относятся к текущей календарной дате.
- Рейтинг возвращает только ненулевые значения в порядке убывания requestCount, максимум три строки. Даты событий — RFC 3339 с часовым поясом, даты точек — YYYY-MM-DD. Для истории запроса возвращаются kind, status и createdAt, чтобы интерфейс использовал собственные переводы.

## Ошибки

Тело ответа с ошибкой имеет вид `{"error":{"code":"CONFLICT","fields":{"email":"emailTaken","username":"usernameTaken"}}}`. Ключи fields совпадают с именами полей запроса. Возвращайте только стабильные коды из OpenAPI, без текстов исключений, ORM-деталей и секретов. Клиент локализует сообщения на казахский и русский.

| HTTP | Значение |
| --- | --- |
| 401 | INVALID_CREDENTIALS при неверном входе, UNAUTHENTICATED для отсутствующей или отозванной сессии. |
| 403 | FORBIDDEN для недостаточных прав, ACCOUNT_BLOCKED для подтверждённого пароля заблокированной записи, CSRF_FAILED при провале CSRF. |
| 404 | NOT_FOUND для отсутствующего специалиста. |
| 409 | CONFLICT с полями emailTaken и/или usernameTaken. |
| 422 | VALIDATION_FAILED и ошибки отдельных полей при необходимости. |
| 429 | RATE_LIMITED и Retry-After. |
| 500 | INTERNAL_ERROR с нейтральным сообщением в интерфейсе. |

