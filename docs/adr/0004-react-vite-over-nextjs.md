# ADR-0004: React and Vite over Next.js

- **Status:** Accepted
- **Context:** Roamvane is a local-first interactive client-side game served by FastAPI without SEO or SSR requirements.
- **Decision:** Use React 18+, TypeScript (strict), Vite, Tailwind CSS, Zustand, Zod, and React Router, compiled to static files served by FastAPI.
- **Consequences:** Node.js is only needed at build time, keeping the runtime container lean and eliminating a separate SSR server process.
