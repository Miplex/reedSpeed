# Arabic Text Processing

Актуально: 4 декабря 2026. Дополнены shaping/BiDi, DOM offsets и диагностика реального PDF; [полный отчёт](ARABIC_RENDERING_FIX.md). 308/308 тестов, production build/Prettier проходят.

## Оригинал и проекция

Оригинал сохраняется в texts/textChunks со всеми исходными знаками. `arabicHarakat: with | without` — только optional preference книги. With возвращает исходный текст, Without строит отображаемую проекцию. Настройка доступна только для Arabic и действует в Standard, Auto, Guided, RSVP, A–E и Quiz. Она не добавляет отсутствующие в оригинале огласовки и не изменяет его.

`core/arabic.js` определяет знак через пересечение Unicode `Mark` и `Script_Extensions=Arabic`. Не применяется грубое удаление всего диапазона Arabic или всех combining marks текста. Сохраняются буквы, пробелы, цифры, пунктуация, tatweel, символы аятов/суджуды и small waw/yeh. Латинские и другие неарабские combining marks не затрагиваются.

Hamza/maddah U+0653/U+0654/U+0655 и U+065F сохранены как знаки, способные различать буквенную семантику. NFC/NFD формы alef/hamza не превращаются в другой набор букв. Основание: [Unicode Arabic, раздел combining hamza](https://www.unicode.org/versions/Unicode16.0.0/core-spec/chapter-9/) и [Unicode Arabic Mark Rendering](https://www.unicode.org/reports/tr53/tr53-7.html). Обычные fatha/damma/kasra/sukun/shadda/tanwin, superscript alef и арабские Quranic/extended combining annotations скрываются.

## Карта смещений

Проекция содержит text, toDisplay(raw UTF-16 boundary) и toSource(display UTF-16 boundary). Для удалённых marks несколько исходных границ отображаются в одну. Обратная граница включает прикреплённые знаки оригинала, чтобы выделенный фрагмент/цитата не теряли их.

Word ranges и word count всегда строятся по исходнику. Reading.measure и авто-прокрутка длинного блока C переводят границы в DOM через toDisplay. Выделение в viewport переводится назад в исходные raw code-point offsets. Поэтому toggle не сдвигает readingPosition и не создаёт Range за пределами текстового узла. В A/B reflow возможен, но сохранён тот же word anchor. Направление текста остаётся RTL; UI остаётся RU/EN/TR.

## Язык импорта

`documentLanguage` анализирует ограниченную выборку 8192 UTF-16 units извлечённого текста. Сильная доля Arabic/Cyrillic/Latin (не менее 10 букв и 70%) выбирает ar/ru/en; Turkish определяется характерными буквами или явным выбором tr. Смешанный/короткий неоднозначный текст сохраняет предпочитаемый язык.

Это эвристика для поддерживаемых RU/EN/TR/AR, не универсальный классификатор языков. При изменении языка до публикации writer последовательно пересчитывает метрики и wordStart частей, используя тот же анализатор; исходный content не меняется. Сбой/отмена не публикует частичный документ. Язык показывается перед сохранением импорта. Перед публикацией импортный selector позволяет явно изменить язык, включая неоднозначный Latin/смешанный текст. Изменение снова пересчитывает pending chunks; опубликованные версии не изменяются. Существующие пользовательские документы автоматически не переименовываются и не переклассифицируются.

## Проверки

- NFC/NFD, обычные и Quranic marks, сохранение hamza/букв/знаков/пробелов и неарабских combining marks.
- Валидные DOM Range offsets и стабильный word count после фильтрации.
- Все режимы, переключение A–E и Quiz; исходник в IndexedDB остаётся вокализованным.
- В браузере 46/520 слов сохранились после всех mode/Harakat switches и reload; D guide move оставил тот же счётчик.
- Arabic TXT при русском фильтре определился как Arabic, English HTML при русском фильтре — как English. Mobile Arabic Quiz вернулся с 20/142 словами и нулём выбранных ответов после Restart.

Физическая приёмка iOS/Android/стилуса и проверка редких ортографических комбинаций конкретного Quranic корпуса остаются отдельными аппаратными/редакторскими проверками.

## Phase 6: расширенный корпус

`qa/arabic-corpus.json` содержит восемь случаев: plain, vowels, shadda/tanwin, sukun, stacked marks, Quranic annotations, numbers/punctuation, Arabic/Latin/combining marks. Для каждого оригинала и NFD формы автоматические тесты проверяют неизменность букв/цифр/пунктуации и count, монотонность всей offset map и display→source→display для каждой исходной UTF-16 границы. Paragraph regressions отдельно включают CRLF/emoji/Arabic и заголовки Block C.

В текущем браузерном проходе осмотрены 24 образца With/Without в установленных Noto Sans Arabic, Noto Naskh Arabic, Noto Kufi Arabic; отображаемые counts совпали с исходными. Все девять reading views имеют local RTL. Production reload/update/offline сохраняет original vocalized source, Without меняет только view. Редакторская корректность всех редких сочетаний и dedicated Quranic fonts не подтверждены: соответствующих шрифтов/аппаратуры в доступной среде нет. Поэтому итоговая Arabic приёмка — PARTIAL, см. [RELEASE_READINESS](../RELEASE_READINESS.md).

## Rendering / BiDi — 4 декабря

Данные не переводятся в visual order: reverse/Arabic Presentation Forms/ручное соединение букв не используются. `BidiText` оставляет точный `textContent`, добавляя только `bdi` вокруг целых runs, арабская фраза не дробится на буквенные spans. Чистый Arabic получает один RTL isolate, mixed content — RTL/LTR runs с исходными пробелами/пунктуацией. Направление абзаца вычисляется по первой сильной букве; русский абзац с арабским термином остаётся LTR даже при Arabic language metadata. `dir=auto` на родителе с bdi не используется как единственный источник направления, поскольку изолированные дети исключаются из auto detection.

Noto Naskh Arabic 400/600/700 поставляется через локальный `@fontsource/noto-naskh-arabic@5.3.0`; Noto Sans Arabic остаётся для UI/fallback. WOFF/WOFF2 и OFL входят в build precache. Класс `arabic-script` задаёт normal letter/word spacing и Naskh независимо от выбранного font stack Book/Focus или языка русского контейнера. Browser shaping работает по обычному Unicode, соединения и marks не подменяются.

Вложенные isolates учитывает `core/domText.sourceRange`: raw display UTF-16 границы проходят через все text nodes, а не только p.firstChild. `Reading.measure`, `BlockDisplay` auto-follow и `BookView` используют этот mapper. Существующая arabicProjection и reverse map для selection сохранены; добавленные элементы не добавляют Unicode controls в source. Новый общий fallback regex включает attached combining marks, чтобы при отсутствии Intl.Segmenter целое арабское слово с огласовками оставалось одним word range.

Предоставленный `surah-al-fatiha-grammar-analysis.pdf` визуально проверен на страницах 1–4 и через PDF.js в браузере. Его CMap objects 28/32 содержат 46/51 пустых mapping destination; фактическое извлечение повреждено и не совпадает с отрисованными глифами. Нет ActualText для надёжного восстановления. Добавлена ограниченная проверка явных пустых Unicode CMap destinations с optional `importInfo.textLayerWarning`; предупреждение показывается при сохранении и в TextDetails. Оно не исправляет и не блокирует текст, не включает OCR и не пытается угадать пропущенные буквы. Для достоверного чтения этого файла требуется исправный PDF-export или исходный Unicode-текст. Ранее импортированные неправильные строки автоматически не восстанавливаются.

Проверены Standard/Auto/Guided/RSVP/A–E, Book/Focus, mixed RTL/LTR, desktop/mobile 360/390/768/1440, Light/Dark, Harakat toggle, whole-word highlight, reload/guide/Pause/Resume. Offline reload и повторный импорт реального PDF прошли без preview-сервера. Полная аппаратная/редакторская матрица по-прежнему отдельно.
