# Архитектура ReadSpeed

Актуально: 4 декабря 2026. Последний прогон Arabic Rendering: **308/308, 24 файла**, production build/Prettier проходят. Причины/исправления/реальный PDF/ограничения — [docs/ARABIC_RENDERING_FIX.md](docs/ARABIC_RENDERING_FIX.md). Более ранние результаты ниже — история этапов.

## Слои

React/Vite, offline-first, без backend/аккаунтов/телеметрии. App координирует четыре существующих раздела, hash-навигацию, диалоги и загрузку метаданных. core содержит ReadingEngine/Timer/TextAnalyzer/MetricsCalculator/SessionManager, цели, вопросы, историю, аннотации, геометрию и Footer policy. services содержит Dexie, содержимое, импорт/backup workers, локализацию и Service Worker.

Новые возможности не добавляют пункты основной навигации. RU/EN/TR/AR UI независим от RU/EN/TR/AR контента: `html.lang/dir` задаются интерфейсом, собственные `lang/dir` текста — документом. Арабский интерфейс использует RTL, сохраняя LTR неарабского документа. Сохранены Light/Dark/System и шесть reading palettes, локальные шрифты/текстура Paper.

## IndexedDB v3

| Таблица      | Ключ и индексы                                                         | Назначение                                            |
| ------------ | ---------------------------------------------------------------------- | ----------------------------------------------------- |
| texts        | id; language                                                           | Старый inline body либо метаданные блочного документа |
| sessions     | id; textId, language, date                                             | Завершённые тренировки и неизменный снимок источника  |
| answers      | id; sessionId                                                          | Выбор вариантов                                       |
| settings     | id                                                                     | preferences и один draft                              |
| readingGoals | id; period, startsOn                                                   | Ревизии дневных/недельных целей                       |
| textStates   | id; favorite, lastReadAt                                               | Избранное, прогресс, последнее открытие/чтение        |
| annotations  | id; textId, type, createdAt                                            | Заметки, цитаты, закладки                             |
| textChunks   | id; textId, contentKey, [contentKey+chunkIndex], [textId+chapterIndex] | Содержимое, порядок и координаты частей               |
| importJobs   | id; createdAt                                                          | Временные, ещё не опубликованные версии импорта       |

Определения v1/v2 сохранены. v1→v2 добавляет цели/состояния/аннотации, revision/originalBody и метаданные истории. v2→v3 только добавляет две таблицы. Старые тексты, сессии, ответы, настройки, аннотации и черновики не удаляются и не требуют переноса в новый формат. История lastReadAt согласуется по завершённым результатам без сброса избранного.

Блочная text-запись содержит body='', chunked=true, contentKey, originalContentKey, chunkCount, wordCount, characterCount, codePointCount, excerpt и optional sections. Флаг однозначно отделяет её от старого inline body. Один блок хранит id, textId, contentKey, chapterIndex, chunkIndex, content, wordCount, characterCount, wordStart, characterStart, start (raw code points), language и metadata. contentKey — неизменная версия, а не только ID текста.

Снимки новых сессий и draft копируют метаданные/вопросы и ссылку на contentKey, без дублирования полного документа. Редактирование создаёт новую версию; старые блоки, используемые историей/originalContentKey, сохраняются. Для legacy источников первый body остаётся в originalBody. Исходные бинарные файлы/Blob/Base64 не хранятся. Полный текст восстанавливается строго по chunkIndex; порядок/суммы/координаты проверяются в backup.

## Импорт и ресурсная политика

Центральная конфигурация — src/services/importConfig.js. 32 Ki UTF-16 units — целевой размер единицы обработки, **не лимит документа**. Разделение предпочитает границы абзацев/слов; очень длинный неразрывный фрагмент может увеличить единицу обработки в пределах доступных ресурсов.

Удалены фиксированные ограничения 20 MB, 400 KB, 100 000 символов, 500 PDF-страниц, 2000 ZIP entries, 30 MB распаковки, 5 MB entry; из backup удалены 50 MB и 10 000 строк. Метаданные ID/заголовков, структура вопросов, безопасные числовые диапазоны, кодировка, порядок блоков и корректность формата по-прежнему валидируются.

