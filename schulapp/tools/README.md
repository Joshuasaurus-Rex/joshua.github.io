# Berichtsheft-Vorlage

`make-nachweis.py Vorlage.docx` erzeugt `src/features/report/nachweisVorlage.ts` (Word-Vorlage mit Platzhaltern).
`nachweisPdfBg.ts` enthält das leere Formular als PDF (LibreOffice-Export der Vorlage mit leeren Feldern) und die Feldpositionen
(aus einem Export mit Markern gemessen). Bei Änderung der Vorlage beide Dateien neu erzeugen.
