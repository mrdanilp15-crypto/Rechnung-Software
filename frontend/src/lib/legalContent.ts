/**
 * "Deine Rechte und Pflichten" je Hilfethema (gleiche IDs wie lib/helpContent.ts): erscheinen im "?" an der Funktion und auf der Hilfeseite.
 * Zugeschnitten auf einen Kleinunternehmer (§ 19 UStG) mit 3D-Druck in Deutschland. Keine Rechtsberatung - Stand November 2026,
 * bei Änderungen der Gesetze bitte hier mitpflegen.
 */

export const LEGAL_STAND = "Stand November 2026 · keine Rechtsberatung, im Zweifel Steuerberater oder IHK fragen";

const VERZUG = "Privatkunden kommen erst durch eine Mahnung in Verzug - oder automatisch 30 Tage nach Fälligkeit und Zugang der Rechnung, wenn die Rechnung auf diese Folge hinweist (§ 286 BGB). Bei Unternehmen gilt die 30-Tage-Regel auch ohne Hinweis.";
const ZINSEN = "Verzugszinsen: bei Privatkunden 5, bei Unternehmen 9 Prozentpunkte über dem Basiszinssatz; von Unternehmen zusätzlich 40 € Pauschale (§ 288 BGB).";
const GEBUEHR = "Mahngebühren nur in Höhe deiner echten Kosten (Porto, Papier - meist 1 bis 3 €), keine Pauschale für deine Arbeitszeit.";
const AUFBEWAHRUNG = "Aufbewahren (§ 147 AO): Rechnungen und andere Buchungsbelege 8 Jahre, Bücher und Aufzeichnungen (z.B. EÜR) 10 Jahre, Geschäftsbriefe 6 Jahre - jeweils ab Ende des Kalenderjahres.";
const GPSR = "Produktsicherheit (GPSR): auf jedes Teil Hersteller (Name, Anschrift, E-Mail oder Website) und eine eindeutige Kennzeichnung wie die Artikelnummer. Nur bei sehr kleinen Teilen ausnahmsweise auf Verpackung oder Beilegzettel. Ein QR-Code allein reicht nicht.";
const LIZENZ = "Fremde 3D-Modelle (Printables, Thingiverse, MakerWorld ...) nur verkaufen, wenn die Lizenz kommerzielle Nutzung erlaubt - nicht bei \"NC\"/\"non-commercial\". Keine fremden Marken, Logos oder Figuren ohne Erlaubnis: das ist der häufigste Abmahngrund im 3D-Druck.";
const WIDERRUF = "Kauft ein Privatkunde online, per E-Mail oder Telefon, hat er 14 Tage Widerrufsrecht (§ 312g BGB). Ausnahme: Teile, die nach seinen Wünschen angefertigt werden (eigene Maße, Name, eigene Datei). Standardteile aus deinem Katalog sind widerrufbar.";
const VERPACKG = "Verpackungsgesetz: Vor dem ersten Paket an Privatkunden bei LUCID (Zentrale Stelle Verpackungsregister) registrieren und deine Versandverpackungen bei einem dualen System lizenzieren - sonst drohen Bußgeld und Abmahnung.";
const GWG = "Anschaffungen bis 800 € netto (952 € brutto) darfst du sofort voll als Ausgabe ansetzen (GWG), teurere schreibst du über die Nutzungsdauer ab (AfA). Als Kleinunternehmer ist der Bruttopreis deine Ausgabe.";
const DSGVO_DATEN = "Kundendaten (DSGVO): nur speichern, was du für Auftrag, Rechnung und Versand brauchst. Rechtsgrundlage ist die Vertragserfüllung - eine Einwilligung brauchst du dafür nicht.";

