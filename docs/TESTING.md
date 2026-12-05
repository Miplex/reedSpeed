# Проверки ReadSpeed

Актуальный результат Arabic Rendering, 4 декабря 2026: [ARABIC_RENDERING_FIX.md](ARABIC_RENDERING_FIX.md). Предыдущий релизный снимок и аппаратные ограничения: [RELEASE_READINESS.md](../RELEASE_READINESS.md). Старые этапы в DEVELOPMENT_STATUS — история, не подтверждение текущей сборки.

## Автоматический прогон

```bash
npm ci
npm test
npm run build
npx --no-install prettier --check src tests vite.config.js qa
```

Текущий результат после Arabic Rendering: 308 тестов, 24 файла (на входе этапа — 288/23). Vitest включает pure core, fake-indexeddb transactions/rollback, рендер и React interactions в jsdom. Последние не моделируют реальную браузерную геометрию/устройство: font readiness, Range rectangles, RAF/time и Pointer Events управляются тестом. Production build проверяет разрешение модулей/JSX и генерацию precache; Vite size warning остаётся информационным.

В `tests/release-qa.test.jsx` девять режимов × 11/660/29700 слов: начало/конец, длинный 900-символьный токен, CRLF/spaced separators, порядок слов без пропусков, переходы, rewind, reflow, restore elapsed/preferences на паузе, Restart. Отдельные тесты проверяют Arabic NFC/NFD и каждую raw/display boundary. `tests/reading-interactions.test.jsx` проверяет настоящий компонент, включая дробный процент, guide independence, clock/font readiness, mode/Harakat switches и Quiz. `tests/offline.test.js` исполняет сгенерированный SW с моделируемыми cache/fetch/lifecycle, включая failed install; нужен и браузерный проход ниже.

## Воспроизводимые документы

```bash
node qa/generate-fixtures.mjs /tmp/readspeed-phase6
npm run dev -- --port 5187 --strictPort
```

Открыть `http://localhost:5187/qa/runner.html`. QA-страница использует настоящий UI внутри iframe и только пассивно измеряет события; сценарии не запускаются скриптом. В production entry она не импортируется и в dist не попадает. Для file download, fullscreen и точных viewport-размеров открывать обычное приложение, а не iframe. Export из iframe может не отдаваться браузерной автоматизации как download event; обычный Settings → Export проверен отдельно.

| Файл                                   | Проверяемое свойство                                                           |
| -------------------------------------- | ------------------------------------------------------------------------------ |
| Short.txt                              | 11 слов, заголовок, CRLF, blank line с пробелом/tab, пунктуация, длинное слово |
| Medium.txt                             | 660 слов, 20 абзацев                                                           |
| Long.txt                               | 29700 слов, 900 абзацев со spaced blank lines                                  |
| LongWord.txt                           | Три слова по 900 символов, wrapping/overflow                                   |
| Arabic.txt                             | 39 слов, восемь классов арабского/смешанного текста                            |
| Book.md / Book.html / Book.docx        | Общий import pipeline и порядок абзацев; 5/5/8 слов                            |
| Book.epub                              | 120 глав, 4200 слов, последняя глава и глобальный Restart                      |
| Small / Hundreds / Dense / Complex.pdf | 2/600/40/4 страницы, плотный текст, колонка/таблица                            |
| Scan.pdf                               | Только изображение; ожидается объяснение необходимости OCR                     |
| Empty.txt / Broken.epub                | Пустой текст / повреждённый ZIP без частичной книги                            |

`manifest.json` в временном каталоге хранит SHA-256, bytes и TextAnalyzer counts текстовых fixture. Генератор не скачивает файлы и не содержит личных данных. Это синтетические parser fixtures, не полный набор стандартных сложных EPUB/DOCX/PDF.

## Полный пользовательский сценарий

Использовать отдельный локальный origin и тестовые данные. Перед delete/clear сделать Settings → Export JSON и убедиться, что файл получен.

