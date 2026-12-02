# python3 tools/split.py <index.html> <outdir>  — يستخرج ملفات المصدر من ملف منصة مبني (لا يكتب فوق src/ إلا إن طلبته)
# v26: يتعرف على الملفات من عنوان رأس كل ملف بدل أرقام أسطر ثابتة، فيعمل مع النسخة المنشورة (13 ملفاً)
#      ومع البناء الحالي (15 ملفاً: + analytics و pages4). العكس مضمون: build(split(x)) == x حرفاً بحرف.
import sys, os, re
SRCF, OUT = sys.argv[1], sys.argv[2]
# ترتيب البناء نفسه في tools/build.py، ومقطع مميز من سطر العنوان «GRID X — …» في رأس كل ملف
MODULES = [
    ('engine', 'محرك الحسابات المالية'), ('seed', 'بيانات تجريبية مترابطة'), ('analytics', 'التحليلات الإدارية والمالية'),
    ('tests', 'اختبارات ذاتية'), ('exchange', 'تبادل البيانات:'), ('importer', 'استيراد البيانات من Excel (منطق'),
    ('dataex', 'ملف بيانات للتبادل'), ('attachments', 'المرفقات'), ('ui-core', 'مكونات الواجهة المشتركة'),
    ('forms', 'المستندات ونماذج الإدخال'), ('pages1', 'لوحة التحكم،'), ('pages2', 'الشركاء، التوزيعات'),
    ('pages3', 'استيراد البيانات من Excel والنسخ'), ('pages4', 'التحليل المالي للإدارة'), ('app', 'بوابة الفني الميداني'),
]
OPTIONAL = {'analytics', 'pages4'}  # غير موجودين في النسخ المنشورة قبل v26
html = open(SRCF, encoding='utf-8').read()
lines = html.split('\n')

def fail(msg):
    sys.exit('split.py: ' + msg)

# 1) رؤوس الملفات: سطر «/* ====» يليه سطر «GRID X — العنوان»
heads = [i for i in range(len(lines) - 1) if lines[i].startswith('/* ====') and re.match(r'\s*GRID X — ', lines[i + 1])]
found = []
for i in heads:
    title = lines[i + 1].strip()
    m = [n for n, key in MODULES if key in title]
    if len(m) != 1: fail('عنوان غير معروف أو ملتبس في السطر %d: %s' % (i + 2, title))
    found.append((m[0], i))
names = [n for n, _ in found]
order = [n for n, _ in MODULES]
if len(set(names)) != len(names): fail('ملف مكرر: ' + ', '.join(names))
if names != [n for n in order if n in names]: fail('ترتيب الملفات لا يطابق ترتيب البناء: ' + ', '.join(names))
missing = [n for n in order if n not in names and n not in OPTIONAL]
if missing: fail('ملفات أساسية غير موجودة: ' + ', '.join(missing))
opt = [n for n in OPTIONAL if n in names]
if opt and len(opt) != len(OPTIONAL): fail('يجب أن يوجد analytics و pages4 معاً أو يغيبا معاً')

# 2) الرأس و _pre: آخر سطر <script> قبل أول ملف
E = found[0][1]
S = max((i for i in range(E) if lines[i] == '<script>'), default=None)
if S is None: fail('لم يُعثر على <script> قبل المحرك')
# 3) الذيل: أول سطر </script> بعد بداية آخر ملف
A = found[-1][1]
end = next((i for i in range(A, len(lines)) if lines[i].strip() == '</script>'), None)
if end is None: fail('لم يُعثر على </script> بعد آخر ملف')

os.makedirs(OUT, exist_ok=True)
W = lambda n, ls: open(os.path.join(OUT, n), 'w', encoding='utf-8').write('\n'.join(ls))
W('_head.html', lines[:S + 1])
W('_pre.js', lines[S + 1:E])
for k, (n, a) in enumerate(found):
    b = found[k + 1][1] if k + 1 < len(found) else end
    W(n + '.js', lines[a:b])
W('_tail.html', lines[end:])
print('files', len(found), '(' + ('مع' if opt else 'بدون') + ' analytics و pages4)', '| pre lines', E - S - 1)
