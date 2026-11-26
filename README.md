# METHOD SPACE

FastAPI `Jas-Maman-demo-win-x64/site` бумасындағы бастапқы React интерфейсін және API-ді бір мекенжайдан береді. Тіркелу, кіру, мамандар тізімі, бұғаттау, қызмет сұрауларының журналы мен статистика MySQL 8.x деректерін қолданады. Сол сеанспен `/cabinet` бетінде профиль, құжат, өтінім және хабарламалар қолжетімді.

Осы компьютерде сайтыңызды [START.bat](Jas-Maman-demo-win-x64/START.bat) арқылы іске қосыңыз. [http://127.0.0.1:4173](http://127.0.0.1:4173) мекенжайы ашылады. `.env` файлында жергілікті MySQL 8.4.13 нұсқасы 33316 портына бапталған. MySQL деректері мен файл қоймасы `%LOCALAPPDATA%\JasMamanMySQL` ішінде сақталады. Жергілікті іске қосқыш қажет болғанда MySQL процесін өзі іске қосады.

## Жергілікті іске қосу

Python 3.11+ және Docker Compose қажет. Docker баламасы ретінде MySQL 8.x серверін қолмен дайындауға болады. DDL үшін MySQL 8.0.16 немесе одан жаңасын қолданыңыз. Compose MySQL 8.4 LTS тармағын пайдаланады.

PowerShell:

```powershell
Copy-Item .env.example .env
```

`.env` файлындағы `DB_PASSWORD`, `DB_MIGRATION_PASSWORD` және `MYSQL_ROOT_PASSWORD` үшін үш бөлек құпиясөз орнатыңыз. Compose бірінші іске қосылғанда кемінде 16 таңбадан және `A–Z a–z 0–9 _ . ~ @ % + = -` жиынынан құралған мәндерді қабылдайды. Мысалы, әр құпиясөз үшін келесі команданы жеке орындаңыз.

```powershell
python -c "from secrets import token_hex; print(token_hex(24))"
```

```powershell
docker compose up -d --wait mysql
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m alembic upgrade head
.\.venv\Scripts\python.exe -m app.run_portal
```

Браузерде `APP_ORIGIN` көрсеткен мекенжайды ашыңыз. Бірінші әкімшіні бөлек көшіру тіркелгісімен жасаңыз. Пәрмен құпиясөзді интерактивті түрде сұрайды.

```powershell
.\.venv\Scripts\python.exe -m app.create_admin admin@example.org "Жүйе әкімшісі" --username site.admin
```

## Дерекқор және құқықтар

- Қолданба `zhas_maman_app` тіркелгісіне тек `SELECT, INSERT, UPDATE` құқықтарын пайдаланады. Оның рұқсаты `zhas_maman` схемасымен шектеледі.
- Alembic бөлек `zhas_maman_migrate` тіркелгісін қолданады. Оның осы схемаға арналған құқықтары `SELECT, INSERT, UPDATE, DELETE, CREATE, ALTER, INDEX, REFERENCES`. Бастапқы миграцияның дерек жоғалтатын кері нұсқасы өшірілген.
- Docker сценарийі пайдаланушыларды жаңа томды алғаш іске қосқанда ғана жасайды. Бар MySQL сервері үшін DBA базаны `utf8mb4` және `utf8mb4_0900_ai_ci` мәндерімен жасап, тиісті хосттарға жоғарыдағы құқықтарды береді. Құпиясөзді ауыстыруды DBA серверде орындайды.
- Қашықтағы MySQL үшін `DB_SSL_CA` мәнін қойып, сервер сертификаты мен хост сәйкестігін тексеріңіз. Өндірісте HTTPS, `COOKIE_SECURE=true`, сервердің нақты `APP_ORIGIN` мәні және кері проксиде кіру мен құпиясөзді қалпына келтіру сұрауларына жиілік шегі қажет. Көшіру тіркелгісінің құпиясөзін API процесінің ортасына бермеңіз.
- Құпиясөзді қалпына келтіру үшін `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD` және `SMTP_FROM` мәндерін толтырыңыз. SMTP үшін аутентификация мен STARTTLS қолданылады.
- `UPLOAD_DIR` мәнін статикалық каталогтан бөлек тұрақты орынға қойыңыз. Операциялық жүйеде каталогқа рұқсатты API пайдаланушысы мен сақтық көшірме операторына шектеңіз. Құжат иесіне және әкімшіге файл жүктеу API арқылы қолжетімді. Үзілістен кейін файлдар мен MySQL метадеректерінің сәйкестігін тексеруге болады. Көшірме алу кезінде жазатын процестер тоқтатылуы тиіс.

## React порталы

React бастапқы коды [frontend/](frontend/) каталогында. Node.js 22.12 немесе жаңарақ нұсқасын қолданыңыз.

```powershell
cd frontend
npm ci
npm run dev
npm run build:portal
```

`npm run dev` әдепкіде дербес сынақ режимін іске қосады. `npm run build:portal` FastAPI тарататын `Jas-Maman-demo-win-x64/site` бумасын қайта құрастырады. Бұл жинақ сол мекенжайдағы HTTP API-ді қолданады және /cabinet бөліміне өтуді сақтайды.

React порталында нормативтік кітапхана, сабақ жоспары және сабақ бастау парағы бар. FastAPI PDF жасайды, жеке файлдарды `UPLOAD_DIR` каталогына, ал метадеректер мен жоспар жобаларын MySQL-ге сақтайды. [API шарты](frontend/API_CONTRACT.md#педагогические-pdf). Құжаттар мен өтінімдерге арналған `/cabinet` бұрынғы тәртіппен жұмыс істейді.

## Workbench және phpMyAdmin

MySQL 8.x қолдайтын клиентпен `.env` көрсеткен сервер мен портқа қосылыңыз. Workbench ішінде SQL Editor арқылы, phpMyAdmin ішінде Import арқылы [schema.sql](database/schema.sql) файлын **жаңа немесе бос** базаға жүктеуге болады. Қолмен импорт қолданылса, құрылымның толық сәйкестігін тексеріп, `alembic stamp 0004_workspace_activity` орындаңыз. Әдеттегі орнатуда тікелей `alembic upgrade head` жеткілікті. Бар базаны миграциялаудан бұрын көшірме жасаңыз және өзгерісті сынақ көшірмесінде тексеріңіз.

[seed.sql](database/seed.sql) оқшауланған әзірлеу ортасына арналған ойдан шығарылған жазбаларды қосады. Сценарий міндетті емес және жарияланған кіру құпиясөзін қамтымайды.

## Тексеру

Негізгі MySQL-ден бөлек жаңа Compose жобасы мен портын қолданыңыз. `.env.example` файлын `.env.test` ретінде көшіріп, `DB_PORT=33317` мәнін және сынаққа арналған жаңа құпиясөздерді енгізіңіз. Мына командалар `.env.test` мәндерін сынақ процестеріне өткізеді.

```powershell
docker compose --env-file .env.test -p zhas-maman-test up -d --wait mysql
.\.venv\Scripts\python.exe -m pip install -r requirements-test.txt
.\.venv\Scripts\python.exe -m playwright install chromium
Get-Content .env.test | Where-Object { $_ -match '^[A-Z_]+=' } | ForEach-Object {
    $name, $value = $_ -split '=', 2
    [Environment]::SetEnvironmentVariable($name, $value, 'Process')
}
.\.venv\Scripts\python.exe -m alembic upgrade head
$env:ZHAS_TEST_ENV = (Resolve-Path .env.test).Path
.\.venv\Scripts\python.exe -m pytest -q
```

Тесттер оқшауланған MySQL базасына жазба қосады. Портативті React жинағының сынағы тіркелуді, кіруді, қызмет сұрауын, статистиканы, әкімші рұқсаттарын және бұғаттаудың қайта іске қосылғаннан кейін сақталуын қамтиды. Кабинет сынағы 390 және 1440 пиксельдік терезелерде профильді, құжатты, өтінімді және хабарламаны тексереді. Қалпына келтіру сынағында пошта жіберу функциясы алмастырылады, ал токендер нақты MySQL-де тексеріледі.

[ER диаграммасы](database/ERD.md) · [Сақтық көшірме және қалпына келтіру](database/BACKUP.md)

## ЖИ көмекшісі

[Google AI Studio](https://aistudio.google.com/apikey) арқылы API кілтін жасаңыз. Сервердің жергілікті `.env` файлына `GEMINI_API_KEY` мәнін енгізіп, FastAPI-ді қайта іске қосыңыз. Қажет болса, `GEMINI_MODEL` арқылы әдепкі `gemini-3.1-flash-lite` моделін өзгертіңіз. Жүйеге кіріп, «Жас маманға көмек» бөліміндегі ЖИ көмекшісін ашыңыз.

Ортақ сайт үшін `GEMINI_API_KEY` мәнін хостингтің серверлік құпия айнымалысы ретінде бір рет орнатыңыз. Серверде MySQL миграцияларын қолданып, FastAPI-ден интерфейс пен API-ді бір HTTPS мекенжайынан беріңіз. `APP_ORIGIN` сол мекенжайға сәйкес болуы, ал `COOKIE_SECURE=true` болуы керек. Қолданушылар сол сайтқа өз тіркелгісімен кіріп, ортақ ЖИ көмекшісін пайдаланады.
