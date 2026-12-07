# Contributing to Roamvane

Thank you for helping improve Roamvane!

## Development Setup

1. Ensure Python 3.12+ and Node.js 22.13+ are installed.
2. Run `.\scripts\setup.ps1` (Windows) or `./scripts/setup.sh` (Linux/macOS), or set up the backend virtualenv and `frontend` npm dependencies manually.
3. Run tests and checks before opening a pull request:
   - Backend: `pytest`, `ruff check`, `ruff format --check`, `pyright` (or `mypy`)
   - Frontend: `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`

## Architecture Guidelines

- **Backend:** Follow Hexagonal Architecture (`domain` -> `application` -> `infrastructure` / `presentation`). The `domain` package must have zero framework or infrastructure dependencies.
- **Frontend:** Follow simplified Feature-Sliced Design (`app` -> `pages` -> `widgets` -> `features` -> `entities` -> `shared`). Lower layers must never import higher layers.
- **Security:** Never commit API keys, tokens, or SSH private keys. Never register admin/config routes on the public gameplay listener.
- **Compliance:** Do not add scraping, permanent caching of Google Maps imagery/derived coordinates, or circumvention of Google Maps attribution or billing limits.

## Pull Request Process

- Keep PRs focused and accompanied by tests (using fake Maps/Tunnel adapters where external APIs would otherwise be called).
- Update relevant documentation in `docs/` when changing APIs, protocols, or architecture.
