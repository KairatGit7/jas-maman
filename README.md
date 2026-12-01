# METHOD SPACE

FastAPI `Jas-Maman-demo-win-x64/site` бумасындағы React интерфейсін және API-ді бір мекенжайдан береді. Тіркелу, кіру, мамандар тізімі, бұғаттау, қызмет сұрауларының журналы мен статистика MySQL 8.x деректерін қолданады.

Жаңа компьютерге орнату үшін [іске қосу нұсқаулығын](README-START.txt) қараңыз.

## Windows x64 құрылғысында архивтен іске қосу

Толық ZIP архивін тарқатып, [START.bat](START.bat) файлын ашыңыз. Архивте Python, MySQL және тәуелділіктер жиынтығы бар. Visual C++ компонентін алғаш орнату үшін Windows рұқсат сұрауы мүмкін. Іске қосқыш дерекқорды дайындап, сайтты браузерде ашады. Жаңа дерекқор мен бастапқы кіру деректері `.runtime` қалтасында сақталады. Әдепкі мекенжай — `http://127.0.0.1:4173`.

## macOS, Linux және Docker қолдайтын Windows

Docker Compose V2 мен интернетке қосылу қажет. Docker алғашқы іске қосқанда Python мен MySQL контейнерлерін жүктейді. Жинақталған интерфейс архивте және Git-те бар.

1. `.env` файлы жоқ болса, `.env.example` файлын `.env` деп көшіріңіз. `DB_PASSWORD`, `DB_MIGRATION_PASSWORD` және `MYSQL_ROOT_PASSWORD` үшін үш бөлек құпиясөз қойыңыз. Мына пәрмен үш кездейсоқ мән шығарады.

   ```sh
   docker run --rm python:3.13-slim python -c "from secrets import token_hex; print(*[token_hex(24) for _ in range(3)], sep=chr(10))"
   ```

2. Дерекқор, миграция және портал қызметтерін іске қосыңыз.

   ```sh
   docker compose --profile portal up --build -d --wait
   ```

3. Бірінші әкімшіні жасаңыз. Пәрмен кіру құпиясөзін интерактивті түрде сұрайды.

   ```sh
   docker compose --profile portal run --rm migrate python -m app.create_admin admin@example.org "Жүйе әкімшісі" --username site.admin
   ```

4. Браузерде `http://127.0.0.1:8000` ашыңыз. Бос порт қажет болса, `.env` файлында `PORTAL_PORT` пен `APP_ORIGIN` мәндерін бірге өзгертіңіз. MySQL-дің жергілікті портын `DB_PORT` арқылы таңдауға болады. Күнделікті тоқтату үшін `docker compose --profile portal down` қолданыңыз. Деректер Docker томдарында сақталады.

## Python арқылы іске қосу

Python 3.11+ және MySQL 8.x қажет. Compose көмегімен тек дерекқорды іске қосу үшін `.env` файлын алдыңғы бөлімдегідей дайындаңыз.

```sh
docker compose up -d --wait mysql
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
.venv/bin/python -m alembic upgrade head
.venv/bin/python -m app.run_portal
```

Windows PowerShell үшін виртуалды ортадағы Python жолы өзгеше.

```powershell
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

## Render Free

`render.yaml` defines a free Docker Web Service. It uses an external MySQL 8.x database or TiDB Cloud Starter in MySQL compatibility mode. Create a database and a restricted application user with `SELECT, INSERT, UPDATE`. Use a separate database administrator or migration user to run `python -m alembic upgrade head` and `python -m app.create_admin` from a trusted machine before deploying. TiDB Cloud Starter users have an instance prefix. For a TiDB migration, ensure the database has `tidb_enable_check_constraint` enabled.

Set `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER` and `DB_PASSWORD` in Render. The Blueprint uses trusted system CA certificates to verify the database connection. If your provider uses its own CA, set the certificate text in `DB_SSL_CA_PEM`. Set `GEMINI_API_KEY` there if the assistant should be available. The web service uses Render's HTTPS origin by default. For a custom domain, set `APP_ORIGIN` to its HTTPS origin.

New PDFs and uploads on Render are stored in MySQL, along with the existing portfolio attachments. To move an existing installation, import its database and copy or migrate its existing filesystem files separately. Render's free service blocks the usual SMTP ports used by password recovery.

## React порталы

React бастапқы коды [frontend/](frontend/) каталогында. Node.js 22.12 немесе жаңарақ нұсқасын қолданыңыз.

```powershell
cd frontend
npm ci
npm run dev
npm run build:portal
```

`npm run dev` әдепкіде дербес сынақ режимін іске қосады. `npm run build:portal` FastAPI тарататын `Jas-Maman-demo-win-x64/site` бумасын қайта құрастырады. Бұл жинақ сол мекенжайдағы HTTP API-ді қолданады.

React порталында нормативтік кітапхана мен сабақ жоспары бар. FastAPI PDF жасайды, жеке файлдарды `UPLOAD_DIR` каталогына, ал метадеректер мен жоспар жобаларын MySQL-ге сақтайды. [API шарты](frontend/API_CONTRACT.md#педагогические-pdf).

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

Жабық репозиторийден Windows іске қосқышы арқылы ашқанда, ЖИ ортақ кілтті автоматты оқиды. Өз кілтіңіз болса, жергілікті `.env` файлындағы `GEMINI_API_KEY` басымдық алады. Жұмыс сайтында «Тіркелу» арқылы өз маман тіркелгіңізді жасаңыз.

[Google AI Studio](https://aistudio.google.com/apikey) арқылы API кілтін жасаңыз. Сервердің жергілікті `.env` файлына `GEMINI_API_KEY` мәнін енгізіп, FastAPI-ді қайта іске қосыңыз. Қажет болса, `GEMINI_MODEL` арқылы әдепкі `gemini-3.1-flash-lite` моделін өзгертіңіз. Жүйеге кіріп, «Жас маманға көмек» бөліміндегі ЖИ көмекшісін ашыңыз.

Ортақ сайт үшін `GEMINI_API_KEY` мәнін хостингтің серверлік құпия айнымалысы ретінде бір рет орнатыңыз. Серверде MySQL миграцияларын қолданып, FastAPI-ден интерфейс пен API-ді бір HTTPS мекенжайынан беріңіз. `APP_ORIGIN` сол мекенжайға сәйкес болуы, ал `COOKIE_SECURE=true` болуы керек. Қолданушылар сол сайтқа өз тіркелгісімен кіріп, ортақ ЖИ көмекшісін пайдаланады.
