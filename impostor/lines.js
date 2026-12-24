// Replicile povestitorului. Cele cu număr la coadă sunt variante ale aceluiași
// moment, ca să nu se repete de la o rundă la alta. Nu spun câți impostori sunt:
// numărul îl alege gazda.
export const LINES = {
  intro: 'Trageți scaunele mai aproape. Fiecare primește o carte, iar pe ea e scris același cuvânt. Dar nu pe toate. Cineva de la masă poartă o mască, și sub ea nu știe despre ce vorbiți. Uitați-vă la carte. Nu o arătați nimănui.',
  again1: 'Cărțile s-au amestecat din nou. Masca a trecut pe alt chip. Sau a rămas unde era.',
  again2: 'Lumânarea a pâlpâit, și cineva și-a schimbat chipul. Uitați-vă iar la carte.',
  clues1: 'Acum vorbiți pe rând. Un singur cuvânt fiecare. Prea limpede, și îl învață cel mascat. Prea ascuns, și veți părea voi mascați.',
  clues2: 'Pe rând, câte un cuvânt. Ascultați bine. Cine nu știe tace puțin mai mult decât ceilalți.',
  talk1: 'Ați auzit tot. Unul dintre cuvinte a fost furat de la altcineva. Întrebați-vă al cui era.',
  talk2: 'Cineva a zâmbit când nu trebuia. Vorbiți. Masca nu suportă întrebările.',
  vote1: 'Destul. Puneți degetul pe un nume. Cui îi smulgeți masca?',
  vote2: 'Lumânarea e pe sfârșite. Alegeți acum. Cine nu e de-al vostru?',
  guess: 'Masca a căzut. Dar cine a purtat-o v-a ascultat tot timpul. Dacă spune cuvântul vostru, masa rămâne a lui.',
  found1: 'A deschis gura și a spus alt cuvânt. Atât i-a trebuit. Scaunul e gol, iar masca e pe masă. Ați câștigat.',
  found2: 'Nu era cuvântul vostru. A ieșit fără să închidă ușa, iar în zăpadă nu sunt urme. Ați câștigat.',
  stolen1: 'A spus cuvântul. Încet, cu vocea unuia dintre voi. L-ați prins, dar prea târziu. Impostorul câștigă.',
  stolen2: 'Știa. Știa de la al doilea cuvânt, și v-a lăsat să vorbiți. Impostorul câștigă.',
  escaped1: 'Ați tras de mască, dar era chiar fața lui. L-ați dat afară pe unul de-al vostru. Impostorul câștigă.',
  escaped2: 'Nu purta nicio mască. A plecat plângând, iar cineva de la masă a râs. Impostorul câștigă.',
  tie: 'Nu v-ați înțeles. Cât v-ați certat, cineva și-a legat mai strâns masca. Impostorul câștigă.',
};
