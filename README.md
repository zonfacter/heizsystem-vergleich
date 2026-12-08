# Heizsystem-Vergleich 4.1

Universeller Heizsystem- und Wirtschaftlichkeitsvergleich für Wohngebäude.

## Funktionsumfang (Entwicklungsstand)
- Bestehende Heizung: Gas, Öl, Pellets, Fernwärme und weitere Energieträger
- Vergleich mehrerer Modernisierungsangebote
- Verbrauchs- und Monatsprofile, PV-Überschuss und Einspeisevergütung
- Investition, Förderung, Eigenkapital und Finanzierung
- CO₂-Szenarien, Liquiditäts- und Wirtschaftlichkeitsvergleich
- JSON-Import/-Export, CSV, Druckansicht

## Lokal starten
[Rechner im Browser öffnen](https://zonfacter.github.io/heizsystem-vergleich/).

Nach dem Hochladen der vollständigen Anwendung `index.html` öffnen oder `START_WINDOWS.cmd` unter Windows ausführen. Keine Node.js-Installation erforderlich.

## Wichtiger Hinweis
Die CO₂-Werte ab 2027 sind Szenarioannahmen und keine verbindlichen gesetzlichen Jahrespreise. Ergebnisse ersetzen keine individuelle Energie-, Steuer- oder Förderberatung.

## Roadmap
1. Rechenmodell und automatische Tests erweitern
2. Förder- und Rechtsdaten mit Quellen und Gültigkeitsdatum
3. PV-/Batteriespeicher-Zeitprofile und Wärmepumpen-Heizlast
4. Optional: installierbare Offline-Web-App (PWA)

## Nutzung und Daten (4.1)

- Den Rechner im Browser öffnen. Auf einem iPhone braucht er eine vollständige Browserseite: Die Vorschau in „Dateien“ ist kein verlässlicher Startweg. Für den Start auf dem iPhone den Browser-Link oben in Safari öffnen. Die App selbst braucht keinen Serverdienst und lädt keine Berechnungsbibliotheken oder Tarife aus dem Netz.
- Browser speichern Eingaben lokal pro Adresse. Vor dem Wechsel von Gerät, Browser oder Adresse **JSON sichern** und anschließend **JSON laden**. Ein abgelehnter Import ersetzt weder das aktuelle noch das gespeicherte Profil.
- Bei einem Brennstoffwechsel rechnet die Eingabemaske Menge und Einheitspreis über den Modell-Heizwert um. Das erhält rechnerisch die eingegebene Brennstoffenergie und die variablen Kosten vor CO₂; die Werte sind kein neuer Tarif. Den Wirkungsgrad setzt die Maske auf den Vorschlag für das neue System.
- CO₂ wird bei Bestand und Angebot nur dann separat gerechnet, wenn es laut Eingabe noch nicht im Brennstoffpreis steckt. Bei älteren JSON-Angeboten ohne diese Option bleibt die bisherige Behandlung erhalten. Für den amtlichen Korridor siehe [§ 10 BEHG](https://www.gesetze-im-internet.de/behg/__10.html) (Stand 08.12.2026).
- Eine Finanzierung mit Kredit braucht eine positive ganzzahlige Laufzeit. Barwert und Liquidität unterscheiden sich: Der Restwert ist nur im Barwert enthalten. Break-even bezeichnet einen Kostenvorteil, der bis zum Ende der Betrachtung hält.

## Automatische Regressionen

`node --test tests/*.test.cjs` (Node.js nur für Entwicklung, nicht für den Rechner).
