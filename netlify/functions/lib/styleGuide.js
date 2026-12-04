// Felles redaksjonell skrivestil for alle AI-skrevne saker (manus fra lenke,
// lydopptak, dokumenter). To deler:
//
//  1. HÅNDVERKSREGLER i nyhetsjournalistikk-tradisjonen som Aftenposten
//     representerer (nyhetstrekanten, konkret og aktivt språk, tydelig tittel
//     med verb, informative mellomtitler, tilbakeholdent med adjektiver og
//     synsing, presis kildehenvisning) — formulert som prinsipper, ikke som
//     etterligning av noen bestemt tekst.
//  2. DRONEMAGASINETS EGEN STEMME, hentet LIVE fra dronemag.no: nyere saker
//     skrevet av de faste journalistene (ikke AI-genererte). Modellen får
//     dem som eksempler på tone, rytme og oppbygging, slik at nye saker
//     leses som en del av samme magasin.
//
// I tillegg en "redaktørrunde" (polishManuscript) som leser utkastet på nytt
// med kun ett oppdrag: gjøre teksten bedre etter reglene over UTEN å endre
// fakta, tall, navn, sitater eller kildehenvisninger.

const MAX_EXAMPLES = 4;
const MAX_EXAMPLE_CHARS = 3200;
const HUMAN_AUTHORS = /torgersen|martinsen/i; // faste journalister — ikke saker merket ChatGPT/KI
const AI_MARKER = /chat\s*gp?t|gtp|\bki\b|\bai\b/i;

var cachedExamples = null;
var cachedAt = 0;

