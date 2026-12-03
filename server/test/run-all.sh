#!/usr/bin/env bash
# كل اختبارات المراحل من الأولى إلى الرابعة (بيانات تجريبية فقط). Playwright من التثبيت العام إن لم يوجد محلياً.
set -u; cd "$(dirname "$0")/../.."
export NODE_PATH="${NODE_PATH:-$(npm root -g)}"
fail=0
run() { echo "=================== $*"; out=$(node --no-warnings "server/test/$1.js" "${@:2}" 2>&1); st=$?; echo "$out" | grep -E "^FAIL|passed, [0-9]+ failed" ; [ $st = 0 ] || { fail=1; echo "$out" | tail -5; }; }
run originals; run acceptance; run differential; run crash 100; run tech-offline; run office-ui; run remote
# المرحلة الثانية
run app-link; run phase2; run phase2-ui
# المرحلة الثالثة (الجاهزية التشغيلية)
run readiness; run readiness-ui
# المرحلة الرابعة (سياسة المستندات والضريبة، الإقفال الشهري، المدير المالي، لوحة المالك)
run phase4; run phase4-ui
echo; [ $fail = 0 ] && echo "ALL PASSED" || echo "SOME FAILED"; exit $fail