1. Первый запуск без результатов; проверить пустые метрики и четыре встроенных текста.
2. Import Arabic.txt при русском фильтре: ar автоматически; изменить на en и обратно ar; сохранить. Открыть именно сохранённую книгу из библиотеки.
3. Start, Pause, Resume; отдельно открыть Standard/Auto/Guided/RSVP/A/B/C/D/E на Short, Medium, Long. Убедиться, что источник не подменяется, mode switch ставит на паузу, word index сохраняется.
4. Проверить первый/последний блок, Previous/Next/Restart и изменение WPM. Сравнивать read/remaining с абсолютной позицией, не суммой переходов. Target не подменяется Actual; на паузе время не растёт.
5. Reload/reopen каждой важной позиции: тот же документ/настройки/elapsed; чтение не запускается самостоятельно. Для EPUB перейти к Chapter 120 → C до 4200/4200 → E 4199–4200 → Previous/Next → Restart → Chapter 1/0.
6. Finish текста без вопросов → сохранить без оценки. Для встроенного RU текста выбрать ответ → Return → подтвердить → проверить паузу/позицию → снова Finish → Restart Quiz → проверить отсутствие выбранных ответов → ответить на все три → Result 3/3 и 100% → Statistics.
7. С backup удалить одну тестовую книгу, проверить связанные данные и отсутствие поздних callbacks. Отменить Clear, затем подтвердить Clear → 0 → reload → 0. Проверить сохранённую тему/настройки. Import JSON → исходное число книг, прогресс/результаты восстановлены.
8. Начать Hundreds.pdf и немедленно Cancel; дождаться времени обычного импорта, убедиться, что число книг не выросло. Повторить повреждённый/пустой файл; рабочая библиотека не повреждается.

## Desktop: Linux Mint / Chrome / Firefox

Для UI-редизайна дополнительно: проверить пять новых названий/описаний RU/EN/TR без A–E в заголовках, разные SVG-схемы, единственную выбранную карточку и её фон/рамку/галочку, Tab-focus. На 360 px ожидается одна колонка, при 390 px и desktop — две равные колонки. Прокрутить к нижним настройкам: Close остаётся доступен в закреплённом заголовке, документ не прокручивается вместе с панелью. В B отключить Hide Previous/Future и проверить readable muted context/основной active color в Light/Dark, Next→Previous, а также reduced-motion. В D проверить guide/mask с обоими контекстами и hide flags. После variant switches/reload сверить cursor/elapsed и ранее заданные custom lines/group size/window height. Названия — presentation; сохранённые ID A–E должны остаться прежними.

Для **каждого браузера отдельно** записать ОС, версию, дату и результат. В этом этапе standalone Chrome/Firefox остаются непроверенными; встроенный Chromium — отдельная среда.

- Ширины 360, 390, 768, 1024, 1280, 1440 px; сохранять word index при resize. Проверить document/article scrollWidth относительно clientWidth, overflow длинного слова, RTL, Light/Dark, Footer expanded/compact/hidden и resize.
- Start/Space/Pause, стрелки speed/seek, Home; клавиатура в settings/input не должна случайно запускать движок. Проверить Tab/focus и выход Escape из диалогов.
- Guided и D: мышью переместить guide выше/ниже viewport и по горизонтали. Меняется только вертикальный процент 0–100. На паузе scroll/timer/read/WPM не меняются; во время чтения движение продолжается. Reset Center, hide, lock, opacity/thickness; reload и resize.
- Настоящий fullscreen: кнопка/F → чтение, Footer/guide/reflow → Escape/F → нормальное окно; отключение fullscreen auto-hide и восстановление chrome. Во встроенном браузере API недоступен, проверено корректное сообщение, PASS для настоящего fullscreen не выставлен.
- Смена вкладки/фон → auto-pause; reopen без автозапуска. Повторить Console/Promise errors и длительный scroll/переходы.

## Android: физический смартфон и планшет

**NOT TESTED.** Для каждого устройства указать модель, Android, браузер, Web/PWA; отдельно portrait/landscape.

- Пройти основной flow и девять представлений; touch-зоны не меньше 44 px у guide, управление Footer и кнопки не перекрыты navigation bars/cutouts.
- Палец: drag guide на паузе/во время чтения, выход за границы, отпускание вне handle, второй палец, pointercancel при системном жесте. Нет выделения текста, случайного scroll/block switch, сброса времени/скорости.
- Раскрыть системную клавиатуру в search/note/question; фокус и кнопки остаются доступны, viewport и safe areas пересчитываются.
- Повернуть устройство с открытой клавиатурой/панелью/reading; guide хранит процент. Проверить zoom/увеличенный системный шрифт.
- Установить PWA штатным меню, offline launch, background → resume, force-stop → relaunch; данные целы, движок paused. Прервать импорт и запись процессом ОС на disposable данных, убедиться в rollback/очистке pending jobs.

## iOS: физический Safari и PWA

**NOT TESTED.** Записать iPhone/iPad, iOS, Safari и standalone отдельно.

