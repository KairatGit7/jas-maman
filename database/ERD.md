# «Жас маман» деректер моделі

```mermaid
erDiagram
    users ||--|| user_profiles : profile
    users ||--o{ applications : submits
    users o|--o{ applications : decides
    users ||--o{ documents : uploads
    applications ||--o{ documents : contains
    documents ||--o| document_reviews : receives
    users ||--o{ document_reviews : reviews
    users ||--o{ notifications : receives
    users ||--o{ audit_logs : acts
    users ||--o{ password_reset_tokens : owns
    users ||--o{ login_sessions : owns
    users ||--o{ service_requests : creates

    users {
        bigint id PK
        varchar public_id UK
        varchar username UK
        varchar email UK
        varchar password_hash
        varchar role
        varchar status
        datetime last_active_at
        int session_version
    }
    user_profiles {
        bigint user_id PK, FK
        varchar full_name
        varchar phone
        varchar city
        varchar language
    }
    applications {
        bigint id PK
        bigint user_id FK
        bigint decided_by FK
        varchar title
        text statement
        varchar status
    }
    documents {
        bigint id PK
        bigint user_id FK
        bigint application_id FK
        varchar storage_key UK
        varchar original_name
        varchar content_type
        int size_bytes
    }
    document_reviews {
        bigint id PK
        bigint document_id FK, UK
        bigint reviewer_id FK
        varchar decision
        varchar note
    }
    notifications {
        bigint id PK
        bigint user_id FK
        varchar message
        datetime read_at
    }
    audit_logs {
        bigint id PK
        bigint actor_id FK
        varchar action
        varchar subject_type
        bigint subject_id
    }
    password_reset_tokens {
        varchar digest PK
        bigint user_id FK
        datetime expires_at
        datetime used_at
    }
    login_sessions {
        varchar digest PK
        bigint user_id FK
        int version
        datetime expires_at
        datetime revoked_at
    }
    service_requests {
        bigint id PK
        varchar public_id UK
        bigint user_id FK
        varchar kind
        varchar status
        datetime created_at
    }
```

Құжаттың мазмұны жеке сақтау орнында, ал кездейсоқ файл кілті мен метадеректері MySQL-де сақталады. Аудит нысанының түрі мен идентификаторы бірге индекстелген. Қолданба өтінімнің иесін тексереді және құжат жүктеу, құжатты тексеру мен өтінімге шешім шығару кезінде бір өтінім жолын құлыптайды.
