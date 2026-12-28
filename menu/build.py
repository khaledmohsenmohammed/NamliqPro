"""منيو نملية. التصميم المعتمد: دولاب النملية.
عدّل الأسعار في "الأسعار.json" وبعدين:  python3 menu/build.py   (الصور النهائية بتطلع في menu/final)
لكل الأفكار:  python3 menu/build.py all   (فكرة 2 و3 بيطلعوا في menu/output)"""
import json, math, os, subprocess, sys, tempfile, shutil
from concurrent.futures import ThreadPoolExecutor
D = os.path.dirname(os.path.abspath(__file__)); U = 'file://' + D + '/assets/'
CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
data = json.load(open(D + '/الأسعار.json', encoding='utf-8'))
ROSE, BLUSH, SAGE, MUL, CREAM, WOOD, WOODD = '#C96F7E', '#F7E1DE', '#7FA58A', '#4A2335', '#FFFAF8', '#D69F62', '#BF8648'
W, H = 1080, 1350
CTA, CTA2 = 'للطلب: ابعتيلنا الأصناف والعنوان', 'التوصيل جوه طنطا'
PAGES = [('العلب', ['العلب']), ('أكياس الخضار', ['أكياس الخضار']), ('الأطباق', ['الأطباق', 'منوعات'])]
ar = lambda n: ''.join('٠١٢٣٤٥٦٧٨٩'[int(c)] for c in str(n))

FONTS = ''.join(f"@font-face{{font-family:{f};font-weight:{w};src:url('{U}fonts/{n}-{s}.ttf');unicode-range:{r}}}"
    for f, w, n in (('Cairo', 600, 'cairo-600'), ('Cairo', 700, 'cairo-700'), ('Cairo', 900, 'cairo-900'), ('Lal', 400, 'lalezar-400'))
    for s, r in (('arabic', 'U+0600-06FF,U+FB50-FEFF'), ('latin', 'U+0000-00FF,U+2000-206F')))
BASE = f"""{FONTS}*{{box-sizing:border-box;margin:0;padding:0}}html,body{{width:{W}px;height:{H}px;overflow:hidden}}
body{{direction:rtl;font-family:Cairo;color:{MUL};position:relative}}.abs{{position:absolute}}.lal{{font-family:Lal;font-weight:400}}
.logo{{background:#fff;border-radius:22px;padding:8px 14px;display:flex}}.logo img{{display:block;width:100%}}"""

def icon(kind, c, s):
    k = f'stroke="{MUL}" stroke-width="5" stroke-linejoin="round" stroke-linecap="round"'
    b = {
     'box': f'<path d="M14 38H86L79 84Q78 89 73 89H27Q22 89 21 84Z" fill="#fff" {k}/><path d="M20 50Q30 43 40 50T60 50T80 50L76 80Q75 83 72 83H28Q25 83 24 80Z" fill="{c}"/><path d="M14 38H86L79 84Q78 89 73 89H27Q22 89 21 84Z" fill="none" {k}/><rect x="8" y="24" width="84" height="15" rx="7" fill="{SAGE}" {k}/>',
     'bag': f'<path d="M20 12H80L84 88Q50 94 16 88Z" fill="{CREAM}" {k}/><path d="M21 25H79" fill="none" {k}/><path d="M25 42Q50 34 75 42L78 80Q50 85 22 80Z" fill="{c}" stroke="{MUL}" stroke-width="4"/><path d="M32 50Q36 47 42 47" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" opacity=".7"/>',
     'plate': f'<path d="M8 56H92Q88 84 64 86H36Q12 84 8 56Z" fill="{SAGE}" {k}/><path d="M15 56Q20 30 38 34Q50 20 62 33Q82 30 85 56Z" fill="{c}" {k}/>',
     'kofta': f'<rect x="8" y="24" width="84" height="58" rx="12" fill="{SAGE}" {k}/>' + ''.join(f'<rect x="{18+i*23}" y="32" width="18" height="42" rx="9" fill="{c}" stroke="{MUL}" stroke-width="4"/>' for i in range(3)),
     'samosa': f'<path d="M10 80L36 26L60 80Z" fill="{c}" {k}/><path d="M44 84L70 34L93 84Z" fill="{c}" {k}/><path d="M31 56L37 66M66 62L72 71" fill="none" {k}/>',
     'pie': f'<circle cx="50" cy="52" r="39" fill="{c}" {k}/><path d="M50 52m-24 0a24 24 0 1 1 24 24a16 16 0 1 1 -14 -18a9 9 0 1 1 14 6" fill="none" {k}/>',
    }[kind]
    return f'<svg width="{s}" height="{s}" viewBox="0 0 100 100" style="flex:none">{b}</svg>'

