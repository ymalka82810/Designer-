"""יוצר את ארבעת הגופנים המקוריים של האתר מתוך השלדים ב-glyphs.py.

הרצה:  pip install fonttools brotli shapely  &&  python3 tools/fontgen.py
הקבצים נכתבים ל-fonts/site-*.woff2. כל הצורות מקוריות, מחושבות מקווי שלד
ו"עט" שונה לכל גופן: עגול, חד, קולמוס רחב, ומסולסל.
"""
import math, os, re, sys
from shapely.geometry import LineString, Polygon, Point, MultiPolygon
from shapely.geometry.polygon import orient
from shapely.ops import unary_union
from shapely import affinity
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen

sys.path.insert(0, os.path.dirname(__file__))
from glyphs import HEB, LAT, DIG, PUNCT

SB = 45  # מרווח צד

# ---------- פענוח שלד ----------
def bez(p, steps):
    out = []
    for i in range(1, steps + 1):
        t = i / steps
        if len(p) == 3:
            x = (1-t)**2*p[0][0] + 2*(1-t)*t*p[1][0] + t*t*p[2][0]
            y = (1-t)**2*p[0][1] + 2*(1-t)*t*p[1][1] + t*t*p[2][1]
        else:
            x = (1-t)**3*p[0][0] + 3*(1-t)**2*t*p[1][0] + 3*(1-t)*t*t*p[2][0] + t**3*p[3][0]
            y = (1-t)**3*p[0][1] + 3*(1-t)**2*t*p[1][1] + 3*(1-t)*t*t*p[2][1] + t**3*p[3][1]
        out.append((x, y))
    return out

def parse(path, steps):
    """מחזיר (נקודות, סגור?)"""
    tok = re.findall(r'[A-Z]|-?\d+(?:\.\d+)?', path)
    if tok[0] == 'E':
        cx, cy, rx, ry = map(float, tok[1:5])
        n = max(8, steps * 4)
        pts = [(cx + rx*math.sin(2*math.pi*i/n), cy + ry*math.cos(2*math.pi*i/n)) for i in range(n+1)]
        return pts, True
    if tok[0] == 'D':
        x, y = map(float, tok[1:3])
        return [(x, y)], False
    pts, i, cmd = [], 0, None
    while i < len(tok):
        if tok[i].isalpha():
            cmd = tok[i]; i += 1
        nums = lambda k: [float(v) for v in tok[i:i+k]]
        if cmd in 'ML':
            x, y = nums(2); i += 2
            pts.append((x, y))
        elif cmd == 'Q':
            a = nums(4); i += 4
            pts += bez([pts[-1], (a[0], a[1]), (a[2], a[3])], steps)
        elif cmd == 'C':
            a = nums(6); i += 6
            pts += bez([pts[-1], (a[0], a[1]), (a[2], a[3]), (a[4], a[5])], steps)
    closed = math.dist(pts[0], pts[-1]) < 1
    return pts, closed

def unit(a, b):
    d = math.dist(a, b) or 1
    return ((b[0]-a[0])/d, (b[1]-a[1])/d)

def free_ends(strokes):
    """קצוות פתוחים שאינם נוגעים בקו אחר (כדי לקשט רק אותם)."""
    lines = [LineString(p) if len(p) > 1 else Point(p[0]) for p, _ in strokes]
    ends = []
    for k, (p, closed) in enumerate(strokes):
        if closed or len(p) < 2:
            continue
        for idx, nb in ((0, 1), (-1, -2)):
            e = p[idx]
            touching = any(j != k and lines[j].distance(Point(e)) < 20 for j in range(len(lines)))
            if not touching:
                # כיוון היציאה מהקו, ונקודה קודמת למדידת עיקול
                prev = p[nb] if idx == 0 else p[-2]
                t = unit(p[nb] if idx == 0 else p[-2], e)
                prev2 = p[min(len(p)-1, 2)] if idx == 0 else p[max(0, len(p)-3)]
                ends.append((e, t, prev2))
    return ends

# ---------- עטים ----------
def round_pen(strokes, r):
    geoms = []
    for p, closed in strokes:
        g = Point(p[0]) if len(p) == 1 else LineString(p)
        geoms.append(g.buffer(r * (1.25 if len(p) == 1 else 1), quad_segs=8))
    return unary_union(geoms)

def nib_pen(strokes, length, angle_deg, thick, dot=1.3):
    a = math.radians(angle_deg)
    dx, dy = math.cos(a)*length/2, math.sin(a)*length/2
    nx, ny = -math.sin(a)*thick/2, math.cos(a)*thick/2
    def nib(p):
        x, y = p
        return [(x-dx-nx, y-dy-ny), (x+dx-nx, y+dy-ny), (x+dx+nx, y+dy+ny), (x-dx+nx, y-dy+ny)]
    polys = []
    for p, closed in strokes:
        if len(p) == 1:
            polys.append(Point(p[0]).buffer(length*0.32*dot, quad_segs=8)); continue
        for i in range(len(p)-1):
            polys.append(Polygon(nib(p[i]) + nib(p[i+1])).convex_hull)
    return unary_union(polys)

# ---------- סגנונות ----------
def style_round(strokes):
    return round_pen(strokes, 42)

def style_sharp(strokes):
    # עט חרט בזווית 45: קצוות חתוכים באלכסון, עיקולים שבורים לפאות, וקוצים בקצוות
    r = 36
    geoms = [nib_pen([s for s in strokes if len(s[0]) > 1], 118, 45, 34)]
    for p, closed in strokes:
        if len(p) == 1:
            x, y = p[0]; s = 46
            geoms.append(Polygon([(x, y-s), (x+s, y), (x, y+s), (x-s, y)])); continue
    for e, t, _ in free_ends(strokes):
        n = (-t[1], t[0])
        tip = (e[0] + t[0]*105, e[1] + t[1]*105)
        geoms.append(Polygon([(e[0]+n[0]*r, e[1]+n[1]*r), tip, (e[0]-n[0]*r, e[1]-n[1]*r)]))
    return unary_union(geoms)

