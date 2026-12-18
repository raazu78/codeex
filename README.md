# Gym Coach

Use Node 24 and npm at the repository root. Run `npm ci`, copy `.env.example` to `.env.local` if needed and configure the server key. Run `npm run dev -- --hostname 127.0.0.1` and visit http://127.0.0.1:3000. You can try the guided workout builder and local camera preview without credentials.

See [the demo guide](docs/DEMO.md) for private deployment, verification, limitations and the operator script. The main app uses one realtime session for speech, text and photos. The separate camera experiment is outside the main app.