Доступное хранилище оценивается navigator.storage.estimate(): quota − usage. Перед записью единицы учитывается оценочный overhead, фактическая QuotaExceededError преобразуется в понятную storageCapacity. Отсутствие estimate не запрещает импорт; ошибки записи всё равно обрабатываются. Память оценивается по JS heap limit, если доступен, иначе deviceMemory, с консервативной долей бюджета. Если браузер не сообщает память, остаются потоковая обработка и обработчики ошибок выделения памяти; гарантии неограниченного импорта нет.

### Pipeline

1. Создаётся временный contentKey/importJobs, не видимый в библиотеке.
2. Worker извлекает текст и считает слова/символы. Основной поток принимает ограниченные порции, записывает textChunks и отправляет ACK; backpressure не позволяет Worker бесконтрольно копить очередь.
3. UI показывает имя, формат, размер, прогресс bytes/pages/chapters, слова и оценку доступного места. AbortController завершает workers/PDF task, ждёт незавершённую запись и удаляет только текущую временную версию.
4. После завершения пользователь выбирает сохранение без вопросов/редактор. Подтверждение атомарно публикует метаданные и удаляет importJobs. Ошибка публикации не меняет старый текст; временные блоки самостоятельной неудачной правки удаляются.
5. Web Locks защищают живые попытки разных вкладок. При загрузке abandoned jobs удаляются только при получении свободного lock; без Web Locks действует осторожная очистка старых временных попыток через сутки. Завершённые версии и история при этом не затрагиваются. Нормальные cancel/error очищаются немедленно.

TXT использует File.stream и инкрементальный TextDecoder с проверкой UTF-8. Markdown разбирается по порциям строк и приводится к тексту. HTML токенизирует htmlparser2 внутри Worker: активная разметка/ресурсы не исполняются и не загружаются. DOCX распаковывается fflate.Unzip по потоку, XML paragraphs/text извлекаются без построения полного DOM. EPUB читает container/OPF/spine, распаковывая очередную главу; главы получают глобальные offsets. PDF.js использует локальный worker, страницы извлекаются последовательно, page.cleanup и loadingTask.destroy освобождают ресурсы. Подсчёт слов PDF также выполняет worker по порциям.

PDF и EPUB пока держат исходные bytes PDF/ZIP в памяти; перед этим проверяется ресурсный бюджет. EPUB также держит одну извлекаемую главу, но не собирает весь текст книги. PDF без текста даёт noExtractableText, OCR/DRM не реализованы. Порядок сложных колонок/таблиц зависит от извлечённого PDF text layer. Повреждённый документ не публикуется частично.

## Reading Viewport и несколько частей

Корень Reading — flex column на 100dvh, header/footer не растягиваются, workspace/stage/viewport используют min-height:0. Скролл текста принадлежит только .prompter-viewport. Во время чтения body overflow закрыт и восстанавливается при выходе. Высота viewport получается из реальной высоты Header/Footer, а не из фиксированных пикселей; учитываются safe-area и visualViewport resize.

Для inline используется Reading; ChunkedReading загружает индексы и соседнее окно блоков, передавая тот же ReadingEngine. По мере движения окно сдвигается с перекрытием. Word position и code-point anchor глобальны в draft; только локальные DOM-диапазоны переводятся в координаты окна. При чтении через границу сохраняются Timer, позиция, target WPM, fullscreen и настройки. На время загрузки нового окна таймер/движение приостанавливаются и затем продолжаются, не добавляя время ожидания.

DOM Range измеряет исходные слова, реальные центры строк, высоту шрифта/интервалов/абзацев. Timeline хранит y / cumulative word / weighted beat; пунктуация добавляет время, но не слова. rAF движет beat со скоростью targetWpm/60 и переводит его в scrollTop; общей постоянной px/s нет. ResizeObserver, загрузка шрифтов, изменение Footer/геометрии пересчитывают раскладку с сохранением wordPosition. Mirror — scaleX(-1) статьи, без изменения источника/координат.

