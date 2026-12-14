# SmartVAT365

Bangladesh VAT (Mushak) and accounts software. Laravel 12 + React 19 + MySQL. Runs on shared cPanel hosting and on a local Windows 10 PC. The UI and all prints are in English.

**Full project overview, features and quick start: [doc/README.md](doc/README.md)**

## Working in VS Code
1. Open this folder in VS Code and install the recommended extensions when asked (PHP Intelephense, Laravel, Tailwind CSS, ESLint, EditorConfig, Claude Code).
2. Start XAMPP's MySQL, then **Terminal → Run Task**:
   - **Start app** → http://localhost:8000 (login in `DEMO_LOGIN.txt`)
   - **Frontend: watch** while editing React files, **Frontend: build** before committing
   - **Run tests**, **Database: migrate**, **Database: backup**
   - **Deploy to vat.smartpos365.click**: commit first; it builds, uploads, migrates and checks the live site (`tools/deploy.sh`, SSH key `~/.ssh/smartvat_deploy`)
3. Claude Code reads [CLAUDE.md](CLAUDE.md) for the project rules. After each step: `python tools/docstep.py ...` updates the docs.

| Document | Contents |
|---|---|
| [doc/README.md](doc/README.md) | Features, quick start, tech stack |
| [INSTALL.md](INSTALL.md) | Installation on cPanel and Windows |
| [CLAUDE.md](CLAUDE.md) · [doc/CLAUDE.md](doc/CLAUDE.md) | Rules for working on the code, deploy and server notes |
| [doc/CHANGELOG.md](doc/CHANGELOG.md) | Version history |
| [doc/development_history.md](doc/development_history.md) | How the project was built |
| [doc/database_architecture.md](doc/database_architecture.md) | How the data model works |
| [doc/database_schema.md](doc/database_schema.md) | Every table and column |
| [doc/UI.md](doc/UI.md) | Screens, menu, routes, prints |
| [doc/chat_history.md](doc/chat_history.md) | Summary of the requirement discussion |
