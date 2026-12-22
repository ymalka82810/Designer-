# הופך את הכיתוב של סימן האתר לקווי מתאר (path), כדי שייצא אותו דבר במסך, בתמונה, ב-PDF ובהדפסה, בלי תלות בטעינת גופן.
# הרצה: pip install fonttools brotli, ואז python3 tools/markpath.py. את הפלט מעתיקים ל-MARK_TEXT בקובץ js/plan.js.
import os, re
from fontTools.ttLib import TTFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen

TEXT = 'עוצב בסטודיו לכרטיסים'
SIZE = 30
font = TTFont(os.path.join(os.path.dirname(__file__), '..', 'fonts', 'SuezOne-hebrew.woff2'))
latin = TTFont(os.path.join(os.path.dirname(__file__), '..', 'fonts', 'SuezOne-latin.woff2'))
k = SIZE / font['head'].unitsPerEm
x, pen_out = 0, []
for ch in reversed(TEXT):  # עברית: האות האחרונה היא השמאלית ביותר
    f = font if ord(ch) in font.getBestCmap() else latin
    g = f.getBestCmap()[ord(ch)]
    pen = SVGPathPen(f.getGlyphSet(), ntos=lambda v: re.sub(r'\.0$', '', f'{v:.1f}'))
    f.getGlyphSet()[g].draw(TransformPen(pen, (k, 0, 0, -k, x, 0)))
    pen_out.append(pen.getCommands())
    x += f['hmtx'][g][0] * k
print(f"const MARK_TEXT = {{ w: {x:.1f}, d: '{''.join(pen_out)}' }};")
