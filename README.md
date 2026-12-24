# Seara de jocuri

Jocuri de grup în română, pe telefon.

- **Mafia**, 4 până la 16 jucători: noaptea dispare cineva, ziua votați.
- **Impostorul**, 3 până la 16 jucători: toți primesc același cuvânt secret, în afară de unul. Fiecare spune un indiciu, apoi votați cine se preface. Dacă e prins, impostorul mai poate câștiga ghicind cuvântul.
- **Pe frunte**, de la 2 jucători, cu un singur telefon: îl ții la frunte și ghicești cuvântul din ce explică sau mimează ceilalți. Apleci ecranul spre podea când ai ghicit, spre tavan ca să sari peste.

## Cum se joacă

La **Pe frunte** alegi categoria și apeși **Începe**. La celelalte, fiecare intră de pe telefonul lui:

1. Unul alege jocul, își scrie numele și apasă **Deschide o masă nouă**.
2. Ceilalți scanează codul QR sau scriu codul de 5 semne.
3. Gazda alege regulile și pornește jocul. Telefonul gazdei ține jocul, deci rămâne deschis pe ecran.

Pe telefon, din meniul browserului: **Adaugă pe ecranul principal**.

## Punere pe GitHub Pages

Settings → Pages → Deploy from a branch → `main`, `/ (root)`. Nu are pas de build.

## Cum e făcut

- `index.html`: lista de jocuri. Un joc nou primește folderul lui și un cartonaș aici.
- `shared/`: ce folosesc toate jocurile. `table.js` e masa (intrare, QR, povestitor), `seats.js` ține jucătorii, `net.js` leagă telefoanele, `games.js` spune după prima literă a codului la ce joc e masa.
- `mafia/engine.js`, `impostor/engine.js`: regulile. Rulează doar pe telefonul gazdei și trimit fiecăruia numai ce are voie să vadă.
- `mafia/stories.js`, `impostor/lines.js`: poveștile și replicile povestitorului.
- `impostor/words.js`: cuvintele secrete, pe categorii. Aici se adaugă altele.
- `frunte/words.js`: cuvintele de pe frunte, 6 categorii cu cel puțin 100 fiecare. `frunte/engine.js` recunoaște înclinarea telefonului. Jocul nu folosește masa sau rețeaua.
- `mafia/audio/`, `impostor/audio/`, `frunte/audio/`: replicile înregistrate, făcute cu `tools/voice.py`. Refă-le după orice schimbare de text. Dacă lipsește una, citește vocea română a telefonului.

La Mafia și Impostorul, telefoanele vorbesc prin brokeri MQTT publici (EMQX, HiveMQ, Mosquitto), cu mesaje criptate. Nu e nevoie de cont, dar brokerii sunt gratuiți și fără garanții.

Teste: `npm test`