def outl(t, size, fill=CREAM, line=MUL, sh=True, w=None):
    """عنوان بحد تخين زي شيت الشخصية"""
    w = w or size * .17
    x = f'<text x="50%" y="{size*1.02+w*.5}" text-anchor="middle" font-family="Lal" font-size="{size}" stroke-linejoin="round" paint-order="stroke" '
    a = x.replace('50%', '50.6%') + f'dy="{size*.045}" fill="{line}" stroke="{line}" stroke-width="{w*1.35}">{t}</text>' if sh else ''
    return f'<svg width="100%" height="{size*1.62}" style="overflow:visible;display:block;direction:rtl">{a}{x}fill="{fill}" stroke="{line}" stroke-width="{w}">{t}</text></svg>'

def rays(cx, cy, col, n=18):
    return ''.join(f'<path d="M{cx} {cy}L{cx+1700*math.cos(a):.0f} {cy+1700*math.sin(a):.0f}L{cx+1700*math.cos(a+math.pi/n):.0f} {cy+1700*math.sin(a+math.pi/n):.0f}Z" fill="{col}"/>' for a in [2*math.pi*i/n for i in range(n)])

def bg(inner): return f'<svg class="abs" style="inset:0" width="{W}" height="{H}">{inner}</svg>'
LOGO = f'<img src="{U}logo.png">'

# ---------- 1: دولاب النملية ----------
def shelf(page):
    title, secs = page; two = len(secs) > 1
    title = ' و'.join(['الأطباق', 'المنوعات']) if two else title
    css = f""".cell{{flex:1;display:flex;align-items:center;gap:10px;background:{CREAM};border:4px solid {MUL};border-radius:16px;padding:0 12px 0 0;overflow:hidden;min-width:0}}
    .nm{{flex:1;font-weight:900;line-height:1.16;min-width:0}}.pr{{align-self:stretch;width:116px;flex:none;background:{ROSE};color:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center;border-right:4px solid {MUL}}}
    .pr b{{font:400 {42 if two else 47}px/1 Lal;white-space:nowrap}}.pr i{{font:700 21px/1.15 Cairo;font-style:normal;white-space:nowrap}}
    .sh{{flex:1;display:flex;flex-direction:column;min-height:0}}.row{{flex:1;display:flex;gap:16px;padding:{5 if two else 9}px 16px {4 if two else 7}px;min-height:0}}
    .pl{{height:{7 if two else 9}px;background:{WOOD}}}
    .sec{{height:46px;padding-top:9px;display:flex;align-items:center;justify-content:center;background:{SAGE};color:{CREAM};font:400 38px/1 Lal;border-bottom:4px solid {MUL}}}"""
    def rows(items):
        o = ''
        for i in range(0, len(items), 2):
            c = ''
            for n, w, p, k, col in items[i:i+2]:
                c += f'<div class="cell">{icon(k, col, 62 if two else 74)}<div class="nm fit" data-max="{32 if two else 38}"><div>{n}</div></div><div class="pr"><b>{ar(p)} ج</b><i>{w}</i></div></div>'
            if len(items[i:i+2]) == 1:
                c += f'<div class="cell" style="background:{BLUSH};justify-content:center;border-style:dashed"><div style="font:400 34px/1.2 Lal;color:{ROSE};text-align:center">جاهز على طول</div></div>'
            o += f'<div class="sh"><div class="row">{c}</div><div class="pl"></div></div>'
        return o
    body = ''.join((f'<div class="sec">{s}</div>' if two else '') + rows(data[s]) for s in secs)
    grain = ''.join(f'<path d="M{x} {y}q60 -7 {l} 0" fill="none" stroke="{WOODD}" stroke-width="4" stroke-linecap="round"/>' for x, y, l in ((60, 182, 90), (930, 180, 80), (80, 204, 60), (950, 202, 50)))
    pat = ''.join(f'<circle cx="{x+(30 if (y//60)%2 else 0)}" cy="{y}" r="6" fill="{ROSE}" opacity=".28"/>' for y in range(20, 1350, 60) for x in range(0, 1100, 60))
    html = f"""<style>{BASE}{css}body{{background:{BLUSH}}}</style>{bg(pat + f'''
    <g stroke="{MUL}" stroke-width="8" stroke-linejoin="round"><path d="M28 238V150Q130 142 190 84Q290 8 540 8Q790 8 890 84Q950 142 1052 150V238Z" fill="{WOOD}"/>
    <rect x="46" y="238" width="988" height="1096" fill="{WOOD}"/><rect x="28" y="222" width="1024" height="24" rx="6" fill="{WOODD}"/></g>{grain}''')}
    <div class="abs" style="top:{22 if len(title)<8 else 40}px;left:0;right:0">{outl(title, 142 if len(title)<8 else 118 if not two else 100)}</div>
    <div class="abs" style="top:262px;left:68px;right:68px;height:928px;background:{MUL};border:5px solid {MUL};display:flex;flex-direction:column">{body}</div>
    <div class="abs" style="top:1204px;left:68px;right:68px;height:112px;background:{WOOD};border:5px solid {MUL};border-radius:10px;display:flex;align-items:center;gap:22px;padding:0 14px 0 24px">
      <div style="flex:1"><div style="font-weight:900;font-size:37px;line-height:1.25">{CTA}</div><div style="font-weight:700;font-size:28px;line-height:1.25">{CTA2}</div></div><div class="logo" style="width:158px;border:4px solid {MUL};padding:4px 10px">{LOGO}</div></div>"""
    return html

