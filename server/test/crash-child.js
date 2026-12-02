'use strict';
// خادم يُقتل فجأة (SIGKILL) أثناء الكتابة في اختبار الأعطال
const { createServer } = require('../server');
const app = createServer({ dataDir: process.argv[2], opRatePerMin: 100000 });
app.listen(0).then((p) => process.stdout.write('READY ' + p + '\n'));
