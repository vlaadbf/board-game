# Seara de jocuri

Jocuri de grup în română, fiecare de pe telefonul lui. Primul joc: **Mafia**, pentru 4 până la 16 jucători, cu povestitor.

## Cum se joacă

1. Unul deschide `mafia/`, își scrie numele și apasă **Deschide o masă nouă**.
2. Ceilalți scanează codul QR sau scriu codul de 5 semne.
3. Gazda alege povestea și pornește jocul. Telefonul gazdei ține jocul, deci rămâne deschis pe ecran.

Pe telefon, din meniul browserului: **Adaugă pe ecranul principal**.

## Punere pe GitHub Pages

Settings → Pages → Deploy from a branch → `main`, `/ (root)`. Nu are pas de build.

## Cum e făcut

- `index.html`: lista de jocuri. Un joc nou primește folderul lui și un cartonaș aici.
- `shared/`: ce folosesc toate jocurile (legătura dintre telefoane, cusăturile, stilul).
- `mafia/engine.js`: regulile. Rulează doar pe telefonul gazdei și trimite fiecăruia numai ce are voie să vadă.
- `mafia/stories.js`: poveștile și replicile povestitorului.
- `mafia/audio/`: replicile înregistrate, făcute cu `tools/voice.py`. Refă-le după orice schimbare de text. Dacă lipsește una, citește vocea română a telefonului.

Telefoanele vorbesc prin brokeri MQTT publici (EMQX, HiveMQ, Mosquitto), cu mesaje criptate. Nu e nevoie de cont, dar brokerii sunt gratuiți și fără garanții.

Teste: `npm test`
