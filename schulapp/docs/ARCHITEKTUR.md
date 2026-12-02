# SchulApp – Architektur & Implementierungsplan

## Tech-Stack
| Bereich | Wahl | Begründung |
|---|---|---|
| Build/UI | **Vite + React 19 + TypeScript** | Reine Client-App, kein SSR nötig → statisch auf GitHub Pages hostbar, schneller als Next.js |
| Styling | Tailwind CSS 4, CSS-Variablen | Dark (OLED #000) / Light, Touch-Targets ≥ 48 px |
| PWA | vite-plugin-pwa (Workbox) | Installierbar, vollständig offline |
| Speicher | **Dexie (IndexedDB)** | Indizes für Fach/Lehrer/Status/Tags; Blobs getrennt von Metadaten |
| Zeichnen | **Canvas 2D + perfect-freehand** + Pointer Events | Eigene Engine statt tldraw/fabric: geringste Latenz, Vektordaten, volle Kontrolle über Druck/Palm Rejection, kleiner Bundle |
| PDF anzeigen | pdfjs-dist | Rendering + Text-Extraktion für Suche |
| PDF exportieren | pdf-lib | Striche als Vektorpfade einbetten, Links als Annotationen |
| Word | **docxtemplater + pizzip** (statt `docx`) | Füllt Platzhalter `{kw}` in der Nutzer-Vorlage und erhält deren Layout; mammoth nur für Vorschau/Import |
| Suche | FlexSearch | Volltext über Titel, Tags, Textboxen, PDF-Text, Ordner |
| Backup | fflate (ZIP) | JSON + Binärdateien |
| State | zustand | Leichtgewichtig |

## Datenmodell (`src/db/schema.ts`)
`Doc` (Notiz|PDF + Metadaten Fach/Lehrer/Datum/Status/Tags) → `Page` (Vektor-Striche, Textboxen, Formen) → `Link` (Rechteck auf Seite → Doc/Seite/URL; Backlinks per Index `toDocId`).
`BlobRec` hält PDFs und .docx-Vorlagen. `Report` speichert Ausbildungsnachweise.

## S-Pen
- `pointerType === 'pen'` zeichnet, `touch` scrollt/zoomt (Palm Rejection), `touch-action` entsprechend
- `getCoalescedEvents()` für alle Zwischenpunkte, `pressure` → Strichbreite
- S-Pen-Radierertaste (`buttons === 32`), später Tastenkürzel/Doppeltippen
- Später: Offscreen-Canvas-Layer + `desynchronized` Context für minimale Latenz

## Phasen
1. **Fundament** ✅ Gerüst, PWA, Schema, Theme, Shell, Stift/Textmarker/Radierer, Papiertypen, Filter-Sidebar
2. ✅ **Notiz-Editor** (außer Lasso): mehrere Seiten, Undo/Redo, Formen, Textfelder, Lasso, Zoom/Pan, Autosave, Cornell-Feinschliff
3. ✅ **Organisation** (Ordnerbaum mit Drag & Drop): Ordnerbaum, Fächer/Lehrer/Tags verwalten, Metadaten-Editor, Filter-Presets
4. ✅ **PDF**: Import, Seitenrendering, Annotation-Layer, Export mit pdf-lib
5. ✅ **Links** (Link-Werkzeug, Backlinks, [[Titel]]-Erwähnungen): `[[…]]`-Verlinkung, Link-Rechtecke in Notiz/PDF, Backlink-Panel, Graph-Ansicht
6. ✅ **Suche** (Strg+K, Snippets, Ordner/Fach/Lehrer/Tags/PDF-Text): FlexSearch-Index, PDF-Textextraktion, globale Suche (Cmd/Ctrl+K)
7. ✅ **Berichtsheft** (Standardvorlage + eigene .docx, Platzhalter, Mitschriften-Übernahme, Vorschau, PDF per Druck): .docx-Vorlage hochladen, Platzhalter-Erkennung, Formular (KW, Datum, Tätigkeiten, Schule, Stunden), Download .docx/PDF, Stichpunkt-Übernahme aus Wochen-Mitschriften
8. **Even G2 Export**: Notiz → kompakte Stichpunkte (Markdown/Plain, Zeichenlimit) → Zwischenablage, Share-Sheet (Web Share API), `.txt`/`.md`-Download
9. ✅ **Backup**: ZIP-Export/Import, automatische Erinnerung, persistenter Speicher
10. ✅ **Dokumentenscanner** (Kamera/Galerie → Blatterkennung, Entzerrung, Filter → PDF) und **Hefter-Design** (Register-Reiter, Heftrücken mit Ringen, Lochung)
11. **Politur**: Tablet-Tests (Tab S11 Ultra), Performance, A11y, Deployment

## Ehrliche Einschränkungen
- **Even G2**: Es ist keine öffentliche Schnittstelle für den Conversate Mode bekannt. Realistisch ist Export als sauberer Text per Zwischenablage/Share-Sheet zum Einfügen in die Even-App. Direkter Sync müsste später gegen ein offizielles SDK geprüft werden.
- **Handschrift-Suche**: Handgeschriebener Text ist nicht durchsuchbar, nur getippte Textfelder und PDF-Text (OCR optional später).
- **PDF → PDF**: Eingebettete Striche sind Vektorpfade, nicht editierbar nach Export (das Original bleibt in der App erhalten).
- **IndexedDB** kann vom Browser geräumt werden → Persistenz wird angefordert, Backup ist Pflicht-Feature.

## Cloud-Sync (Supabase, optional)
- Eigenes Supabase-Projekt des Nutzers: Tabelle `records` (generisch: table_name, uid, data jsonb, modified, deleted, server_ts) mit Row-Level-Security, privater Storage-Bucket `blobs` für PDFs/Bilder.
- Lokal: jede Zeile hat `uid` (geräteübergreifend) und `mod`; Dexie-Hooks merken Änderungen/Löschungen in der separaten DB `schulapp-sync`. Verweise werden beim Hochladen von lokalen IDs in uids übersetzt und beim Herunterladen zurück.
- Ablauf: erst holen (neuere Änderung gewinnt, Löschungen als Tombstones), dann hochladen. Automatisch beim Start, nach Änderungen, bei Online/Sichtbar und alle 2 Minuten.
- Einrichtung und SQL-Skript stehen im Dialog „☁ Cloud-Sync" (`src/features/sync/sql.ts`).