Read/total/remaining и readingProgress вычисляются только из канонического wordPosition (core/progress.js). GuidePosition — независимая визуальная координата; drag/reset/show-hide/mask не меняют индекс, прогресс или темп. Индекс ограничен размером документа, read — его целая часть, remaining неотрицателен, percent в 0–100%. Перемотка меняет абсолютный индекс, а не сумму посещений. Actual WPM измеряет изменение motion/seek позиции за активный интервал после Resume/seek; Target WPM — отдельная настройка. Метрики завершения SessionManager сохраняют прежнюю семантику явного Finish, а не подтверждают чтение глазами.

ReadingGuide — отдельный overlay над scroll viewport. Pointer capture и core/guide.js обслуживают mouse/touch/pen, ограничивают вертикальное движение 0–100% и сохраняют смещение точки захвата. Ручка 44×44 px остаётся внутри viewport, линия учитывает собственную толщину у краёв. На время drag отключено выделение текста, в том числе WebKit; pointer/touch events не запускают жесты текста или возврат Footer. Автоскрытие управления приостанавливается на время захвата. Клавиатурный slider поддерживает ↑/↓, Shift, PageUp/PageDown, Home/End без изменения скорости движка.

Координата текстовой дорожки использует внутреннюю опору 38% высоты. Guide меняет только overlay/CSS-маску; в расчёт прогресса не передаётся. ResizeObserver перестраивает геометрию с сохранением word anchor. Положение guide хранится в процентах, Reset — 50%, параметры принимаются старыми/новыми preferences без миграции.

Auto Scroll — default, Standard Reading использует тот же viewport вручную. Guided Teleprompter — отдельный пункт выбора с сохранённым поведением Auto Scroll/Guide/Mask. Самостоятельный RSVP добавлен отдельно от Block Reading E и использует группы по одному слову. Pause останавливает время/движение, preview остаётся видимым. Restart сбрасывает время/позицию, сохраняя session ID/источник. Background/mirror не сбрасывают сессию. В конце нужна явная команда Finish, затем прежний quiz/results.

## Block Reading A–E (2 декабря 2026)

Selector поддерживает auto, standard, guided, rsvp и block. Block Reading добавляет варианты A–E поверх общих ReadingEngine/Timer/wordRanges и документа. Проверка стабилизации опиралась на фактические реализации всех пяти mode, а не только их наличие в UI.

`core/blocks.js` строит непрерывные диапазоны `[start,end)` существующих wordRanges. Он не переписывает токены и не зависит от sourceFormat. Исходный body, whitespace, знаки препинания, порядок абзацев/секций остаются источником отображения. Локальные диапазоны дополняются baseWord при работе через ChunkedReading; не материализуется весь большой документ.

| Вариант                | Разбиение и поведение                                                                                                                                                                                                                             |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A Page Reading         | DOM Range определяет строки; страницы набираются по фактической высоте viewport с запасом под подпись/отступы. Next/Previous либо автоматический переход с задержкой 0–10 s. При resize страница переопределяется вокруг сохранённого word index. |
| B Line Blocks          | Реальные строки той же вёрстки: 2/4/6/8 либо custom 1–30. Плавное появление блока, опциональный предыдущий/следующий контекст. Автоматическое либо ручное переключение.                                                                           |
| C Paragraph Reading    | Границы исходных абзацев; длинный абзац сохраняется целиком в прокручиваемом блоке. В auto видимость текущего слова поддерживается DOM Range-прокруткой внутри блока. Заголовки/абзацы следуют исходному порядку.                                 |
| D Focus Window         | Общая текстовая дорожка с clip вокруг live guide; только визуальное ограничение.                                                                                                                                                                  | 1–30 строк, независимое скрытие предыдущего/будущего текста. Старый px preference переводится в строки. |
| E Group Reading (RSVP) | Последовательные группы по 1/2/3 исходных слова. Автоматический WPM clock, Pause/Resume, Previous/Next. Самостоятельный `rsvp` всегда использует одно слово и не зависит от E group size.                                                         |

