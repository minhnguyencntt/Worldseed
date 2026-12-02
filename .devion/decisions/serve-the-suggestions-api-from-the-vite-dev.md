# ADR: Serve the suggestions API from Vite middleware

## Context
The game needs to store and list player suggestions per room and object. There is no separate backend in the frontend project, and the API must work both while developing (`vite dev`) and when previewing a build (`vite preview`).

## Decision
Add a Vite plugin in `game/frontend/server/suggestionsApi.ts` that registers one request handler as middleware on both `configureServer` (dev) and `configurePreviewServer` (preview). POST stores a suggestion; GET lists suggestions for a room and object, newest first. The handler validates input (known action, prompt non-empty and at most 500 characters, valid ids, valid JSON) and answers 400 without storing anything when it is invalid. Storage goes through a database path that can be set, so tests run the handler against a temporary database. The plugin is registered in `game/frontend/vite.config.ts`.

## Consequences
- One handler serves both servers, so dev and preview behave the same and the handler is unit-testable without starting Vite.
- The API exists only where Vite runs; a production deployment on a static host will need its own implementation of the same contract.
- Validation lives on the server side in one place, so clients cannot store invalid suggestions.
- The database file becomes local state of the dev and preview servers and must be kept out of version control.