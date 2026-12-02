# python3 tools/build.py <out.html> [srcdir]  — يبني ملف المنصة من src/
import sys, os
# v26 (المرحلة صفر): analytics بعد seed (دوال قراءة فقط)، وpages4 (صفحة التحليل المالي) قبل app
names = ['_pre','engine','seed','analytics','tests','exchange','importer','dataex','attachments','ui-core','forms','pages1','pages2','pages3','pages4','app']
SRC = sys.argv[2] if len(sys.argv) > 2 else 'src'
# مجلد مستخرج من نسخة منشورة قبل v26 (بلا analytics و pages4): يُبنى بترتيبه الأصلي كما هو
OPTIONAL = ['analytics', 'pages4']
if all(not os.path.exists(f'{SRC}/{n}.js') for n in OPTIONAL): names = [n for n in names if n not in OPTIONAL]
R = lambda p: open(p, encoding='utf-8').read()
parts = [R(f'{SRC}/_head.html')] + [R(f'{SRC}/{n}.js') for n in names] + [R(f'{SRC}/_tail.html')]
os.makedirs(os.path.dirname(os.path.abspath(sys.argv[1])), exist_ok=True)
open(sys.argv[1], 'w', encoding='utf-8').write('\n'.join(parts))