`BlockControls` показывает равные карточки с новыми названиями, описаниями и пятью разными SVG previews RU/EN/TR; A–E остаются внутренними ID и не включены в заголовки. Выбор обозначен aria-pressed, фоном/рамкой/галочкой; container query переводит две колонки в одну на узкой панели. Заголовок панели с Close закреплён, прокрутка ограничена sidebar; специфичные настройки появляются только у соответствующего варианта. Guide/Mask скрыты у дискретных вариантов; в D paint-only маска заменена собственными hide previous/future/window controls. Footer, fullscreen, темы/палитры, font size, mirror и локальный Arabic RTL используются общие. Измерительная статья дискретных вариантов остаётся в layout, но скрыта визуально и от accessibility tree. Видимый BlockDisplay использует ту же ширину, шрифт и line-height, отдельную внутреннюю прокрутку и безопасное центрирование больших RSVP-групп. B использует стабильные keyed fragments с переходом reading-text/reading-muted за 180 мс и opacity=1. D дополнительно получает только CSS emphasis-mask, привязанную к существующему guide position; clip и данные не меняются. Reduced motion отключает переходы. Алгоритмы engine/blocks/progress, сохранение и Arabic projection в UI-редизайне не менялись.

Общий ReadingEngine/Timer запускается после fonts.ready и измерения всех слов; restored sessions paused. В ручном A/B/C Play считает активное время до Pause, но индекс меняется по Next. advanceBlocks использует Target WPM и punctuation weights; delay входит в активное время. Read/Remaining/Progress — абсолютный word index. Previous сначала посещает первый загруженный блок, только затем запрашивает более раннее окно. E учитывает baseWord % groupSize, последняя короткая группа не пропадает. Явный Replay после конца большого документа запрашивает global 0. Дополнительного guide/tail clock больше нет; старый blockTailBeat игнорируется. Полные инварианты: docs/READING_ENGINE.md и docs/BLOCK_READING.md.

### Сохранение и совместимость

readingDefaults содержит optional blockVariant/blockLines/blockAuto/blockDelay/blockHidePrevious/blockHideFuture/blockWindowHeight (legacy)/blockWindowLines/blockGroupSize/arabicHarakat. Draft хранит канонический wordPosition, elapsed, blockPosition и blockWait; сохранённый блок — снимок текущей вёрстки, word index — anchor. Schema остаётся v3.

textStates хранит readingPreferences/readingResume отдельно для каждого документа, привязанные к contentKey/fingerprint. Reader не меняет общие defaults (кроме глобальной темы). App сериализует writes и проверяет session/text IDs; Storage.saveReadingDraft атомарно сохраняет draft и progress/state, отвергает удалённый/отсутствующий пользовательский ID. Старый scroll-only draft переводится в fractional global word index. Mode/variant switch сохраняет позицию и ставит паузу; restore без явного действия не запускает чтение.

TXT/EPUB/PDF/DOCX/MD/HTML по-прежнему проходят общий импорт, а A–E получают одинаковый нормализованный документ/окно. Никаких форматных движков не добавлено. Разбиение исходного очень длинного абзаца между storage chunks остаётся существующим ресурсным ограничением; соседние части объединяются в доступном окне, обычные абзацы не дробятся.

### Проверка Block Reading

Браузер: A manual Next/Previous; B два реальных ряда; C auto/time и внутренний scroll длинного абзаца; E группы по три слова, WPM change и paused reload; отдельный RSVP по одному слову. D guide drag при scrollTop=159 сохранил текст; верхняя линия в конце EPUB достигла 20400/20400 вместо остановки на 20386. Reload сохранил конец и paused state. Арабский RTL проверен во всех A–E на 390 px, без горизонтального overflow и с локальным Arabic font. Paging проверен на 360/390/768/1024/1280/1440, страницы помещаются в viewport. Проверены Dark/Light, настройки отдельно для English/Arabic документов, Standard/Guided и общая панель.

