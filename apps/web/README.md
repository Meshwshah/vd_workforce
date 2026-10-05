# VD Workforce - Web Application (Ops Panel + Client Portal + Institute Portal)

## Architecture Overview

The web frontend is a single multi-role web application hosted on Cloudflare Pages / Workers Static Assets.
It serves three portal roles from a shared codebase:

1. **VD Ops Web Panel** (`OPS` role)
2. **Client Web Portal** (`CLIENT` role)
3. **Institute Portal** (`INSTITUTE` role - Phase 3 / Day 53)

## Development Timeline Alignment

- **Day 1 (Current)**: Foundation freeze, project structure, environments, database design part 1.
- **Day 5**: Website shell: login page, role-based routing, layout.
- **Day 8**: Component library and Client Management UI.

Do not implement UI components or routes ahead of schedule.
