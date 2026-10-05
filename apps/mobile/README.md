# VD Workforce - Employee Mobile App (Flutter)

## Architecture Overview

The Employee Mobile App is built in Flutter (Android first, iOS compatible), strictly consuming the Cloudflare Workers backend APIs over HTTPS.

## Authentication & Security

- Phone Number + OTP login with rate limiting and secure session binding.
- Hardware-backed token storage (`flutter_secure_storage`).
- Zero direct database access; all interactions mediated by Cloudflare Workers API.

## Development Timeline Alignment

- **Day 1 (Current)**: Foundation freeze, project structure, environments, database design part 1.
- **Day 6**: Flutter project setup, navigation, API client, secure storage.
- **Day 7**: Mobile login screens (mobile number + OTP) integrated end-to-end.

Do not initialize Flutter codebase ahead of Day 6.