# ---------- 2: كروت بوب ----------
def pop(page, idx):
    title, secs = page; two = len(secs) > 1; big = idx == 0
    ics, bd = (104, 122) if big else (68, 102) if not two else (54, 86)
    col, ray, acc = [(ROSE, '#D8808E', SAGE), (SAGE, '#90B39A', ROSE), ('#8A4A5F', '#98586D', SAGE)][idx]
    ch = 98 if big else 78 if not two else 70
    burst = lambda s: ' '.join(f'{50+(49 if i%2 else 43)*math.cos(math.pi*i/14):.1f},{50+(49 if i%2 else 43)*math.sin(math.pi*i/14):.1f}' for i in range(28))
    css = f""".g{{display:grid;grid-template-columns:repeat(3,1fr);gap:{16 if two else 18}px 20px;min-height:0}}
    .c{{background:{CREAM};border:5px solid {MUL};border-radius:24px;box-shadow:7px 8px 0 {MUL};position:relative;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;padding:0 8px 7px;min-height:0;text-align:center}}
    .ic{{position:absolute;top:7px;right:{26 if big else 40}px}}.p{{position:absolute;top:-14px;left:-10px;width:{bd}px;height:{bd}px;display:flex;align-items:center;justify-content:center;font:400 {46 if big else 38 if not two else 33}px/1 Lal;white-space:nowrap;color:{CREAM}}}.p svg{{position:absolute;inset:0}}.p span{{position:relative}}
    .n{{font-weight:900;line-height:1.16;width:100%;height:{ch}px;display:flex;align-items:center;justify-content:center}}.w{{font-weight:700;font-size:{26 if big else 23}px;line-height:1.15;margin-top:3px;color:{ROSE if idx!=0 else '#A94E5E'}}}
    .hd{{align-self:center;background:{MUL};color:{CREAM};font:400 36px/1 Lal;border-radius:26px;padding:6px 40px 8px}}"""
    def cards(items):
        o = ''
        for n, w, p, k, c in items:
            o += f'<div class="c"><div class="ic">{icon(k, c, ics)}</div><div class="p"><svg viewBox="0 0 100 100"><polygon points="{burst(0)}" fill="{acc}" stroke="{MUL}" stroke-width="4" stroke-linejoin="round"/></svg><span>{ar(p)}<small style="font-size:.58em"> ج</small></span></div><div class="n fit" data-max="{38 if big else 34 if not two else 31}"><div>{n}</div></div><div class="w">{w}</div></div>'
        r = -len(items) % 3
        return o + (f'<div class="c" style="grid-column:span {r};background:{MUL};color:{CREAM};justify-content:center;padding:8px"><div style="font:400 {36 if r==1 else 44}px/1.15 Lal">للطلب<br>ابعتيلنا رسالة</div><div style="font-weight:700;font-size:25px;color:{BLUSH}">{CTA2}</div></div>' if r else '')
    if two:
        body = f'<div class="hd">الأطباق</div><div class="g" style="flex:2;grid-auto-rows:1fr">{cards(data[secs[0]])}</div><div class="hd">منوعات</div><div class="g" style="flex:3;grid-auto-rows:1fr">{cards(data[secs[1]])}</div>'
    else: body = f'<div class="g" style="flex:1;grid-auto-rows:1fr">{cards(data[secs[0]])}</div>'
    dots = ''.join(f'<circle cx="{x+(14 if (y//28)%2 else 0)}" cy="{y}" r="{(y-800)/550*9:.1f}" fill="{MUL}" opacity=".16"/>' for y in range(812, 1360, 28) for x in range(0, 1100, 28))
    t = 'أطباق ومنوعات' if two else title
    return f"""<style>{BASE}{css}body{{background:{col}}}</style>{bg(rays(540, 120, ray) + dots)}
    <div class="abs" style="top:{22 if two else 12 if big else 18}px;right:36px;width:710px">{outl(t, 98 if two else 136 if big else 128)}</div>
    <div class="abs logo" style="top:36px;left:38px;width:236px;border:5px solid {MUL};box-shadow:6px 7px 0 {MUL}">{LOGO}</div>
    <div class="abs" style="top:{200 if two else 232}px;left:42px;right:42px;bottom:36px;display:flex;flex-direction:column;gap:{15 if two else 18}px">{body}</div>"""