def style_quill(strokes):
    # קולמוס רחב כמו בכתב סת"ם: אופקיים עבים, אנכיים דקים
    return nib_pen(strokes, 150, 80, 18)

def style_curly(strokes):
    # כתב נטוי בקולמוס, וכל קצה פתוח מסתלסל בסלסול מתחדד שמסתיים בטיפה
    n_pts = max(1, sum(len(s) for s, _ in strokes))
    cx = sum(p[0] for s, _ in strokes for p in s) / n_pts
    cy = sum(p[1] for s, _ in strokes for p in s) / n_pts
    parts = [nib_pen(strokes, 92, 35, 30)]
    for e, t, prev in free_ends(strokes):
        cross = (e[0]-prev[0])*t[1] - (e[1]-prev[1])*t[0]
        if abs(cross) > 3:
            side = 1 if cross < 0 else -1
        else:
            n = (-t[1], t[0])
            side = -1 if (n[0]*(cx-e[0]) + n[1]*(cy-e[1])) > 0 else 1
        ang = math.atan2(t[1], t[0])
        x, y = e
        steps, total = 36, math.radians(250)
        for i in range(1, steps + 1):
            f = i / steps
            rad = 78 * (1 - 0.5*f)
            da = total / steps
            ang += side * da
            x += math.cos(ang)*rad*da; y += math.sin(ang)*rad*da
            parts.append(Point(x, y).buffer(24 - 14*f, quad_segs=6))
        parts.append(Point(x, y).buffer(19, quad_segs=8))
    g = unary_union(parts)
    return affinity.skew(g, xs=12, origin=(0, 0))

STYLES = {
    # file key: (family, style fn, sampling steps)
    'igul':    ('Igul Site',    style_round, 16, 45),
    'chod':    ('Chod Site',    style_sharp, 2, 55),
    'kulmus':  ('Kulmus Site',  style_quill, 18, 50),
    'silsul':  ('Silsul Site',  style_curly, 18, 70),
}

# ---------- בניית קובץ ----------
def to_glyph(geom, dx):
    pen = TTGlyphPen(None)
    if geom.is_empty:
        return pen.glyph()
    geom = geom.simplify(1.2)
    polys = list(geom.geoms) if isinstance(geom, MultiPolygon) else [geom]
    for poly in polys:
        if poly.is_empty or poly.area < 40:
            continue
        poly = orient(poly, sign=-1.0)  # TrueType: חוץ עם כיוון השעון
        for ring in [poly.exterior] + list(poly.interiors):
            c = [(round(x + dx), round(y)) for x, y in ring.coords[:-1]]
            dedup = [pt for k, pt in enumerate(c) if pt != c[k-1]]
            if len(dedup) < 3:
                continue
            pen.moveTo(dedup[0])
            for pt in dedup[1:]:
                pen.lineTo(pt)
            pen.closePath()
    return pen.glyph()

def build(key, out_dir):
    family, fn, steps, sb = STYLES[key]
    table = {**HEB, **LAT, **DIG, **PUNCT}
    order = ['.notdef', 'space']
    glyphs, metrics, cmap = {}, {}, {0x20: 'space', 0xA0: 'space'}
    glyphs['.notdef'] = TTGlyphPen(None).glyph(); metrics['.notdef'] = (500, 0)
    glyphs['space'] = TTGlyphPen(None).glyph(); metrics['space'] = (260, 0)
    for ch, (w, paths) in table.items():
        name = 'uni%04X' % ord(ch)
        strokes = [parse(p, steps) for p in paths]
        geom = fn(strokes)
        g = to_glyph(geom, sb)
        adv = w + 2*sb
        glyphs[name] = g
        order.append(name)
        metrics[name] = (adv, 0)
        cmap[ord(ch)] = name
    fb = FontBuilder(1000, isTTF=True)
    fb.setupGlyphOrder(order)
    fb.setupCharacterMap(cmap)
    fb.setupGlyf(glyphs)
    glyf = fb.font['glyf']
    hm = {}
    for n in order:
        g = glyf[n]
        g.recalcBounds(glyf)
        hm[n] = (metrics[n][0], getattr(g, 'xMin', 0))
    fb.setupHorizontalMetrics(hm)
    fb.setupHorizontalHeader(ascent=950, descent=-330)
    fb.setupNameTable({'familyName': family, 'styleName': 'Regular',
                       'copyright': 'Original design for the Designer card site',
                       'licenseDescription': 'Made for the Designer card site'})
    fb.setupOS2(sTypoAscender=800, sTypoDescender=-250, sTypoLineGap=0,
                usWinAscent=950, usWinDescent=330, sxHeight=400, sCapHeight=560,
                ulUnicodeRange1=(1 << 0) | (1 << 11), ulCodePageRange1=(1 << 0) | (1 << 5))
    fb.setupPost()
    fb.setupMaxp()
    os.makedirs(out_dir, exist_ok=True)
    ttf = os.path.join(out_dir, f'site-{key}.ttf')
    fb.save(ttf)
    fb.font.flavor = 'woff2'
    fb.save(os.path.join(out_dir, f'site-{key}.woff2'))
    return ttf

if __name__ == '__main__':
    out = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(__file__), '..', 'fonts')
    keys = sys.argv[2:] or list(STYLES)
    for k in keys:
        print(build(k, out))