Импортирован EPUB с 300 главами/20400 словами. На главе 250 подтверждён порядок 16927–16932 (абзац 249) → 16933–16934 (заголовок 250) → 16935–16994 (абзац 250) и обратный переход без пропуска. Auto C прошёл границу глав 299→300 на mobile; внутренний scroll достиг 1868 px, words/time продолжились. Большой synthetic window 20000 слов с baseWord=80000 покрыт тестом без пропусков/дубликатов. Физические iOS/Android и полный перебор комбинаций каждого импортного формата с каждой палитрой не выполнялись; общий pipeline и прежние импортные тесты сохранены.

## Регулируемый Footer и fullscreen

Footer policy вынесена в core/footer.js. Режимы expanded, compact, hidden; compact — default. Expanded показывает transport, target/position WPM, время, слова, остаток и процент; compact оставляет transport, скорость и прогресс; hidden оставляет кнопку восстановления. Кнопки режима, клавиатурный separator и pointer capture позволяют менять размер. Min/max зависят от высоты экрана (верхний предел — не более 55% и 420 px); на маленьких экранах нижняя граница также адаптируется.

Footer занимает собственную часть flex-композиции, не перекрывает статью или контрольную линию. Drag/смена режима меняют высоту viewport и запускают его ResizeObserver; WPM/таймер не меняются. Разделитель останавливает распространение ↑/↓, чтобы resize не регулировал скорость.

footerMode/footerHeight/footerOpacity/footerAutoHide/fullscreenHideHeader — optional preferences с defaults и валидацией backup. Изменения UI мгновенны, последовательная promise-очередь записей исключает потерю быстрых настроек. Прозрачность применяется к подложке, текст управления остаётся контрастным. Автоскрытие после периода бездействия работает только при активном чтении; касание/движение мыши возвращает панель. В fullscreen можно скрыть Header и Footer и вызвать управление отдельной кнопкой.

Fullscreen API имеет fallback при недоступности/запрете браузера. F/Escape и transport shortcuts поддержаны без перехвата input/select/textarea/contenteditable, модалок и Ctrl/Meta/Alt. На mobile есть touch controls, safe-area и компактная композиция; физические системные жесты и клавиатуры требуют аппаратной приёмки.

## Остальные функции и совместимость

Цели остаются ревизиями daily/weekly minutes/words; прогресс выводится только из завершённых sessions всех языков, неделя с понедельника, локальный день завершения. Скоростные сравнения разделены по языку/algorithmVersion. Вопросы по-прежнему до 20, 2–5 вариантов, один правильный; без вопросов comprehension=null.

Завершение атомарно сохраняет результат, ответы, textState и удаляет draft. Переоткрытый draft всегда paused. Снимки legacy без исторического текста/вопросов честно помечены. Избранное обновляется транзакционным patch.

Аннотации используют raw Unicode code points, quote/context и contentKey/FNV-маркер; для неизменной версии глобальные позиции проверяются прямо, после правки цитата может переместиться, неоднозначная отключает jump без удаления данных. В Reading перевод selection/bookmark между локальными и глобальными offsets выполняется один раз. Полные notes/edit по явному действию материализуют источник с проверкой памяти. Source view истории листает блоки. Поиск Library проходит по блокам без сборки полного документа, отменяя устаревший запрос.

## Backup и offline

Backup v3 экспортирует восемь содержательных таблиц, включая все завершённые версии textChunks; importJobs и pending-блоки исключены. v1/v2 принимаются без очистки новых сущностей. Проверяются ID/дубликаты, таблицы, порядок блоков, offsets, word/character counts, ссылки снимков/оригиналов и предпочтения. Импорт одной write-транзакцией объединяет ID; ошибка/нехватка места откатывает запись. JSON parse/validation/restore выполняются в отдельном Worker; UI не клонирует обратно весь восстановленный документ. Экспорт сериализуется в Worker; до формирования больших массивов/строк проверяется память. JSON остаётся монолитным форматом и должен помещаться в ресурсы браузера.