function stripTags(s) {
  return String(s || "")
    .replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#0?39;/g, "'")
    .replace(/&laquo;/g, "«").replace(/&raquo;/g, "»").replace(/&#8211;|&ndash;/g, "–").replace(/&#8217;/g, "’")
    .replace(/&#8220;|&#8221;/g, '"').replace(/&hellip;|&#8230;/g, "…")
    .replace(/\s+/g, " ").trim();
}

// Trekker ut ingress + brødtekst (med "## " foran mellomtitler) fra en
// dronemag.no-artikkelside. Bildetekster og delingsknapper hoppes over.
function parseDronemagArticle(html) {
  var author = (html.match(/<em class="author">([\s\S]*?)<\/em>/) || [])[1];
  var ingress = (html.match(/<em class="slogan">([\s\S]*?)<\/em>/) || [])[1];
  var start = html.indexOf('<article class="text-wrap"');
  var end = html.indexOf("</article>", start);
  if (start === -1 || end === -1) return null;
  var body = html.slice(start, end);
  var afterMeta = body.indexOf('class="social-networks"');
  if (afterMeta !== -1) body = body.slice(body.indexOf("</div>", afterMeta));
  var parts = [];
  var re = /<(h2|h3|p)(?:\s[^>]*)?>([\s\S]*?)<\/\1>/gi;
  var m;
  while ((m = re.exec(body))) {
    if (/wp-caption-text/.test(m[0])) continue;
    var text = stripTags(m[2]);
    if (!text) continue;
    parts.push(m[1].toLowerCase() === "p" ? text : "## " + text);
  }
  return { author: stripTags(author), ingress: stripTags(ingress), body: parts.join("\n\n") };
}

// Nyere saker fra dronemag.no skrevet av de faste journalistene. Feiler stille
// (tom liste) — skrivereglene under gjelder uansett. Bufres i minnet en time
// slik at en batch med flere saker ikke henter dem på nytt for hver sak.
async function fetchDronemagExamples() {
  if (cachedExamples && Date.now() - cachedAt < 3600 * 1000) return cachedExamples;
  var base = (process.env.WP_DRONEMAG_URL || "https://www.dronemag.no").replace(/\/+$/, "");
  try {
    var res = await fetch(base + "/wp-json/wp/v2/posts?categories=18&per_page=24&orderby=date&order=desc&_fields=link,title");
    if (!res.ok) return [];
    var list = await res.json();
    var pages = await Promise.all(list.map(async function (p) {
      try {
        var r = await fetch(p.link, { headers: { "User-Agent": "Mozilla/5.0 (compatible; UASNorwaySaksbank/1.0)" } });
        if (!r.ok) return null;
        var a = parseDronemagArticle(await r.text());
        if (!a) return null;
        a.tittel = stripTags(p.title && p.title.rendered);
        return a;
      } catch (e) { return null; }
    }));
    var good = pages.filter(function (a) {
      return a && HUMAN_AUTHORS.test(a.author) && !AI_MARKER.test(a.author) && a.ingress &&
        a.body.length > 1400 && a.body.length < 7000;
    });
    // Variasjon: ta saker fra begge journalister om mulig.
    var picked = [], seenAuthors = {};
    good.forEach(function (a) { if (picked.length < MAX_EXAMPLES && !seenAuthors[a.author]) { picked.push(a); seenAuthors[a.author] = true; } });
    good.forEach(function (a) { if (picked.length < MAX_EXAMPLES && picked.indexOf(a) === -1) picked.push(a); });
    cachedExamples = picked.map(function (a) {
      return { tittel: a.tittel, forfatter: a.author, ingress: a.ingress, tekst: a.body.slice(0, MAX_EXAMPLE_CHARS) };
    });
    cachedAt = Date.now();
    return cachedExamples;
  } catch (err) {
    return [];
  }
}

const STYLE_PRINCIPLES = `SKRIVESTIL — nyhetsjournalistikk på norsk, i tradisjonen til de beste norske nyhetsdeskene (Aftenposten-nivå), i Dronemagasinets egen stemme:

TITTEL
- Sier konkret hva som har skjedd eller hva saken er, med subjekt og aktivt verb («Luftfartstilsynet vil la operatører søke om rammetillatelse»). 6–12 ord.
- Ikke overdriv sakens status: et forslag er et forslag, en søknad er en søknad, en høring er en høring — bruk aldri verb som antyder at noe er vedtatt, godkjent eller gjennomført når det ikke er det («søker om», «foreslår», «vil ha» — ikke «åpner», «innfører», «får»).
- Ingen clickbait, ingen tåkete kolon-titler, ingen spørsmålstitler med mindre spørsmålet er genuint sakens kjerne. Ikke gjenta ingressen ordrett.

INGRESS (1–2 setninger, maks ca. 40 ord)
- Nyhetstrekanten: det viktigste først — hvem gjør hva, og hvorfor det angår leseren nå. Ta med det ene konkrete tallet/datoen/fristen som betyr mest.
- Første avsnitt i teksten skal IKKE gjenta ingressen, men bygge videre: hvem sier/skriver dette, og hva er det nærmere innholdet.

LEDD OG UTVALG
- Første avsnitt forklarer saken på vanlig norsk for en leser som IKKE har lest dokumentet eller kilden: hva skjer, hvem er berørt, hva er det nye. Ikke begynn med «I søknaden datert …», «Dokumentet sier …» eller «Ifølge høringsnotatet …» som første ord — kilden navngis i første eller andre avsnitt, men leder ikke setningen.
- VELG UT, ikke gjengi. Et dokument på 10 sider gir ikke en sak på 10 sider. Ta med det som endrer leserens forståelse eller handlingsrom; utelat interne detaljer (delnummer, prosedyredetaljer, alle koordinater) med mindre de er selve nyheten.
- LENGDE OG DYBDE: en nyhetssak med substans er 350–600 ord (ca. 2 400–4 200 tegn); en sak med flere vinkler og rikt kildegrunnlag kan bli 600–800 ord. Skriv ALDRI en sak som bare gjengir kildeartikkelen i noen få avsnitt: bruk research-grunnlaget aktivt — bakgrunn (hva har skjedd før?), regelverket bak, tall og datoer, reaksjoner og motstridende syn, og hva det betyr for norske droneoperatører. Er grunnlaget tynt, skriv kortere og si det i kontrollpunktene — ikke fyll med luft. Praktiske opplysninger (frist, adresse, saksnummer) samles kort til slutt.
- NORSK VINKEL: gjelder saken utlandet (f.eks. Sverige, Danmark, EU, USA), forklar hva den betyr eller hvordan det er i Norge — men KUN med støtte i verifiserte kilder du har fått (f.eks. gjeldende norsk regelverk eller Luftfartstilsynet/politiet). Ingen egne antakelser om norske forhold.

BRØDTEKST
- Bygg som en omvendt pyramide: viktigst først, deretter forklaring, bakgrunn og reaksjoner. Sett det viktigste for leseren (droneoperatører, bransjen) i andre eller tredje avsnitt: «Hva betyr dette i praksis?»
- Korte avsnitt (1–3 setninger). Varier setningslengde; sikt mot under 25 ord per setning, uten å bli hakkete.
- Konkret fremfor abstrakt: navn, tall, steder, datoer, beløp. Forklar fagbegrep og forkortelser første gang (BVLOS, SORA, U-space), kort og uten å være nedlatende.
- Aktive verb, ikke substantivering og byråkratspråk («innfører» — ikke «gjennomfører en innføring av»; «søke» — ikke «inngi søknad»).
- Vær tilbakeholden med adjektiver og superlativer («spennende», «revolusjonerende», «historisk» er forbudt uten dekning). La fakta bære teksten. Ingen synsing i egen stemme.
- Sitater brukes når de sier noe faktaene ikke sier alene (mening, begrunnelse, følelse) — ikke for å gjengi fakta. Kort sitat, tydelig attribuert: «sier X, rolle».
- SITATER SKAL ALDRI FREMHEVES I OPPSETTET: ingen sitatblokker, ingen avsnitt med prefiks "> ", ingen «pull quotes». Sitatet står i et vanlig avsnitt, vevd inn i teksten med kildehenvisningen (f.eks. «Veien fra prototype til produksjon er forrædersk», sier Maja Solum, driftssjef i Ubiq Aerospace, «og mange virksomheter dør her.»). Redaksjonen har bedt om dette uttrykkelig.
- Ingen egne prognoser, forventninger eller spekulasjon («sannsynligvis», «trolig», «neste steg blir», «kan komme til å») — kun det en navngitt kilde faktisk sier om fremtiden, med kilden nevnt.
- ALDRI meta-kommentarer om materialet, manuset eller redaksjonens arbeid i selve teksten («materialet Dronemagasinet har fått oppgir ikke …», «det fremgår ikke av dokumentene vi har», «det er ikke opplyst i manuset», «som nevnt tidligere i saken»). Ordene "manuset", "artikkelen", "saken" eller "teksten" om SEG SELV skal ALDRI forekomme i tittel, ingress eller brødtekst — en ferdig sak omtaler aldri sitt eget dokument. Hull i grunnlaget hører hjemme i kontrollpunkter. Mangler en opplysning leseren trenger (f.eks. frist), skriv kort og nøytralt «Fristen er ikke opplyst» lenger ned — aldri som ingress eller mellomtittel.
- Vis usikkerhet og motstridende opplysninger åpent («det er ikke opplyst hvor mange», «kildene sier ulikt»). Skill klart mellom hva som er bekreftet, foreslått og antatt.
- Hver mellomtittel (2–4 i en middels lang sak) skal fortelle noe konkret om avsnittet under («Frist 15. november», «Gebyret settes til 4 500 kroner») — aldri generiske ord som «Bakgrunn» eller «Konklusjon».
- Avslutt med det leseren kan gjøre eller hva som skjer videre (frist, neste milepæl, hvem som bestemmer) — ikke med en oppsummering, moralisering eller floskel.

EGNE SAKER (Dronemagasinet/UAS Norway) SOM KILDE
- Når du viser til en tidligere sak fra Dronemagasinet eller UAS Norway (uten unntak): skriv en markdown-lenke i selve teksten, [lenketekst](full URL), med NØYAKTIG den URL-en du har fått oppgitt — og kildehenvis i prosa («som Dronemagasinet skrev 18. september», «Dronemagasinet har tidligere omtalt saken»). Lenketeksten skal være de ordene som beskriver henvisningen, ikke selve URL-en. Bruk KUN URL-er du faktisk har fått oppgitt; aldri oppfunne. Andre kilder (NRK, myndigheter osv.) navngis i prosa uten lenke.

BILDER OG BILDETEKSTER
- Bildetekster skal ALLTID være på norsk (bokmål), også når kilden, figuren eller bildet er på svensk, engelsk eller annet språk. Oversett; behold egennavn.
- Foto-kreditering angir KUN hvor bildet er hentet fra (nettstedet/avsenderen, f.eks. «polisen.se», «Luftfartstilsynet») — aldri ord som «produsentbilde», «illustrasjon» eller «foto:» i selve kredit-teksten.

SPRÅK
- Bokmål. Norske anførselstegn «slik». Datoer «15. november 2026», tall med mellomrom som tusenskille («4 500 kroner»), «prosent» i løpende tekst.
- Unngå anglisismer og PR-språk («game changer», «løsninger», «satsing» uten innhold). Skriv «droner» og «droneoperatører» naturlig, uten unødvendig engelsk.
- Kildehenvisning i prosa, presist og varierende: «ifølge høringsnotatet», «skriver Luftfartstilsynet», «sier X til Y».

REDAKSJONENS EGNE RETTELSER — slik Dronemagasinet-redaksjonen selv skriver tittel og ingress når de retter et AI-utkast. Lær av FORSKJELLEN; kopier aldri formuleringer eller innhold (eksemplet gjelder en bestemt sak):
Sak: foredrag på SID 2026 der Nordic Unmanned snakket om å koordinere BVLOS-flyging i delt luftrom (ruten Vestby–Skien var bare ETT eksempel, og søknaden om fareområder var på høring).
- AI-utkast, tittel: «Nordic Unmanned vil starte dronelevering i delt luftrom på Østlandet» → redaksjonens tittel: «Nordic Unmanned pekte på koordinering som BVLOS-flaskehals».
- AI-utkast, ingress: «På SID 2026 fortalte Nordic Unmanned hvordan de vil frakte gods BLOS med drone fra Vestby til Skien.» → redaksjonens ingress: «Nordic Unmanned vil frakte gods med drone fra Vestby til Skien. Langs ruten må piloten dele luftrom med småfly og helikoptre uten å kunne se sin egen drone.» (Merk: redaksjonen skrev «BVLOS» der AI-en skrev feil forkortelse; bruk bare forkortelser som kilden bruker, riktig stavet.)
Hva redaksjonen gjorde annerledes:
1. TITTELEN SIER HVA SOM FAKTISK BLE SAGT/VIST, ikke hva selskapet «vil gjøre». Ved foredrag, paneler og presentasjoner: bruk «pekte på», «viste», «advarte mot», «beskrev» + selve poenget. Ikke løft en planlagt rute eller et prosjekt til hovednyhet når foredraget handlet om noe annet — AI-utkastet overdrev og plukket feil kjerne.
2. TITTELEN LØFTER SAKENS KJERNE, gjerne som ett konkret, treffende begrep («koordinering som BVLOS-flaskehals») i stedet for en generell «vil starte …»-påstand. Kjernen er det leseren (droneoperatøren) har nytte av å vite.
3. INGRESSEN ER TO KORTE, KONKRETE SETNINGER: første setning sier hvem som gjør/skal gjøre hva (med sted/rute), andre setning gir spenningen eller konsekvensen — det som gjør saken relevant — i et bilde leseren kan se for seg («må dele luftrom med småfly og helikoptre uten å kunne se sin egen drone»). Ikke «fortalte hvordan de vil …» eller «delte erfaringer med …» som ingress — det er innpakning, ikke innhold. Tidspunkt og arrangement hører hjemme i første avsnitt, ikke nødvendigvis i ingressen.
4. BRØDTEKSTEN i samme sak viser tonen vi vil ha: første avsnitt sier hva, hvor, når og hvem som arrangerte, og kilden navngis rett etter («Luftfartstilsynets program viser at …»). Neste avsnitt oversetter til praksis: «Budskapet var at …», «I praksis må operatøren …», «For norske droneoperatører er dette kjernen …». Mellomtitler er korte påstander i hverdagsspråk («Må kunne vente når andre bruker luftrommet», «Dokumentasjon fjerner ikke koordineringsbehovet»). Verbene er nøkterne og tro mot kilden: «pekte på», «beskrev», «viste til», «skriver». Saken avsluttes med den praktiske utfordringen for norske operatører, ikke med en oppsummering.`;

// Modellene kjenner ikke dagens dato — uten den skriver de «fristen er 31.
// oktober» om en frist som er utløpt, eller «vil ha innspill» i en tittel om
// en høring som er avsluttet. Legges derfor i alle skriveprompter.
var MONTHS_NB = ["januar", "februar", "mars", "april", "mai", "juni", "juli", "august", "september", "oktober", "november", "desember"];
function todayLine() {
  var d = new Date();
  return "DAGENS DATO: " + d.getDate() + ". " + MONTHS_NB[d.getMonth()] + " " + d.getFullYear() +
    " — bruk riktig tidsform: frister og hendelser som allerede har passert omtales i fortid (og en tittel/ingress skal ikke love noe som er over, f.eks. «vil ha innspill» når fristen har gått ut).";
}

function styleExamplesBlock(examples) {
  if (!examples || !examples.length) return "";
  return "EKSEMPLER PÅ DRONEMAGASINETS EGEN SKRIVEMÅTE (nyere saker av faste journalister — bruk som mal for tone, rytme, nøkternhet og oppbygging; ikke kopier formuleringer eller innhold):\n\n" +
    examples.map(function (e, i) {
      return "[Eksempel " + (i + 1) + " — " + e.forfatter + "]\nTittel: " + e.tittel + "\nIngress: " + e.ingress + "\nTekst:\n" + e.tekst;
    }).join("\n\n———\n\n");
}

const POLISH_SCHEMA = {
  name: "redigert_sak",
  strict: true,
  schema: {
    type: "object", additionalProperties: false,
    properties: {
      tittel: { type: "string" },
      titler_alternativer: { type: "array", items: { type: "string" }, minItems: 2, maxItems: 2 },
      ingress: { type: "string" },
      hovedtekst_avsnitt: { type: "array", items: { type: "string" }, minItems: 1 },
      endringer: { type: "string", description: "1–2 setninger: hva du forbedret (til intern logg)." }
    },
    required: ["tittel", "titler_alternativer", "ingress", "hovedtekst_avsnitt", "endringer"]
  }
};

// Redaktørrunde: leser utkastet som en kritisk nyhetssjef og skriver det om
// til bedre norsk nyhetsprosa etter STYLE_PRINCIPLES — uten å endre fakta.
// Feiler stille og returnerer originalen (en mislykket polering skal aldri
// velte hele sakgenereringen).
async function polishManuscript(openaiKey, model, fields, examples, extraRules) {
  try {
    var system =
      "Du er nyhetssjef på et norsk nyhetsdesk (Aftenposten-nivå) og redigerer et førsteutkast for Dronemagasinet. Du får tittel, ingress og brødtekst. Oppdraget er å gjøre teksten vesentlig bedre nyhetsjournalistikk etter skriveprinsippene under — skarpere tittel og ingress, bedre rytme og struktur, konkrete og informative mellomtitler, færre floskler og adjektiver, tydeligere hva-betyr-dette-for-leseren.\n\n" +
      "UFRAVIKELIGE SPERRER:\n" +
      "- Du skal IKKE endre, legge til eller fjerne FAKTA: alle tall, datoer, frister, navn, steder, beløp, bestemmelser og påstander må være nøyaktig de samme som i utkastet. Ikke tilfør ny kunnskap fra egen hukommelse.\n" +
      "- Sitater (avsnitt som starter med \"> \") beholdes ordrett med samme attribusjon. Kildehenvisninger i prosa («ifølge …», «skriver …») beholdes — særlig navngivningen av kildemedium/dokument i første avsnitt.\n" +
      "- Usikkerhetsforbehold («ikke opplyst», «må avklares», «ikke bekreftet») beholdes.\n" +
      "- Bildemarkører (avsnitt som starter med \"![\") beholdes uendret og på samme sted i rekkefølgen.\n" +
      "- Tittel og ingress må ikke overdrive sakens status: forslag/søknad/høring skal ikke fremstilles som vedtatt eller besluttet. Behold verbene fra utkastet med mindre de er upresise.\n" +
      "- Mellomtitler skrives som eget avsnitt med prefiks \"## \", sitater med \"> \". Ingen klikkbare lenker eller URL-er i teksten. Fet skrift kun unntaksvis.\n" +
      "- Stram inn KUN gjentakelser, floskler og oppblåste formuleringer — ikke fjern substans, bakgrunn, regelverk, sitater eller reaksjoner. Lengden skal omtrent bevares (±10 %); aldri lengre enn originalen. ALDRI fjern tall/datoer/frister som står i tittel eller ingress, og ALDRI tilføy nye tall.\n" +
      "- Markdown-lenker til våre egne saker ([tekst](URL)) beholdes NØYAKTIG (samme URL) og med kildehenvisningen i prosa rundt.\n" +
      "- Sørg for at første avsnitt forklarer saken på vanlig norsk uten å begynne med «I søknaden…»/«Ifølge…», og at kilden navngis i første eller andre avsnitt.\n" +
      "- Finner du en selvreferanse til dokumentet selv («i manuset», «denne artikkelen», «denne saken», «i denne teksten» osv.) i utkastet: FJERN eller omskriv den aktivt som en del av redigeringen — dette skal ALDRI stå igjen i en ferdig sak.\n" +
      (extraRules ? extraRules + "\n" : "") +
      "\n" + STYLE_PRINCIPLES;

    var user =
      todayLine() + "\n\n" +
      (examples && examples.length ? styleExamplesBlock(examples) + "\n\n=====\n\n" : "") +
      "UTKAST SOM SKAL REDIGERES:\n\nTittel: " + fields.tittel + "\nIngress: " + fields.ingress + "\n\nBrødtekst (ett avsnitt per linje, blank linje mellom):\n" +
      (fields.hovedtekst_avsnitt || []).join("\n\n");

    var res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + openaiKey },
      body: JSON.stringify({
        model: model,
        messages: [{ role: "system", content: system }, { role: "user", content: user }],
        response_format: { type: "json_schema", json_schema: POLISH_SCHEMA }
      })
    });
    if (!res.ok) return { fields: fields, polished: false };
    var data = await res.json();
    var out = JSON.parse(data.choices[0].message.content);
    if (!out.tittel || !out.ingress || !out.hovedtekst_avsnitt || !out.hovedtekst_avsnitt.length) return { fields: fields, polished: false };

    // Sikkerhetsnett: redigeringen får utelate detaljer, men aldri tilføre
    // eller endre tall — og tall i tittel/ingress må bevares.
    function numbers(t) { return (String(t).match(/\d[\d\s.,]*\d|\d/g) || []).map(function (n) { return n.replace(/[\s.,]/g, ""); }).filter(function (n) { return n.length >= 2; }); }
    var origAll = numbers([fields.tittel, fields.ingress].concat(fields.hovedtekst_avsnitt || []).join(" "));
    var origKey = numbers([fields.tittel, fields.ingress].join(" "));
    var outAll = numbers([out.tittel, out.ingress].concat(out.hovedtekst_avsnitt).join(" "));
    var outFlat = [out.tittel, out.ingress].concat(out.hovedtekst_avsnitt).join(" ").replace(/[\s.,]/g, "");
    var nyeTall = outAll.filter(function (n) { return origAll.indexOf(n) === -1; });
    if (nyeTall.length) return { fields: fields, polished: false, forkastet: "nye/endrede tall: " + nyeTall.slice(0, 5).join(", ") };
    var mistet = origKey.filter(function (n) { return outFlat.indexOf(n) === -1; });
    if (mistet.length) return { fields: fields, polished: false, forkastet: "mistet nøkkeltall: " + mistet.slice(0, 5).join(", ") };
    // For mye kortere = sannsynligvis tapt innhold.
    var lenBefore = (fields.hovedtekst_avsnitt || []).join(" ").length, lenAfter = out.hovedtekst_avsnitt.join(" ").length;
    if (lenAfter < lenBefore * 0.8) return { fields: fields, polished: false, forkastet: "for mye kuttet" };
    // Selv-referanse («i manuset», «denne artikkelen» osv.) skal ALDRI stå i
    // en ferdig sak — konkret tilbakemelding, ikke bare et generelt prompt-punkt.
    var SELVREF_RE = /\b(i|inni)\s+(manuset|denne\s+(artikkelen|saken|teksten)|denne\s+manus\w*)\b/i;
    var selvrefTekst = [out.tittel, out.ingress].concat(out.hovedtekst_avsnitt).join(" ");
    if (SELVREF_RE.test(selvrefTekst)) return { fields: fields, polished: false, forkastet: "selvreferanse til manuset/saken i teksten" };
    // Lenker til egne saker må bevares (hver URL som stod i utkastet må stå i resultatet).
    var linkUrls = (fields.hovedtekst_avsnitt || []).join(" ").match(/\]\((https?:\/\/[^\s)]+)\)/g) || [];
    var outJoined = out.hovedtekst_avsnitt.join(" ");
    var mistetLenke = linkUrls.filter(function (l) { return outJoined.indexOf(l) === -1 && !/^\]\(https?:\/\/[^)]*(supabase\.co)/.test(l); });
    if (mistetLenke.length) return { fields: fields, polished: false, forkastet: "lenke til egen sak mistet" };

    // Bildemarkører og antall sitater må være bevart.
    function count(arr, re) { return (arr || []).filter(function (p) { return re.test(p); }).length; }
    if (count(out.hovedtekst_avsnitt, /^!\[/) !== count(fields.hovedtekst_avsnitt, /^!\[/) ||
        count(out.hovedtekst_avsnitt, /^> /) !== count(fields.hovedtekst_avsnitt, /^> /)) {
      return { fields: fields, polished: false, forkastet: "bildemarkører/sitater endret" };
    }

    var merged = Object.assign({}, fields, {
      tittel: out.tittel, titler_alternativer: out.titler_alternativer,
      ingress: out.ingress, hovedtekst_avsnitt: out.hovedtekst_avsnitt
    });
    return { fields: merged, polished: true, endringer: out.endringer };
  } catch (err) {
    return { fields: fields, polished: false };
  }
}

