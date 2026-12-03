# Arabic Text Processing

Актуально: 2 декабря 2026.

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
