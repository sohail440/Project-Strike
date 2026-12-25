# PROJECT STRIKE

Browser-based tactical FPS prototype migrated from Hatchable.

## Current source
- Frontend: `public/`
- Game engine: `public/game.js` (Three.js)
- Lobby/social UI: `public/app.js`
- API source: `api/` (currently uses Hatchable SDK)
- Database migrations: `migrations/`

## Migration status
- [x] Core frontend and game source copied from Hatchable
- [x] Lobby, styling, login/admin source, API source, and SQL migrations copied
- [ ] Replace Hatchable authentication and database SDK with Vercel-compatible services
- [ ] Move the 3D GLB model assets into this repository
- [ ] Implement persistent realtime multiplayer on a separate realtime game service
- [ ] Verify public production deployment end-to-end

The original Hatchable project remains the working reference until the Vercel migration is tested. Do not treat the current Vercel deployment as a completed playable migration yet.
