# Barangay Resident Records System

> A local web application for organizing barangay resident records and emergency contact information.

**Academic and educational use only.** This project was created as an academic learning project to demonstrate web application development, authentication, and database-backed record management. It is not intended for production use or as an official government records system.

## 1. Project Overview

The Barangay Resident Records System provides a digital workspace for creating user accounts and maintaining a searchable registry of residents. Signed-in users can record personal and contact details, household addresses, and emergency contact information in one place.

The current application runs locally on the computer where it is started and uses a MySQL database.

## 2. Project Objectives

- Make barangay resident information easier to organize and find.
- Keep resident and emergency contact details together in a digital registry.
- Provide account registration, sign-in, and password recovery flows.
- Apply server-side validation and basic safeguards while demonstrating how a database-backed web application works.
- Serve as a foundation for academic study and future development.

## 3. Technologies Used

- **Python** — backend HTTP server and application logic
- **HTML5, CSS, and vanilla JavaScript** — user interface and browser interactions
- **MySQL** — persistent account and resident-record storage
- **MySQL Connector/Python** — Python-to-MySQL connectivity
- **python-dotenv** — loading local environment configuration
- **Google reCAPTCHA v2** — bot verification during account registration and sign-in
- **SMTP over TLS** — email delivery for one-time passwords (OTP)

## 4. Currently Implemented Features

- Account registration with email, profile, address, password, and security-question details
- Email OTP verification for registration and sign-in
- Sign-in using a username or email address
- Forgot-password flow with emailed OTP and security-question verification
- Resident registry dashboard with record counts and a search field
- Add, view, edit, and delete resident records
- Resident profile details, including date of birth, age calculated from birth date, contact information, and address
- Optional emergency contact details and additional notes
- Server-side field validation and responsive browser interface

## 5. Planned Features

These are possible future improvements and are **not currently implemented**:

- Role-based access for administrators and staff
- Audit history for resident-record changes
- Secure data export and reporting
- Documented backup, recovery, and retention workflows
- Production deployment support, including HTTPS and operational monitoring

## 6. Database Structure

The MySQL blueprint is in [`DATABASE/schema.sql`](DATABASE/schema.sql). It creates the `barangay_records` database and these tables:

| Table | Purpose |
| --- | --- |
| `users` | Account credentials, profile and address details, and privacy-consent timestamp |
| `sessions` | Hashed session-token references, account links, and session expiry |
| `residents` | Resident profile, contact details, address, emergency contact, notes, and timestamps |
| `auth_questions` | Account security-question keys and hashed answers |
| `login_attempts` | Sign-in attempt records used for login throttling |
| `pending_otps` | Temporary OTP verification and password-reset state |

The backend also creates any missing tables when it starts. The database itself must exist first; import the schema before launching the application.

## 7. Project Directory Structure

```text
SystemSample/
├── BACKEND/
│   ├── app.py
│   ├── requirements.txt
│   └── .env                
├── DATABASE/
│   └── schema.sql
├── FRONTEND/
│   ├── assets/
│   │   └── barangay-hall-background.png
│   ├── index.html
│   ├── script.js
│   └── styles.css
└── README.md
```

## 8. Installation and Setup

### Prerequisites

- Python 3.10 or later
- MySQL Server, or MySQL provided by a local development bundle such as XAMPP
- A Google reCAPTCHA v2 checkbox site key and secret key
- SMTP credentials for sending OTP emails

### Set up the database

1. Start the MySQL service.
2. Import and run `DATABASE/schema.sql` using phpMyAdmin, MySQL Workbench, or another MySQL client. This creates the `barangay_records` database and its tables.

### Install Python dependencies

From the project root in PowerShell:

```powershell
py -3 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r BACKEND\requirements.txt
```

### Configure local settings

Create or update `BACKEND\.env` with settings for your local MySQL instance, reCAPTCHA secret, and SMTP account. For example:

```dotenv
MYSQL_HOST=127.0.0.1
MYSQL_PORT=3306
MYSQL_USER=root
MYSQL_PASSWORD=
MYSQL_DATABASE=barangay_records

RECAPTCHA_SECRET_KEY=your-recaptcha-secret

SMTP_HOST=smtp.gmail.com
SMTP_PORT=465
SMTP_USER=your-account@gmail.com
SMTP_APP_PASSWORD=your-email-app-password
```

Use the matching reCAPTCHA **site key** in the frontend form configuration. The backend requires `RECAPTCHA_SECRET_KEY` for registration and sign-in. Registration, sign-in, and password recovery send OTP emails, so configure valid SMTP credentials as well. Keep real credentials in your local configuration only; never commit them.

### Run the application

```powershell
python BACKEND\app.py
```

Open [http://127.0.0.1:8000](http://127.0.0.1:8000) in your browser. The server currently binds to `127.0.0.1` and is intended for local development.

## 9. Security Measures

The application currently includes:

- Password hashing with PBKDF2-HMAC-SHA256 and a unique random salt per account
- Hashed OTP and session-token values in the database
- Short-lived OTP verification and session expiry
- Login-attempt tracking with escalating temporary sign-in cooldowns
- Google reCAPTCHA verification on the server
- Server-side input validation and a request-body size limit
- `HttpOnly` and `SameSite=Strict` session cookies
- Content Security Policy and additional browser security headers
- A local-only server binding to reduce network exposure by default

These measures are not a guarantee of production security. The configured session idle timeout is currently very short for development and should be reviewed before any broader deployment.

## 10. Privacy and Data Protection

The Philippines' **Republic Act No. 10173**, or the **Data Privacy Act of 2012**, governs the processing of personal information by the government and private sector, subject to the law and its implementing rules. It requires personal data to be handled according to the principles of transparency, legitimate purpose, and proportionality, and provides rights to data subjects. See the [official text of RA 10173](https://www.officialgazette.gov.ph/2012/08/15/republic-act-no-10173/).

Resident records may contain personal or sensitive personal information. Although the application records account privacy consent, that feature alone does not establish compliance with RA 10173. This academic prototype has not undergone a legal or privacy compliance assessment and does not provide a complete privacy program. For demonstrations and testing, use fictional data; do not enter real resident information or expose the application or database to a public network.

Before any real-world use, the organization responsible for processing the data should assess its obligations under RA 10173 and its implementing rules, provide appropriate privacy notices, establish a lawful basis and defined purposes for processing, limit collection and retention to what is necessary, protect records with appropriate organizational, physical, and technical safeguards, and establish procedures for handling data-subject requests and personal data breaches. Seek advice from a qualified privacy professional or legal counsel; this README is not legal advice.

## 11. Development and Version Control

- Keep changes in focused Git commits and use branches for larger features.
- Do not commit `BACKEND\.env`, passwords, API secrets, or real resident data.
- Review changes before pushing them to a remote repository.
- Treat the planned features above as future work until they are implemented and tested.
