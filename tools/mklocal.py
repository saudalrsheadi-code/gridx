# يحوّل ملف المنصة إلى نسخة تعمل دون إنترنت للاختبار والمعاينة فقط (لا تُنشر)
import sys, re, base64
src, out = sys.argv[1], sys.argv[2]; demo = len(sys.argv) > 3 and sys.argv[3] == 'demo'
h = open(src, encoding='utf-8').read()
NM = 'node_modules/'
libs = {
 'react.production.min.js': NM + 'react/umd/react.production.min.js',
 'react-dom.production.min.js': NM + 'react-dom/umd/react-dom.production.min.js',
 'htm.umd.js': NM + 'htm/dist/htm.umd.js',
 'xlsx.full.min.js': NM + 'xlsx/dist/xlsx.full.min.js'}
for key, path in libs.items():
    pat = re.compile(r'<script src="[^"]*' + re.escape(key) + r'"></script>')
    assert pat.search(h), key
    js = open(path, encoding='utf-8').read().replace('</script>', '<\\/script>')
    h = pat.sub(lambda m: '<script>' + js + '</script>', h, count=1)
fonts = ''
for w in (400, 500, 600, 700):
    b = base64.b64encode(open(NM + f'@fontsource/ibm-plex-sans-arabic/files/ibm-plex-sans-arabic-arabic-{w}-normal.woff2', 'rb').read()).decode()
    fonts += "@font-face{font-family:'IBM Plex Sans Arabic';font-weight:%d;font-display:block;src:url(data:font/woff2;base64,%s) format('woff2')}" % (w, b)
h = h.replace('</head>', '<style>' + fonts + '</style></head>', 1)
if demo: h = h.replace('<script>window.GX_CLEAN_START = true;</script>', '<script>window.GX_CLEAN_START = false;</script>')
open(out, 'w', encoding='utf-8').write(h)
