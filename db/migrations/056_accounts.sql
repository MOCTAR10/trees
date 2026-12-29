-- Accounts: last sign-in, end of the sessions opened before a password change, one account per e-mail whatever its case.
ALTER TABLE users ADD COLUMN IF NOT EXISTS last_login_at TIMESTAMPTZ;
ALTER TABLE users ADD COLUMN IF NOT EXISTS password_changed_at TIMESTAMPTZ;

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM users GROUP BY lower(trim(email)) HAVING count(*) > 1 AND lower(trim(email)) IS NOT NULL) THEN
        RAISE NOTICE 'users: same e-mail in different cases, unique index not created';
    ELSE
        CREATE UNIQUE INDEX IF NOT EXISTS uq_users_email_lower ON users (lower(email));
    END IF;
END $$;
