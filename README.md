# Barangay Resident Record System

A local Python and MySQL application for maintaining resident records and emergency contacts.

## Run locally

1. Start MySQL in XAMPP and create a database named `barangay_records` in phpMyAdmin.
2. Install Python 3.10 or later and the MySQL driver:

   ```powershell
   py -3 -m pip install -r BACKEND\requirements.txt
   ```

3. From the project folder run:

   ```powershell
   py -3 BACKEND\app.py
   ```

4. Open [http://127.0.0.1:8000](http://127.0.0.1:8000), then create an account.

Registration requires a name, birthdate, privacy consent, and these residential address fields: Purok / Street, Barangay, Municipality / City, Province, Country, and ZIP Code. Purok / Street accepts 3–50 letters, digits, and single spaces; the other place names are 2–50 letters and spaces and are saved in title case; ZIP Code is exactly four digits. Middle name and name extension are optional, and age is calculated from birthdate. Existing MySQL tables receive the registration columns automatically when the app starts; the unused `house_block_lot`, `street`, and `purok_sitio_subdivision` columns are removed during that migration.

Resident records include optional age (calculated from date of birth), gender, civil status, occupation, email, and phone details. Emergency contacts can also include an email address and contact address. Resident and emergency-contact names cannot contain numbers; phone numbers accept 7–15 digits. Existing MySQL `residents` tables are updated with the additional profile columns at startup.

The app automatically creates its tables (`users`, `sessions`, `residents`, `auth_questions`, `login_attempts`, and `pending_otps`) in the MySQL database on first run. By default it connects to `127.0.0.1:3306` as `root` with no password, matching a common local XAMPP setup. Configure a non-default MySQL connection in PowerShell before starting the app:

```powershell
$env:MYSQL_HOST = "127.0.0.1"
$env:MYSQL_PORT = "3306"
$env:MYSQL_USER = "root"
$env:MYSQL_PASSWORD = "your-mysql-password"
$env:MYSQL_DATABASE = "barangay_records"
py -3 BACKEND\app.py
```

The previous SQLite database is no longer used.

## Google reCAPTCHA

The sign-in and registration forms use Google's reCAPTCHA v2 "I'm not a robot" checkbox, with verification performed by the Python server. The public site key is set in `FRONTEND\index.html`. In the Google reCAPTCHA admin console, configure a v2 checkbox key and allow `localhost` and `127.0.0.1` for local development.

Set the secret key in the same PowerShell session used to launch the app:

```powershell
$env:RECAPTCHA_SECRET_KEY = "your-new-recaptcha-secret"
py -3 BACKEND\app.py
```

The secret is never stored in the project. Google verification remains disabled until `RECAPTCHA_SECRET_KEY` is configured; sign-in and registration will fail closed with a setup error otherwise. A secret key was included in chat, so revoke it in Google reCAPTCHA and use a newly generated key.

## Idle session timeout

The idle timeout is configured in `BACKEND\app.py` with `IDLE_SESSION_SECONDS`. It is currently set to 15 minutes; use `10` for a 10-second test. The browser and server use the same setting, and recent activity renews the session.

## Email OTP configuration

Email OTP is required for registration, every sign-in, and password recovery. Configure Gmail delivery with these variables before starting the server:

Password recovery verifies the emailed OTP first, then the saved security answers, before allowing a new password and confirmation.

```powershell
$env:SMTP_USER = "your-account@gmail.com"
$env:SMTP_APP_PASSWORD = "your-16-character-app-password"
py -3 BACKEND\app.py
```

Do not place the app password in source files or commit it to a repository. If an app password was shared in chat or another public channel, revoke it and create a replacement in your Google Account security settings.

## Project layout

- `BACKEND\app.py` — local web server, authentication, API, and MySQL initialization
- `BACKEND\requirements.txt` — Python MySQL driver dependency
- `FRONTEND\index.html` — sign-in, registration, and resident registry screens
- `FRONTEND\styles.css` — layout and responsive styles
- `FRONTEND\script.js` — browser interactions and API requests
- `FRONTEND\assets\barangay-hall-background.png` — user dashboard background

## Privacy and deployment

This starter is intended for local development and demonstrations. It binds only to `127.0.0.1` and is not production-ready for real resident data or network access. Before using it with actual personal information, have the deployment reviewed and add appropriate HTTPS, approved-user onboarding, access controls, audit logging, backups, and a retention policy. The current registration flow lets anyone who can reach the local app create an account, and accounts share the same registry.
