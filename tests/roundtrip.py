# python3 tests/roundtrip.py — دورة البناء والاستخراج العكسية: لا فقدان لأي ملف ولا تغيير في محتواه
import os, sys, subprocess, tempfile, hashlib, shutil, filecmp
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
SRC = os.path.join(ROOT, 'src'); BUILD = os.path.join(ROOT, 'tools', 'build.py'); SPLIT = os.path.join(ROOT, 'tools', 'split.py')
P, F = 0, 0
def ok(name, cond, detail=''):
    global P, F
    P, F = (P + 1, F) if cond else (P, F + 1)
    print(('PASS ' if cond else 'FAIL ') + name + ('' if cond or not detail else ' — ' + str(detail)))
def run(*a):
    r = subprocess.run([sys.executable, *a], capture_output=True, text=True); return r.returncode, (r.stdout + r.stderr).strip()
B = lambda p: open(p, 'rb').read()
sha = lambda p: hashlib.sha256(B(p)).hexdigest()
T = tempfile.mkdtemp(prefix='gx-rt-')
try:
    src_files = sorted(f for f in os.listdir(SRC) if f.endswith(('.js', '.html')))
    before = {f: sha(os.path.join(SRC, f)) for f in src_files}
    # 1) src → بناء → استخراج → مقارنة كل ملف → إعادة البناء
    a = os.path.join(T, 'a.html'); run(BUILD, a, SRC)
    rc, out = run(SPLIT, a, os.path.join(T, 's'))
    ok('الاستخراج من البناء الحالي يعمل (' + out + ')', rc == 0, out)
    got = sorted(os.listdir(os.path.join(T, 's')))
    ok('عدد الملفات المستخرجة = ملفات src (' + str(len(src_files)) + ')', got == src_files, set(src_files) ^ set(got))
    diff = [f for f in src_files if not os.path.exists(os.path.join(T, 's', f)) or B(os.path.join(SRC, f)) != B(os.path.join(T, 's', f))]
    ok('كل ملف مستخرج مطابق حرفياً لأصله في src', not diff, diff)
    b = os.path.join(T, 'b.html'); run(BUILD, b, os.path.join(T, 's'))
    ok('إعادة البناء من الملفات المستخرجة = البناء الأصلي حرفياً', B(a) == B(b))
    d = os.path.join(ROOT, 'dist', 'index.html')
    if os.path.exists(d): ok('dist/index.html الحالي = بناء src', B(d) == B(a))
    ok('المحرك المستخرج يطابق البصمة المعتمدة', sha(os.path.join(T, 's', 'engine.js')) == open(os.path.join(ROOT, 'engine.sha256')).read().split()[0])
    # 2) النسخة المنشورة (13 ملفاً، قبل v26): الأداة الجديدة تستخرجها وتعيد بناءها حرفياً
    pub = os.path.join(ROOT, 'published', 'index.html'); pub_sha = sha(pub)
    rc, out = run(SPLIT, pub, os.path.join(T, 'p'))
    ok('الاستخراج من النسخة المنشورة يعمل (' + out + ')', rc == 0, out)
    pb = os.path.join(T, 'pb.html'); run(BUILD, pb, os.path.join(T, 'p'))
    ok('إعادة بناء النسخة المنشورة من مستخرجها = الملف المنشور حرفاً بحرف', B(pb) == B(pub))
    # 3) مقارنة بالأداة القديمة (من النسخة الاحتياطية) على الملف المنشور
    legacy = os.path.join(ROOT, '..', 'backup', 'extracted', 'gridx-handoff', 'tools', 'split.py')
    if os.path.exists(legacy):
        run(legacy, pub, os.path.join(T, 'old'))
        old = sorted(os.listdir(os.path.join(T, 'old'))); new = sorted(os.listdir(os.path.join(T, 'p')))
        same = old == new and all(filecmp.cmp(os.path.join(T, 'old', f), os.path.join(T, 'p', f), shallow=False) for f in old)
        ok('الأداة الجديدة تُخرج ملفات الأداة القديمة نفسها من النسخة المنشورة (' + str(len(old)) + ' ملفاً)', same)
    # 4) المنشور مقابل src: الفرق فقط في الملفات المعروفة
    changed = sorted(f for f in os.listdir(os.path.join(T, 'p')) if B(os.path.join(T, 'p', f)) != B(os.path.join(SRC, f)))
    added = sorted(set(src_files) - set(os.listdir(os.path.join(T, 'p'))))
    print('     المنشور ← src: ملفات مختلفة', changed, '| ملفات جديدة', added)
    ok('المحرك في src مطابق للمحرك المنشور', 'engine.js' not in changed)
    # 5) حالات رفض: ملف ناقص يُكتشف ولا يُستخرج ناقصاً
    txt = B(a).decode('utf-8')
    bad = os.path.join(T, 'bad.html'); open(bad, 'w', encoding='utf-8').write(txt.replace('GRID X — التحليل المالي للإدارة', 'GRID X — عنوان مجهول', 1))
    rc, out = run(SPLIT, bad, os.path.join(T, 'x1')); ok('عنوان ملف مجهول يوقف الاستخراج برسالة واضحة', rc != 0 and 'غير معروف' in out, out)
    bad2 = os.path.join(T, 'bad2.html'); open(bad2, 'w', encoding='utf-8').write(txt.replace('GRID X — التحليل المالي للإدارة', 'X', 1))
    rc, out = run(SPLIT, bad2, os.path.join(T, 'x2')); ok('غياب أحد الملفين الجديدين دون الآخر يوقف الاستخراج', rc != 0, out)
    # 6) الدورة لم تلمس src ولا المنشور
    ok('ملفات src لم تتغير أثناء الدورة', before == {f: sha(os.path.join(SRC, f)) for f in src_files})
    ok('الملف المنشور لم يتغير أثناء الدورة', sha(pub) == pub_sha)
finally:
    shutil.rmtree(T, ignore_errors=True)
print('\nroundtrip: %d passed, %d failed' % (P, F)); sys.exit(1 if F else 0)