Service Worker регистрируется только в production с `updateViaCache: none`. Vite перечисляет dist, включая локальные import/backup/PDF workers, parser chunks, fonts и textures, и генерирует версионированный атомарный precache. Версия хэширует код генератора SW, отсортированные пути и сырые байты файлов. После первой успешной загрузки функции доступны без backend. Навигация и известные assets — cache-first в одном versioned cache; сеть используется при отсутствии записи. Это сохраняет согласованность HTML и assets активной версии, пока новая версия waiting. Чужие origin/записи не перехватываются. Без skipWaiting обновление активируется после закрытия старых клиентов, затем удаляет прежние readspeed-кэши; во время чтения версия не подменяется.

## Проверки и границы приёмки

Последний UI Redesign прогон: **251 тест в 20 файлах**, production build/Prettier проходят. Phase 6 до редизайна дал 246 тестов: на входе повторно прошли 200 тестов стабилизации, добавлены 46 проверок абзацев/offsets, девяти представлений × трёх длин, Arabic corpus, SW coherence/failure и дробного прогресса. UI-этап добавил пять проверок названий/доступности, стабильного контекста и сохранения настроек/позиции. Предыдущая стабилизация добавила 51 тест к 149 прежним. PDF.js 6.5.438 API/worker согласованы; chunk 501,34 kB (gzip 150,11 kB) вызывает стандартное size warning, не ошибку worker. Новых runtime dependencies нет. Доказательства Phase 6/ограничения: [RELEASE_READINESS.md](RELEASE_READINESS.md), воспроизведение: [docs/TESTING.md](docs/TESTING.md). Полная платформенная готовность — PARTIAL.

Актуальная браузерная проверка Guide: drag 38→94% сохранил scrollTop=39, 20/185 слов, таймер и target WPM; guide D и mode/Harakat switches сохранили 46/520. Ранее проверявшийся рост счётчика при перемещении линии отменён новым требованием. Дополнительно работают mask/keyboard/bounds/preferences, а DOM interaction test покрывает touch и независящий от линии progress.

Ручной UI: TXT 1.52 MB/290400 слов; HTML >20 MB с cancel/retry; PDF 600 страниц и page 550; EPUB 2100 глав/256200 слов и chapter 2001→2002; DOCX 160000 слов; scan no-text; поиск дальних глав, notes/bookmarks, reload >244000 слов. Footer Expanded/Compact/Hidden на 360/390/768/1024/1280/1440, pointer resize, fullscreen/auto-hide. JSON v3 с 5474 блоками экспортирован и восстановлен через UI. Полная физическая iOS/Android/браузерная матрица остаётся отдельной приёмкой; browser E2E runner не добавлен.

Предыдущая офлайн-приёмка больших документов: после остановки production-preview сервер не участвовал в reload, импорте TXT 1.52 MB/PDF 600 страниц, сохранении блоков, открытии Reading и восстановлении draft/Footer. Worker assets берутся из precache; ошибок консоли не обнаружено.

## Стабилизация Quiz, библиотеки, импорта и Arabic

Финальная production/PWA-проверка стабилизации: после остановки preview-сервера выполнены reload, импорт Arabic TXT, сохранение, инициализация чтения, Without Harakat и Block E из precache. Новые helpers/workers доступны офлайн; Console errors 0.

Quiz имеет X/Return/Restart на всех этапах, dirty-exit confirm, включая hash/navigation. Return сохраняет чтение и активное время; Restart сбрасывает только текущие answers/questionIndex/result. Незавершённая проверка не вызывает SessionManager. Для no-questions остаётся явное сохранение без comprehension score.

