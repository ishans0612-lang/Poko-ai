# POKO — Phase 1 (visual prototype)
Static PWA: no build step, no backend, no keys.
Run locally (service workers need http://localhost or HTTPS):
    cd poko && python3 -m http.server 8080   # open http://localhost:8080
Structure: index.html, css/styles.css, js/app.js (UI), js/chat-service.js (the single seam for a future API), sw.js, manifest.webmanifest, icons/.
Future API: implement the same `reply(message)` async generator in chat-service.js and export it as `chat`.