export const LEGAL: Record<string, string[]> = {
  setup: [
    "Bevor du verkaufst: Gewerbe beim Gewerbeamt anmelden und beim Finanzamt den Fragebogen zur steuerlichen Erfassung (über ELSTER) abgeben, dort die Kleinunternehmerregelung wählen.",
    "Impressum (§ 5 DDG) auf deiner Website und in jedem Shop, dazu eine Datenschutzerklärung.",
    "Alle Pflichten im Überblick: Hilfe → \"Deine Rechte und Pflichten\".",
  ],
  documents: [
    "Rechnungsnummern müssen fortlaufend und einmalig sein. Belege nicht löschen, sondern stornieren - die App markiert gelöschte Belege deshalb nur als ungültig.",
    AUFBEWAHRUNG,
  ],
  "quick-invoice": [
    "Auch die schnelle Rechnung muss alle Pflichtangaben enthalten (§ 14 UStG) - die App ergänzt sie aus Firma und Kunde. Fehlt etwas, sperrt sie das Fertigstellen.",
  ],
  quote: [
    "Ein Angebot bindet dich bis zum \"Gültig bis\"-Datum: Nimmt der Kunde rechtzeitig an, musst du zu diesem Preis liefern (§ 145 BGB). Willst du dich nicht binden, schreib \"freibleibend\" dazu.",
    "Privatkunden gegenüber immer Endpreise angeben (Preisangabenverordnung). Als Kleinunternehmer ist dein Preis ohne Umsatzsteuer automatisch der Endpreis; Versandkosten extra ausweisen.",
  ],
  order: [
    "Mit der Auftragsbestätigung steht der Vertrag: du musst liefern, der Kunde zahlen.",
    WIDERRUF,
    "Ohne Widerrufsbelehrung verlängert sich die Frist auf bis zu 12 Monate und 14 Tage.",
    "Druckst du Dateien des Kunden, lass dir bestätigen, dass er die Rechte daran hat - bei Marken- oder Urheberrechtsverletzungen kannst auch du haften.",
  ],
  production: [
    "Beim Versand an Privatkunden trägst du das Risiko, bis das Paket beim Kunden ist (§ 475 BGB): geht es verloren, lieferst du neu. Bei Unternehmen geht das Risiko mit Übergabe an den Versanddienst über.",
    VERPACKG,
    "Beilegzettel mit Herstellerangaben und Warnhinweisen ins Paket legen, wenn ein Produkt Warnhinweise hat oder das Teil zu klein für die Kennzeichnung ist.",
  ],
  invoice: [
    "Pflichtangaben (§ 14 UStG): dein Name und Anschrift, Name und Anschrift des Kunden, Steuernummer oder USt-IdNr., Rechnungsdatum, fortlaufende Nummer, Menge und Art der Leistung, Leistungsdatum und Betrag. Als Kleinunternehmer statt Umsatzsteuer der Hinweis auf § 19 UStG - setzt die App automatisch.",
    "Fertige Rechnungen darfst du nicht mehr ändern (GoBD). Fehler korrigierst du mit Rechnungskorrektur bzw. Storno.",
    "Weist du als Kleinunternehmer versehentlich Umsatzsteuer aus, schuldest du sie trotzdem dem Finanzamt (§ 14c UStG).",
    "Rechnungen an Unternehmen innerhalb von 6 Monaten nach der Leistung stellen. Bis 250 € brutto reicht eine Kleinbetragsrechnung mit weniger Angaben.",
    "Privatkunden haben 2 Jahre Gewährleistung bei Mängeln (§ 438 BGB); im ersten Jahr wird vermutet, dass der Mangel schon bei Übergabe da war (§ 477 BGB).",
  ],
  "down-payment": [
    "Erhaltene Anzahlungen in der Schlussrechnung abziehen und auf die Anzahlungsrechnungen verweisen, damit der Kunde nicht doppelt zahlt.",
    "In der EÜR zählt die Anzahlung im Jahr, in dem das Geld eingeht.",
  ],
  "delivery-note": [
    "Lieferscheine sind kein Pflichtbeleg. Seit 2025 musst du sie nicht mehr aufbewahren, sobald die Rechnung verschickt ist - außer sie dienen selbst als Buchungsbeleg.",
    "Der Block \"Produktsicherheit\" auf dem Lieferschein ergänzt die Kennzeichnung am Teil, ersetzt sie aber nicht.",
  ],
  einvoice: [
    "Seit 2025 muss jedes Unternehmen E-Rechnungen von anderen Unternehmen empfangen können (ein E-Mail-Postfach reicht).",
    "Ausstellen musst du als Kleinunternehmer keine E-Rechnung - PDF bleibt erlaubt. Behörden verlangen meist eine XRechnung mit Leitweg-ID.",
  ],
  dunning: [VERZUG, ZINSEN, GEBUEHR, "Forderungen verjähren nach 3 Jahren zum Jahresende (§ 195 BGB) - rechtzeitig vorher einen gerichtlichen Mahnbescheid beantragen."],
  "settings-dunning": [VERZUG, ZINSEN, GEBUEHR],
  recurring: [
    "Jede wiederkehrende Rechnung braucht eine eigene fortlaufende Nummer und den richtigen Leistungszeitraum - macht die App automatisch.",
    "Abos mit Privatkunden: nach der Mindestlaufzeit monatlich kündbar; bei online geschlossenen Verträgen brauchst du einen Kündigungsknopf (§ 312k BGB).",
  ],
  "send-mail": [
    "Rechnungen per E-Mail sind erlaubt. Versendete Rechnungen musst du aufbewahren.",
    "Werbung per E-Mail (Newsletter, Angebote ohne Anfrage) nur mit Einwilligung. Ausnahme: ähnliche Produkte an Bestandskunden, wenn du beim Erheben der Adresse auf das Widerspruchsrecht hingewiesen hast (§ 7 UWG).",
    "Bei einem angefragten Angebot nachzufassen ist erlaubt.",
  ],
  customers: [
    DSGVO_DATEN,
    "Kunden haben ein Recht auf Auskunft (Art. 15) und Löschung (Art. 17 DSGVO). Daten in Rechnungen musst du aber bis zum Ende der Aufbewahrungsfrist behalten.",
    "Du brauchst eine Datenschutzerklärung und musst Kunden informieren, wenn du Daten an Versanddienste weitergibst.",
  ],
  products: [
    GPSR,
    LIZENZ,
    "Privatkunden haben 2 Jahre Gewährleistung. Gegenüber Unternehmen kannst du sie per AGB auf 1 Jahr verkürzen.",
    "Werbe nur mit Eigenschaften, die das Teil wirklich hat: FDM-Drucke gelten wegen der Rillen meist nicht als lebensmittelecht.",
  ],
  produktsicherheit: [
    GPSR,
    "Dieselben Angaben, Modellnummer, Produktfoto und Warnhinweise gut sichtbar in jede Online-Anzeige. Die Anzeige ersetzt die Kennzeichnung am Teil nicht - du brauchst beides.",
    "Warnhinweise (z.B. Magnete, Kleinteile, nicht für Lebensmittel, nicht über 50 °C) müssen nicht aufs Teil: Beilegzettel oder Anzeigentext reichen.",
    "Fehlende Herstellerangaben werden aktuell oft abgemahnt (Kosten oft über 1.000 €).",
  ],
  sku: ["Die Artikelnummer ist deine eindeutige Produktkennzeichnung nach GPSR (Typ- oder Modellnummer). Präge sie mit den Herstellerangaben ins Teil, wenn Platz ist."],
  "stock-products": ["Mit EÜR musst du keine Inventur machen - der Bestand ist nur für deinen Überblick."],
  materials: [
    "Material ist in der EÜR im Jahr der Bezahlung eine Ausgabe, auch wenn es noch im Regal liegt.",
    "Eigenschaften wie \"lebensmittelecht\" oder \"UV-beständig\" nur versprechen, wenn Material und Verarbeitung sie wirklich erfüllen.",
  ],
  suppliers: ["Lieferantenrechnungen 8 Jahre aufbewahren. Bei Käufen außerhalb der EU können Zoll und Einfuhrumsatzsteuer anfallen - auch für Kleinunternehmer."],
  printers: [GWG, "Prüfe, ob deine Haftpflicht- und Hausratversicherung gewerbliches Drucken in der Wohnung abdeckt."],
  assets: [GWG, "Anlagegüter über 800 € netto gehören ins Anlagenverzeichnis - die App führt es für dich."],
  expenses: [
    "Für jede Ausgabe brauchst du einen Beleg; 8 Jahre aufbewahren.",
    "Als Kleinunternehmer bekommst du keine Vorsteuer zurück - der Bruttobetrag ist deine Ausgabe.",
    "Privat und geschäftlich genutzte Dinge nur anteilig ansetzen.",
  ],
  euer: [
    "Die EÜR (Anlage EÜR) gibst du jedes Jahr elektronisch mit der Einkommensteuererklärung ab - ohne Steuerberater bis 31. Juli des Folgejahres.",
    "Einnahmen und Ausgaben zählen in dem Jahr, in dem das Geld fließt. Ausnahme: regelmäßige Zahlungen kurz vor oder nach Silvester (10-Tage-Regel).",
    "Gewerbesteuer fällt erst an, wenn dein Gewinn 24.500 € im Jahr übersteigt.",
  ],
  tax: [
    "Kleinunternehmer (§ 19 UStG, seit 2025): Umsatz im Vorjahr höchstens 25.000 € und im laufenden Jahr höchstens 100.000 €. Überschreitest du im laufenden Jahr 100.000 €, ist schon der Umsatz, mit dem du die Grenze reißt, steuerpflichtig.",
    "Keine Umsatzsteuer-Voranmeldungen und seit 2024 in der Regel keine Umsatzsteuer-Jahreserklärung.",
    "Wer auf die Kleinunternehmerregelung verzichtet, ist 5 Jahre daran gebunden.",
  ],
  bank: [
    "Kontoauszüge sind Buchungsbelege: 8 Jahre aufbewahren.",
    "Ein eigenes Geschäftskonto ist für Einzelunternehmer keine Pflicht, aber empfohlen - manche Banken verbieten die geschäftliche Nutzung von Privatkonten.",
  ],
  archive: [
    AUFBEWAHRUNG,
    "Elektronisch erhaltene Belege (z.B. PDF-Rechnungen) musst du elektronisch aufbewahren - ein Ausdruck reicht nicht (GoBD).",
    "Belege dürfen nicht unbemerkt nachträglich geändert werden.",
  ],
  time: ["Allein musst du keine Arbeitszeit erfassen. Für Mitarbeiter bist du dazu verpflichtet (BAG 2022) - die Zeiterfassung hier erfüllt das."],
  users: [
    "Mitarbeiter sehen nur, was sie brauchen (DSGVO: Zugriff beschränken). Mit Helfern Vertraulichkeit vereinbaren.",
    "Mitarbeiter (auch Minijobber) vor Arbeitsbeginn anmelden, z.B. bei der Minijob-Zentrale.",
  ],
  security: [
    "Kundendaten musst du angemessen schützen (Art. 32 DSGVO): starkes Passwort, Zwei-Faktor-Anmeldung, Backups.",
    "Datenpanne (z.B. gehackter Zugang): innerhalb von 72 Stunden der Datenschutzbehörde melden, wenn ein Risiko für Betroffene besteht.",
  ],
  data: [
    "Backups gehören zur Pflicht, Belege lesbar aufzubewahren (GoBD).",
    "Gelöschte Kundendaten dürfen in alten Backups bleiben, solange diese nur zur Wiederherstellung dienen und regelmäßig überschrieben werden.",
  ],
  audit: ["Das Protokoll hilft beim Nachweis der Nachvollziehbarkeit nach GoBD: wer wann welchen Beleg geändert hat."],
  "settings-company": [
    "Diese Angaben stehen auf jeder Rechnung und dienen als Herstellerangabe (GPSR) - vollständige Anschrift und E-Mail sind Pflicht.",
    "Impressum (§ 5 DDG) auf deiner Website und in jedem Shop: Name, Anschrift, E-Mail, ggf. USt-IdNr.",
  ],
  "settings-templates": ["Deine Texte ersetzen keine Pflichtangaben - Pflichthinweise wie § 19 UStG fügt die App immer selbst hinzu."],
  "settings-email": ["Verschickte Rechnungen bzw. ihre PDF musst du aufbewahren. Für Werbemails gilt die Einwilligungspflicht (§ 7 UWG)."],
  connections: [
    "Verkauf über Etsy, eBay oder einen eigenen Shop: Impressum, Widerrufsbelehrung, Datenschutzerklärung und GPSR-Angaben in jeder Anzeige.",
    "Ab 30 Verkäufen oder mehr als 2.000 € im Jahr melden Plattformen deine Verkäufe ans Finanzamt (Plattformen-Steuertransparenzgesetz). Die Einnahmen gehören sowieso in deine EÜR.",
  ],
  integrations: ["Gibst du Kundendaten an andere Dienste weiter (z.B. Versand, Shop), nenne sie in deiner Datenschutzerklärung und schließe wo nötig einen Vertrag zur Auftragsverarbeitung."],
};

/** Überblick für das Hilfethema "Deine Rechte und Pflichten" */
export const LEGAL_OVERVIEW: string[] = [
  "Anmeldung: Gewerbe beim Gewerbeamt anmelden, Fragebogen zur steuerlichen Erfassung beim Finanzamt (ELSTER), Kleinunternehmerregelung wählen.",
  "Kleinunternehmer (§ 19 UStG): Vorjahr höchstens 25.000 €, laufendes Jahr höchstens 100.000 € Umsatz. Keine Umsatzsteuer auf Rechnungen, dafür der Hinweis auf § 19 UStG.",
  "Impressum (§ 5 DDG) und Datenschutzerklärung auf Website und in jedem Shop.",
  WIDERRUF,
  "Gewährleistung: 2 Jahre bei Privatkunden. Eine Garantie gibst du nur freiwillig.",
  GPSR,
  VERPACKG,
  LIZENZ,
  AUFBEWAHRUNG,
  DSGVO_DATEN,
  "Steuern: jährlich EÜR mit der Einkommensteuererklärung. Gewerbesteuer erst ab 24.500 € Gewinn im Jahr.",
];