// «polisen.se» ut av en side-URL — foto-kreditering skal KUN si hvor bildet er
// hentet fra (redaksjonens krav), aldri «produsentbilde/illustrasjon».
function hostCredit(url) {
  try { return new URL(url).hostname.replace(/^www\./i, ""); } catch (e) { return ""; }
}
function cleanCredit(text) {
  return String(text || "")
    .replace(/^\s*(foto|fotograf|kilde|bilde)\s*:\s*/i, "")
    .replace(/\s*[\(\[]?\s*(produsentbilde|produsent-?\/?illustrasjon|illustrasjonsfoto|illustrasjon|arkivbilde|pressebilde)[^\)\]]*[\)\]]?/gi, "")
    .replace(/\s+/g, " ").replace(/[\s,\/–-]+$/, "").trim();
}

// Sikrer at ALLE bildetekster er på norsk (bokmål) — kilden er ofte svensk/
// engelsk og modellen kopierer av og til bildeteksten uoversatt (observert:
// svensk «Karta över områden …» på en dronemag-sak). Norsk tekst røres ikke.
// Feiler stille og beholder originalen.
async function norwegianCaptions(openaiKey, fields) {
  try {
    var items = [];
    if (fields.alt_tekst_bilde) items.push({ kind: "hoved", text: fields.alt_tekst_bilde });
    (fields.hovedtekst_avsnitt || []).forEach(function (p, i) {
      var m = String(p).match(/^!\[([^\]]*)\]\((https?:\/\/[^\s)]+)\)$/);
      if (m && m[1]) items.push({ kind: "inline", idx: i, url: m[2], text: m[1] });
    });
    if (!items.length) return fields;
    var res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + openaiKey },
      body: JSON.stringify({
        model: "gpt-5.4-mini",
        messages: [
          { role: "system", content: "Du er språkvasker. For hver bildetekst: er den allerede på norsk bokmål, returner den UENDRET. Er den på svensk, dansk, engelsk eller annet språk, oversett den til naturlig norsk bokmål (behold egennavn og fakta uendret, ikke legg til eller fjern informasjon). Returner like mange tekster som du fikk, i samme rekkefølge." },
          { role: "user", content: JSON.stringify(items.map(function (x) { return x.text; })) }
        ],
        response_format: { type: "json_schema", json_schema: { name: "bildetekster", strict: true, schema: { type: "object", additionalProperties: false, properties: { tekster: { type: "array", items: { type: "string" } } }, required: ["tekster"] } } }
      })
    });
    if (!res.ok) return fields;
    var out = JSON.parse((await res.json()).choices[0].message.content).tekster;
    if (!Array.isArray(out) || out.length !== items.length) return fields;
    var copy = Object.assign({}, fields, { hovedtekst_avsnitt: (fields.hovedtekst_avsnitt || []).slice() });
    items.forEach(function (it, k) {
      var t = String(out[k] || it.text).replace(/[\[\]\n\r]+/g, " ").trim() || it.text;
      if (it.kind === "hoved") copy.alt_tekst_bilde = t;
      else copy.hovedtekst_avsnitt[it.idx] = "![" + t + "](" + it.url + ")";
    });
    return copy;
  } catch (err) {
    return fields;
  }
}

