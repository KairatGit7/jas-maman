-- Optional fictional records for a disposable development database.
-- The sample account has no known password. Use site registration to test sign-in.
USE zhas_maman;
SET NAMES utf8mb4;
START TRANSACTION;

INSERT INTO users (public_id, username, email, password_hash, `role`)
SELECT UUID(), 'fictional.applicant', 'fictional.applicant@example.com',
       '$argon2id$v=19$m=65536,t=3,p=4$yCKaQwvWQrUXBifuIWxIRA$ErWLbMjzA6z0+p69Hf2WVWhOTaJ2/hgjC4i0f3k/X3Q',
       'applicant'
WHERE NOT EXISTS (SELECT 1 FROM users
                  WHERE email = 'fictional.applicant@example.com' OR username = 'fictional.applicant');

SET @demo_user = IF(ROW_COUNT() = 1, LAST_INSERT_ID(), NULL);

INSERT INTO user_profiles (user_id, full_name, city, language)
SELECT @demo_user, 'Әсем Үлгіқызы', 'Өскемен · Усть-Каменогорск · Oskemen', 'kk'
WHERE @demo_user IS NOT NULL;

INSERT INTO applications (user_id, title, statement)
SELECT @demo_user, 'Сынақ өтінімі · Учебная заявка · Sample application',
       'Демонстрациялық жазба. Fictional development data.'
WHERE @demo_user IS NOT NULL;

COMMIT;