# ---------- 3: كلاسيك بالصور ----------
def classic(page, idx):
    title, secs = page; two = len(secs) > 1
    ph, sz, x, y = [('veg', 1000, -262, -392), ('molokhia', 960, -478, -32), ('kofta', 900, -330, -330)][idx]
    n = sum(len(data[s]) for s in secs)
    fs = {11: 41, 14: 37, 13: 36}.get(n, 36)
    css = f""".l{{flex:1;display:flex;align-items:center;gap:14px;min-height:0}}.nn{{font-weight:900;font-size:{fs}px;line-height:1;white-space:nowrap}}
    .ww{{font-weight:600;font-size:{fs-11}px;color:#8A6473;white-space:nowrap}}.dt{{flex:1;border-bottom:5px dotted {ROSE};opacity:.5;transform:translateY(9px);min-width:20px}}
    .pp{{font:400 {fs+15}px/1 Lal;color:#B4566A;white-space:nowrap}}.pp small{{font-size:.62em}}.st{{display:flex;align-items:center;gap:20px;font:400 48px/1 Lal;color:#4F7A5C;padding:6px 0 2px}}.st:after{{content:'';flex:1;height:4px;border-radius:2px;background:{SAGE}}}"""
    line = lambda i: f'<div class="l"><span class="nn">{i[0]}</span><span class="ww">{i[1]}</span><span class="dt"></span><span class="pp">{ar(i[2])} <small>ج</small></span></div>'
    body = ''.join((f'<div class="st">{s}</div>' if two else '') + ''.join(map(line, data[s])) for s in secs)
    t = 'الأطباق<br>والمنوعات' if two else 'أكياس<br>الخضار' if idx == 1 else title
    return f"""<style>{BASE}{css}body{{background:{CREAM}}}</style>
    {bg(f'<rect width="{W}" height="236" fill="{BLUSH}"/><circle cx="196" cy="140" r="186" fill="{SAGE}"/>')}
    <div class="abs" style="left:32px;top:-24px;width:328px;height:328px;border-radius:50%;border:10px solid {CREAM};overflow:hidden"><img src="{U}photos/{ph}.png" style="position:absolute;width:{sz*.72:.0f}px;left:{x*.72:.0f}px;top:{y*.72:.0f}px"></div>
    <div class="abs" style="right:64px;top:0;height:236px;display:flex;align-items:center;font:400 {150 if idx==0 else 98}px/1.02 Lal;color:{MUL}"><div>{t}</div></div>
    <div class="abs logo" style="left:420px;top:52px;width:226px">{LOGO}</div>
    <div class="abs" style="top:{322 if not two else 312}px;left:64px;right:64px;bottom:134px;display:flex;flex-direction:column">{body}</div>
    <div class="abs" style="bottom:0;left:0;right:0;height:112px;background:{SAGE};color:#fff;display:flex;align-items:center;justify-content:space-between;padding:0 64px"><span style="font-weight:900;font-size:39px">{CTA}</span><span style="font-weight:700;font-size:32px">{CTA2}</span></div>"""