// Fast KI-merknad som skal stå nederst i ALLE AI-produserte/-bearbeidede
// saker, i publisert innhold (ikke bare internt) — redaksjonelt krav. Holdes
// UTENFOR selve manus_hovedtekst (AI-generert/redigerbart innhold) og legges
// på deterministisk ved selve utskriften (docx: lib/manuscript.js sin
// buildDocxParagraphs, WordPress: lib/wordpress.js sin createDraftPost) —
// aldri noe AI-en selv skriver eller kan omskrive under generering/revisjon.
var AI_DISCLOSURE_LEAD = "Slik bruker vi KI:";
var AI_DISCLOSURE_P1 = "Dronemagasinet bruker kunstig intelligens som hjelp til å gjennomgå dokumenter, bearbeide kildemateriale og forberede saker.";
var AI_DISCLOSURE_P2 = "En redaksjonell medarbeider kontrollerer opplysninger mot kildene, leser gjennom og godkjenner alltid innholdet før publisering. Redaksjonen har ansvaret for det vi publiserer.";
// Som markdown-avsnitt (samme "**fet** " / "## " / "> "-konvensjon som resten
// av manusavsnittene) — én bold-leder-setning, så selve teksten i et eget avsnitt.
var AI_DISCLOSURE_PARAGRAPHS = [
  "**" + AI_DISCLOSURE_LEAD + "** " + AI_DISCLOSURE_P1,
  AI_DISCLOSURE_P2
];

module.exports = { hostCredit, cleanCredit, norwegianCaptions, todayLine, STYLE_PRINCIPLES, fetchDronemagExamples, styleExamplesBlock, polishManuscript, parseDronemagArticle, AI_DISCLOSURE_PARAGRAPHS };