- Safe areas notch/home indicator, dynamic toolbar/visual viewport, portrait/landscape и клавиатура.
- Touch drag/scroll/pinch, guide boundaries/pointercancel, отсутствие accidental selection/block change.
- Add to Home Screen → offline cold launch → background/screen lock → return; таймер не учитывает фон, позиция восстановлена, нет автозапуска.
- Text size/zoom и крупный шрифт, длинный Arabic paragraph, Footer и fullscreen/fallback согласно возможностям платформы.
- Повторить JSON/импорт PDF worker и сохранность IndexedDB; не переносить результаты Chromium на Safari.

## Stylus: физический pen

**NOT TESTED.** Указать устройство/браузер/pointer type.

- Hover/cursor, primary tip drag по handle, вертикальное перемещение/границы, release вне viewport и pointercancel.
- Проверить palm rejection/второй touch, отсутствие выделения текста, прокрутки документа и случайного Next/Previous.
- Во время чтения guide перемещается без остановки engine, изменения WPM/таймера и повторного подсчёта; Footer resize не конфликтует с pen.

## Arabic: корпус, шрифты и смещения

На QA-странице открыть Arabic fonts: восемь случаев × Noto Sans Arabic/Noto Naskh Arabic/Noto Kufi Arabic. Сравнить With/Without, число слов, буквы/hamza, цифры/пунктуацию/Latin combining marks; вернуть With и сравнить исходник. Проверить все режимы и Quiz в настоящем приложении, не только на странице образцов.

Отдельно установить из официального источника доступный Quranic шрифт и взять согласованный с редактором корпус; не считать Naskh/Kufi полной заменой Quranic fonts. Записать имя/версию и проверить редкие стеки marks, знаки аятов, выделение/копирование и raw↔display offsets. Эта часть остаётся непроверенной.

## PDF и профилирование

- Импортировать пять PDF fixtures, сравнить pages/words с RELEASE_READINESS; Scan должен отклониться с объяснением OCR. Проверить реальный многостолбцовый/табличный PDF: допустимое ограничение plain-text reading, но исходный порядок доступного текста не должен теряться из-за ошибок app.
- Сверить installed `pdfjs-dist` и headers API/worker, worker URL из того же пакета; в Network/Console не должно быть version mismatch/404. Не скрывать size warning поднятием лимита.
- QA metrics: import dialog→ready, click→reader ready, mode double-rAF, Library navigation; Reset metrics перед каждым сценарием. После обновления output записать значения. Frame samples — тот же main thread, heap — приблизительный renderer JS heap, не вся память worker/процесса.
- Для долгих задач/роста памяти снять DevTools Performance/Memory: baseline → import → mode/scroll → close document → GC snapshot, повторить 10 раз и 15–30 минут чтения. Записать hardware, heap/process/worker, long tasks/frames; удержание исходного документа и реактивных подписок проверить отдельно. Полный trace в текущем этапе не получен.

## PWA: production и обновление

```bash
npm run build
node qa/prepare-releases.mjs /tmp/readspeed-phase6
npm run preview -- --outDir /tmp/readspeed-phase6/release-a --port 4197 --strictPort
```

1. Открыть A и дождаться controlled/activated; добавить текст, сохранить позицию/тему.
2. Остановить A preview. Запустить на том же port `release-b`. В A нажать QA Check update → waiting installed. Reload должен сохранить метку A (целостный cached shell).
3. Закрыть **все QA-вкладки данного origin**, открыть заново: метка B, только qa-b cache, данные сохранены. Не вызывать skipWaiting вручную.
4. Для финального dist запустить обычный `npm run preview -- --port 4197 --strictPort`, проверить новую waiting-версию и закрыть старые вкладки для активации. В обычном dist QA-панели нет; сверить entry asset с выводом build.
5. Дождаться «Готово к работе офлайн». Полностью остановить preview; reload, закрыть/открыть новую вкладку, импортировать Small.pdf и сохранить, проверить Arabic reading/Harakat. Не подменять реальный offline запуск unit mocks.
6. Только HTTPS/localhost, первый precache обязан завершиться онлайн. Очистка браузером site data/eviction и private mode могут лишить данных/кэша; автоматически восстановить удалённую браузером базу приложение не может.

`prepare-releases.mjs` меняет только disposable копии dist и добавляет QA DOM diagnostics, не app engine. При повторном прогоне сначала заново подготовить copies; не использовать эти каталоги как опубликованный релиз. Зафиксировать актуальные cache/asset IDs, поскольку они меняются при изменении сборки.