Library actions содержит Open/Favorite/Delete; Clear имеет отдельное подтверждение. Storage удаляет связанные texts/versions/chunks/state/annotations/sessions/answers/importJobs/draft одной транзакцией. Preferences и readingGoals остаются. Устойчивые удалённые IDs хранятся в settings/libraryRemoved; builtin code не удаляется. Запись включается в backup v3 даже пустой; v1/v2/v3 без неё принимаются. Поздний reader/import/session callback не восстанавливает удалённые данные. Quiet refresh сохраняет фильтры и не перезагружает страницу.

prepareReadingDocument проверяет свежий ID. loadReadingWindow проверяет owner, ключи, последовательность и wordStart/counts. ReadingRequest реализует latest-wins и unmount cancellation; промежуточные snapshots старого окна не сохраняются. Source language уточняется по ограниченной выборке script evidence независимо от library filter; до публикации язык можно явно изменить. Writer пересчитывает pending chunk metrics/order, исходный content неизменен; ошибка не публикует частичную книгу. Empty non-PDF имеет отдельную подсказку, scan PDF сообщает о необходимости OCR.

Arabic Harakat — проекция по Unicode Mark + Script_Extensions с защитой буквенной семантики hamza/maddah. Исходник и raw word index не меняются; карты toDisplay/toSource соединяют DOM Range/selection с исходными offsets. Работает во всех modes/A–E/Quiz и сохраняется отдельно для документа. Спецификация и Unicode-ссылки — docs/ARABIC_TEXT_PROCESSING.md.

Полный отчёт причин/файлов/рисков/проверок: docs/STABILIZATION_AUDIT.md. Технические спецификации — docs/READING_ENGINE.md, docs/BLOCK_READING.md. Миграций схемы не добавлено, IndexedDB не пересоздавалась. Физические iOS/Android/pen и редкие Quranic шрифтовые сочетания требуют отдельной приёмки.

## Phase 6: source offsets и QA

`textParagraphs` возвращает неизменный `body`, исходный `separator`, raw code-point `start/end` и UTF-16 `utfStart/utfEnd`. CRLF, CR, LF и пустые строки с горизонтальными пробелами распознаются без нормализации источника; один CRLF внутри абзаца не является двумя переносами. Block C, измерение Reading и BlockDisplay не предполагают delimiter длины 2. Word ranges, headings, annotations и Arabic projection продолжают ссылаться на оригинал.

Reading percent вычисляется из дробного canonical wordPosition, согласованного с Library; read words — floor этой позиции. Обновления UI не добавляют новый счётчик прочитанных слов. Guide/маска остаются независимыми от позиции и таймера.

`qa/runner.html` — отдельная dev-страница с настоящим приложением в iframe, пассивными PerformanceObserver/rAF/JS heap измерениями и Arabic font samples. Она не управляет сценарием и не импортируется production entry. Генератор создаёт воспроизводимые синтетические файлы в /tmp; `prepare-releases.mjs` инструментирует только disposable копии dist для проверки естественного SW lifecycle. Ни QA UI, ни fixture documents в production precache не включаются. Разделение runtime/QA не добавляет зависимости и не меняет IndexedDB v3.

## Локализация интерфейса

`services/localization.js`: четыре синхронных JSON-словаря, createTranslator с UI locale, интерполяция и форматирование, directionFor и применение HTML/manifest metadata. У поддерживаемых локалей fallback English доступен только в development; тесты проверяют все ключи/параметры/JSX-литералы. Ошибки и toast хранят ключи. Логика чтения и источники текста не зависят от UI locale. См. [docs/INTERFACE_LOCALIZATION.md](docs/INTERFACE_LOCALIZATION.md).

## Arabic rendering: логический текст и DOM

`core/textDirection.js` определяет направление абзаца первой сильной буквой, независимо от UI и наличия чисел. `components/BidiText.jsx` изолирует целые Arabic/LTR runs через `bdi`, не добавляя управляющие Unicode-символы и не меняя source. Arabic получает локальный `Noto Naskh Arabic` 400/600/700 из @fontsource 5.3.0, UI/fallback сохраняет Noto Sans Arabic. Latin/Cyrillic font choices не подменяются; explicit per-paragraph directions корректны и внутри mixed документов. Browser shaping выполняется штатно, без reverse/Presentation Forms.