CHECK = """<script>
// الخط بيصغر لحد ما الاسم يدخل في سطرين جوه خانته، وبعدها فحص إن مفيش حاجة مقصوصة
document.fonts.ready.then(()=>{let bad=[],min=99;const R=e=>e.getBoundingClientRect();
document.querySelectorAll('.fit').forEach(e=>{const t=e.firstElementChild,box=e.closest('.cell,.c');let f=+e.dataset.max;
 for(;f>20;f--){e.style.fontSize=f+'px';const lh=parseFloat(getComputedStyle(t).lineHeight);const n=e.classList.contains('nm')&&f<=27?3:2;if(t.offsetHeight<=lh*n+2&&t.scrollWidth<=e.clientWidth&&t.offsetHeight<=(e.classList.contains('nm')?box.clientHeight-(n==3?10:18):e.clientHeight+1))break}
 min=Math.min(min,f);if(f<=22)bad.push('small '+f+':'+t.textContent);
 const q=document.createRange();q.selectNodeContents(t);for(const a of q.getClientRects())for(const o of box.querySelectorAll('.ic,.pr,.p span')){const b=R(o);if(a.left<b.right&&b.left<a.right&&a.top+a.height*.3<b.bottom&&b.top<a.bottom-a.height*.3)bad.push('overlap:'+t.textContent)}});
document.querySelectorAll('.pr b,.pr i').forEach(e=>{const b=R(e),p=R(e.parentElement);if(b.left<p.left||b.right>p.right||b.top<p.top-2||b.bottom>p.bottom+2)bad.push('price:'+e.textContent)});
document.querySelectorAll('.l').forEach(e=>{if(e.scrollWidth>e.clientWidth+1||R(e.querySelector('.dt')).width<20)bad.push('wide:'+e.textContent)});
document.body.dataset.bad=(bad.join(' | ')||'none')+' min='+min})</script>"""
def render(job):
    d, i, html, out, tmp = job; f = f'{tmp}/{d}{i}.html'
    open(f, 'w', encoding='utf-8').write(f'<!DOCTYPE html><html lang="ar"><head><meta charset="utf-8"></head><body>{html}{CHECK}</body></html>')
    a = [CHROME, '--headless=new', f'--user-data-dir={tmp}/c{d}{i}', '--hide-scrollbars', '--allow-file-access-from-files', f'--window-size={W},{H}', '--virtual-time-budget=4000']
    dom = subprocess.run(a + ['--dump-dom', 'file://' + f], capture_output=True, text=True, timeout=60).stdout
    subprocess.run(a + ['--force-device-scale-factor=2', f'--screenshot={out}', 'file://' + f], capture_output=True, timeout=60, check=True)
    return f"{d} {i+1} مشاكل: " + (dom.split('data-bad="')[1].split('"')[0] if 'data-bad="' in dom else 'الفحص ما اشتغلش')

def main():
    tmp = tempfile.mkdtemp(); jobs = []
    final = ['منيو نملية 1 - العلب', 'منيو نملية 2 - أكياس الخضار', 'منيو نملية 3 - الأطباق والمنوعات']
    designs = [(1, lambda p, i: shelf(p), 'final')]
    if 'all' in sys.argv: designs += [(2, pop, 'output/2 - كروت بوب'), (3, classic, 'output/3 - كلاسيك بالصور')]
    for d, fn, out in designs:
        os.makedirs(f'{D}/{out}', exist_ok=True)
        jobs += [(d, i, fn(p, i), f"{D}/{out}/{final[i] if d == 1 else f'منيو نملية {i+1}'}.png", tmp) for i, p in enumerate(PAGES)]
    with ThreadPoolExecutor(3) as ex:
        for r in ex.map(render, jobs): print(r)
    shutil.rmtree(tmp, ignore_errors=True)
if __name__ == '__main__': main()
