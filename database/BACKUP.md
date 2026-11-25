# MySQL пен құжаттардың сақтық көшірмесі

SQL көшірмесімен бірге `UPLOAD_DIR` каталогын сақтаңыз. Байланысты файлдар мен жолдар бір күйде болуы үшін API-ді және дерекқорға жазатын басқа процестерді тоқтатыңыз. Көшірмені шифрланған, рұқсаты шектеулі орында сақтаңыз.

## Көшірме жасау

Төменде PowerShell мысалы. Қажет болса, портты ауыстырыңыз. `backup_operator` тіркелгісін DBA бөлек дайындайды. Құпиясөз сұралғанда енгізіледі. `UPLOAD_DIR` басқа жерде болса, файл жолын өзгертіңіз.

```powershell
New-Item -ItemType Directory -Force backups | Out-Null
mysqldump --host=127.0.0.1 --port=3306 --user=backup_operator --password --single-transaction --no-tablespaces --set-gtid-purged=OFF --default-character-set=utf8mb4 --skip-add-drop-table --result-file=backups/zhas_maman.sql zhas_maman
if ($LASTEXITCODE -ne 0) { throw "MySQL backup failed" }
tar -cf backups/zhas_maman-files.tar -C private_uploads .
if ($LASTEXITCODE -ne 0) { throw "File backup failed" }
Get-FileHash backups/zhas_maman.sql, backups/zhas_maman-files.tar -Algorithm SHA256
```

Сақтық көшірме тіркелгісіне осы кестелер үшін `SELECT` қажет. Көріністер немесе триггерлер кейін қосылса, DBA тиісті қосымша рұқсаттарды бөлек береді. Көшірме құрамында тіркелгі деректері, сеанстар және `alembic_version` бар.

## Қалпына келтіру

1. Көшірмелердің хэшін тексеріңіз. Жаңа оқшауланған MySQL 8.x серверінде DBA арқылы бос `zhas_maman` базасын және бөлек қолданба пайдаланушысын жасаңыз. `schema.sql` файлын алдын ала жүктемеңіз, себебі көшірме кестелерді өзі жасайды.
2. Қалпына келтіруге арналған тіркелгімен бос базаға кіріңіз. MySQL клиентінде `SOURCE` командасы үшін көшірменің абсолют жолын қолданыңыз.

   ```text
   mysql --host=127.0.0.1 --port=3307 --user=restore_operator --password --default-character-set=utf8mb4 zhas_maman
   mysql> SOURCE C:/path/to/backups/zhas_maman.sql
   ```

3. Файл архивін тек жаңа бос каталогқа тарқатыңыз. Каталогты тек API іске қосылатын операциялық жүйе пайдаланушысы мен сақтық көшірме операторы оқи алатындай етіп шектеңіз. `UPLOAD_DIR` мәнін сол каталогқа нұсқаңыз.
4. Негізгі кестелердің жол санын және `alembic_version` мәнін салыстырыңыз. Бірнеше өтінімді ашып, құжаттың жүктелуін тексеріңіз. Қажет болса Alembic арқылы жаңартыңыз. Жұмыс ортасын қалпына келтірілген серверге бағыттау алдында деректерді оқшауланған ортада тексеріңіз. Қолданыстағы өндірістік базаның үстіне импорт жасамаңыз.
