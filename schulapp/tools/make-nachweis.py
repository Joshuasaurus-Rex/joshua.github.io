#!/usr/bin/env python3
"""Baut aus der Original-Vorlage (Vorlage.docx) die App-Vorlage mit {Platzhaltern}.
Aufruf: python3 -I tools/make-nachweis.py Vorlage.docx  → schreibt src/features/report/nachweisVorlage.ts"""
import base64, copy, io, sys, zipfile
from lxml import etree

W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'
ns = {'w': W}
q = lambda t: '{%s}%s' % (W, t)

src = sys.argv[1]
zin = zipfile.ZipFile(src)
root = etree.fromstring(zin.read('word/document.xml'))
tbl = root.find('w:body/w:tbl', ns)
rows = tbl.findall('w:tr', ns)
cells = lambda r: rows[r].findall('w:tc', ns)

# Unterschriften/Tinte der Beispielvorlage entfernen
for r in list(root.iter(q('r'))):
    if r.find('w:drawing', ns) is not None or r.find('w:pict', ns) is not None or r.find('{http://schemas.openxmlformats.org/markup-compatibility/2006}AlternateContent') is not None:
        r.getparent().remove(r)
for ac in list(root.iter('{http://schemas.openxmlformats.org/markup-compatibility/2006}AlternateContent')):
    ac.getparent().remove(ac)

def rpr_of(tc):
    r = tc.find('.//w:r/w:rPr', ns)
    if r is not None: return copy.deepcopy(r)
    p = tc.find('.//w:p/w:pPr/w:rPr', ns)
    return copy.deepcopy(p) if p is not None else etree.Element(q('rPr'))

def set_text(tc, text, rpr=None, para=0):
    p = tc.findall('w:p', ns)[para]
    rpr = rpr if rpr is not None else rpr_of(tc)
    for r in p.findall('w:r', ns): p.remove(r)
    r = etree.SubElement(p, q('r')); r.append(copy.deepcopy(rpr))
    t = etree.SubElement(r, q('t')); t.text = text; t.set('{http://www.w3.org/XML/1998/namespace}space', 'preserve')

rp_text = rpr_of(cells(3)[1]); rp_hours = rpr_of(cells(7)[-1])
ppr_text = copy.deepcopy(cells(3)[1].find('w:p/w:pPr', ns))
def norm_ppr(tc):  # einheitliche Absatzformatierung (die Beispielvorlage hat je Tag leicht abweichende Formate)
    p = tc.find('w:p', ns); old = p.find('w:pPr', ns)
    if old is not None: p.remove(old)
    p.insert(0, copy.deepcopy(ppr_text))
# Kopf
set_text(cells(0)[3], '{name}')
# Abteilung steht in einer verschachtelten Tabelle der Namenszelle
inner = cells(0)[3].find('.//w:tbl//w:tc', ns)
rp_abt = rpr_of(cells(0)[3]); b0 = etree.SubElement(rp_abt, q('b')); b0.set(q('val'), '0')
set_text(inner, '{abteilung}', rp_abt)
set_text(cells(1)[3], '{von_kurz}'); set_text(cells(1)[5], '{bis_kurz}'); set_text(cells(1)[7], '{jahr}')
# Tage
for d, key in enumerate(['mo', 'di', 'mi', 'do', 'fr']):
    base = 3 + 5 * d
    for i in range(4):
        c = cells(base + i)
        norm_ppr(c[1]); set_text(c[1], '{%s%d}' % (key, i + 1), rp_text)
        set_text(c[2], '{%s%d_h}' % (key, i + 1), rp_hours)
    set_text(cells(base + 4)[-1], '{%s_std}' % key, rp_hours)
set_text(cells(28)[-1], '{stunden_gesamt}', rpr_of(cells(28)[-1]))
# Bemerkungen (Kasten links) und Datum Auszubildender
norm_ppr(cells(31)[2]); set_text(cells(31)[2], '{bemerkungen}', rp_text)
set_text(cells(41)[1], '{datum}', rpr_of(cells(41)[1]))
# Unterschrift des Auszubildenden (Bild wird beim Erzeugen eingesetzt)
norm_ppr(cells(40)[2]); set_text(cells(40)[2], '{unterschrift}', rp_text)
# Reste der Tinten-Beispiele in Zeilen 40/41
for ri in (41,):
    for ci, c in enumerate(cells(ri)):
        if ci in (2,) and ''.join(c.itertext()).strip(): 
            for p in c.findall('w:p', ns):
                for r in p.findall('w:r', ns): p.remove(r)

out = io.BytesIO()
with zipfile.ZipFile(out, 'w', zipfile.ZIP_DEFLATED) as zo:
    for it in zin.infolist():
        data = zin.read(it.filename)
        if it.filename == 'word/document.xml': data = etree.tostring(root, xml_declaration=True, encoding='UTF-8', standalone=True)
        zo.writestr(it, data)
open(sys.argv[2] if len(sys.argv) > 2 else 'nachweis.docx', 'wb').write(out.getvalue())
b64 = base64.b64encode(out.getvalue()).decode()
open('src/features/report/nachweisVorlage.ts', 'w').write('/* Automatisch erzeugt von tools/make-nachweis.py – nicht von Hand ändern. */\nexport const NACHWEIS_B64 = \'' + b64 + '\';\n')
print('ok', len(out.getvalue()))