`core/domText.js` переводит display UTF-16 offsets в текстовый узел/offset независимо от bdi nesting. Reading.measure, BlockDisplay auto-follow и BookView используют этот Range helper после существующей arabicProjection. Исходные wordRanges и annotation code-point maps остаются исходными. Focus span охватывает целое слово, включая marks. `core/unicodeWords.js` исправляет общий fallback без Intl.Segmenter, добавляя combining marks к слову; NFC и штатная сегментация не изменены. Движение/Timer/SessionManager/схема DB v3 сохранены.

`services/pdfTextQuality.js` загружается только для PDF. Это ограниченная диагностика прямых CMapType 2 streams: явный пустой bfchar destination даёт optional importInfo.textLayerWarning, отображаемый перед сохранением и в TextDetails. Неподдерживаемые encoding/filter/length и превышение бюджета диагностического stream пропускаются; это не новый PDF parser и не проверка всех семантических ошибок. Основной PDF.js extraction/paging/chunks не меняется. Предоставленный PDF имеет доказанное повреждение карты, поэтому warning не выдаётся за восстановленный текст; догадок и OCR нет. Подробнее — [ARABIC_RENDERING_FIX](docs/ARABIC_RENDERING_FIX.md).


## Mobile shell isolation — Phase 1

`src/styles/mobile.css` подключается в `src/app/main.jsx` после localization.css. Все правила находятся внутри `@media (max-width:767px)` и применяются к `.app-shell`/его потомкам. Mobile surface/text/border/radius tokens локальны shell, тема выбирается существующим html data-theme. Ширины ≥768 сохраняют прежний UI, включая tablet 768–1023. У Reader вне shell новый CSS не меняет geometry/chrome/palette. Дополнительных компонентов, media state hooks, routing, stores или dependencies в Phase 1 не введено. Навигация и language/theme controls используют прежние DOM/callbacks.

Safe-area и отступ под fixed bottom navigation задаются мобильными стилями; изменения Library layout и Reader controls отложены до своих фаз. Детали реализации и проверок: [docs/MOBILE_PHASE1.md](docs/MOBILE_PHASE1.md).


## Mobile Library и document dialogs — Phase 2

`modules/library/mobileLibrary.css` импортируется в main.jsx после mobile.css. Feature overrides применяются только при max-width:767px; на остальных ширинах скрываются только новые `.library-mobile` controls. Library сохраняет один набор React filter/query/collection state и существующий chunk search; mobile/desktop controls делегируют тем же render helpers/callbacks. Current draft card использует App draft/resume, не создаёт отдельный lifecycle.

Modal/ConfirmDialog принимают необязательный className; document preview, import и library confirmations имеют `document-dialog`. Дополнительный focus restoration выполняется только для mobile document dialogs. Dropdown принимает необязательный onToggle: Library закрывает соседние action panels только на mobile, где панель размещена над нижней navigation и имеет Close/focus return. Desktop поведение Dropdown не меняется. Reader/controller, workers/import pipeline, session persistence/schema и dependencies сохранены. Детали: [docs/MOBILE_PHASE2.md](docs/MOBILE_PHASE2.md).

## Mobile Reader UI — 2026-12-08

`Reading.jsx` остаётся единственным владельцем playback/session callbacks. Мобильный `mobilePanel` расширен состоянием Float; Settings использует прежний `panel` adapter и возвращает сохранённое предыдущее состояние. `MobileFloatingController` отвечает только за UI drag/resize и вызывает переданные callbacks. `MobileReaderAppearance` использует существующие ReaderColorField/ReaderRange. Глобальные `mobileReader*` preferences сохраняются через App/Dexie; document readingPreferences, движок и Desktop preferences не менялись. Новые стили ограничены `.reader-mobile` внутри max-width:767px. Карта состояний и верификация — в MOBILE_READER_REDESIGN_REPORT.md.
