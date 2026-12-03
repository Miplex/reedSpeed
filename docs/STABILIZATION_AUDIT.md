# Аудит и стабилизация ReadSpeed

**Свежая Phase 6 приёмка: 246/246 тестов, 20 файлов; build/Prettier проходят. Общий релизный статус — PARTIAL.** [Отчёт](../RELEASE_READINESS.md), [воспроизведение и аппаратная приёмка](TESTING.md). Ниже сначала сохранён исторический аудит стабилизации; актуальные дополнительные исправления перечислены в конце.

2 декабря 2026. До изменения изучены package.json, DEVELOPMENT_STATUS, ARCHITECTURE, Reading/ChunkedReading/ReadingGuide, ReadingEngine/Timer/TextAnalyzer, wordRanges/геометрия, SessionManager, импорт, Dexie, Library и Quiz. Исходная база: 149 тестов в 17 файлах, DB v3. Краткий предварительный отчёт с причинами/планом/рисками был передан до реализации.

## Проблемы, причины, исправления и риск регрессии

| Проблема                                         | Первопричина                                                                            | Исправление и основные файлы                                                                                                                              | Риск / проверка                                                               |
| ------------------------------------------------ | --------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| Drag менял read/progress                         | Read вычислялся через scrollTop + guidePosition; draft сохранял другую, motion-позицию  | Единая проекция word index в core/progress.js, Reading.jsx. Guide/маска не участвуют в подсчёте                                                           | Перемотка/resize/legacy restore: unit и реальные React tests, браузер         |
| D зависел от guide при завершении                | Дополнительный tail beat и условие пересечения последней строки направляющей            | Удалён активный tail clock, D завершает тот же word timeline; blockTailBeat старых backup игнорируется                                                    | Конец/последняя группа/100%/replay проверены                                  |
| Quiz нельзя закрыть/повторить                    | Компонент имел только ответы, Next и Complete                                           | X, Return, Restart, dirty-exit confirm и hash/navigation guard; core/quiz.js, Comprehension.jsx, App.jsx                                                  | Отмена/сброс/возврат не создают session, не меняют индекс/время               |
| Next в Quiz назывался «Вперёд на 20 слов»        | Использовался общий reading translation key                                             | Отдельный quizNext RU/EN/TR                                                                                                                               | Проверено в mobile Arabic Quiz                                                |
| Нет удаления/очистки                             | Storage не имел каскадного удаления; seed каталог всегда подмешивался                   | Транзакции удаления, все версии chunks/результаты/answers/notes/jobs/draft; settings/libraryRemoved для устойчивого скрытия примеров; Library/App/storage | Другие книги/настройки/цели не затрагиваются; rollback hooks и backup restore |
| Возможное возрождение удалённых данных           | Запоздавшие reader writes, import append и завершение Quiz могли записаться после purge | Проверки владельца/удалённого ID, import job guard, SessionManager guard; атомарный draft+textState                                                       | Тесты поздней записи и позднего результата после удаления                     |
| Новый импорт мог получать состояние старой книги | Reader сохранял document preferences в общие defaults; callbacks проверяли только stage | Локальные prefs книги, fresh DB lookup, session/text ID guards и сериализованные writes                                                                   | Новый импорт 0 слов; разные книги не делят cursor/prefs                       |
| Запуск до готовности                             | Авторизованный autoStart запускал Timer до fonts/measure                                | Ожидающий одноразовый запуск после готовности; отмена потребляет разрешение                                                                               | Deferred-font test: 10 s ожидания не вошли в elapsed                          |
| Устаревшее окно при async seek                   | changing ref отбрасывал новые requests, не было generation token                        | ReadingRequest/latest wins, inert/loading/error, stale results игнорируются                                                                               | Конкурирующий seek/unmount, сломанные ID/chunks                               |
| Legacy draft терял часть scroll                  | При отсутствии wordPosition использовалось начало выбранного chunk                      | Scroll-only restore переводится в глобальный fractional word index                                                                                        | Legacy 55% round-trip test                                                    |
| Конец большого документа повторял последнее окно | seek(0) был локальным                                                                   | Явный Replay после конца использует global 0                                                                                                              | Component test и EPUB: 6700/6700 → начало                                     |
| E группы менялись на границе окна                | Разбиение начиналось с local 0                                                          | Учтён baseWord % groupSize                                                                                                                                | Глобальная стабильность групп 1/2/3                                           |
| D имел только px высоту                          | Настройка не выражала количество строк                                                  | blockWindowLines 1–30, восстановление старой высоты в ближайшие строки                                                                                    | CSS clipping tests, source cursor не меняется                                 |
| Не было Harakat view                             | DOM Range опирался только на original UTF-16 offsets                                    | Arabic projection + forward/reverse map, исходный анализатор/данные неизменны                                                                             | Все режимы/Quiz, NFC/NFD, Quranic marks, raw source и word count              |
| Язык определял фильтр Library                    | source language без анализа наследовал UI filter                                        | Ограниченная script heuristic; пересчёт staged chunks; ручной override до публикации                                                                      | Arabic при RU → ar; English при RU → en; explicit tr сохраняется              |
| Пустой TXT предлагал OCR                         | noExtractableText использовал общую PDF-копию                                           | Раздельная UI-подсказка для non-PDF empty и PDF без text layer                                                                                            | Empty TXT / damaged EPUB / scan PDF без частичных книг                        |

Основной предварительный риск — смещения/прогресс и совместимость существующих draft/аннотаций. Оригиналы и DB не пересоздавались. Изменения ограничены существующими слоями и небольшими общими helpers; форматные движки и алгоритм завершённых метрик не заменялись.

## Файлы

Новые production-файлы:

- src/core/progress.js, arabic.js, language.js, quiz.js
- src/services/readerDocument.js

Изменённые production-файлы:

- src/app/App.jsx
- src/core/annotations.js, blocks.js, prompter.js, texts.js, session.js
- src/services/storage.js, contentStore.js, documents.js
- src/modules/reading/Reading.jsx, ChunkedReading.jsx, BlockControls.jsx, BlockDisplay.jsx
- src/modules/comprehension/Comprehension.jsx
- src/modules/library/Library.jsx
- src/data/translations/ru.json, en.json, tr.json
- src/styles/components.css, prompter.css

Тесты/зависимости:

- Новые tests/stabilization.test.jsx и tests/reading-interactions.test.jsx
- Обновлены tests/blocks.test.jsx и tests/screens.test.jsx под новые требования D/initialization
- package.json/package-lock.json: jsdom только как dev dependency для реальных React interaction tests

Документация: DEVELOPMENT_STATUS.md, ARCHITECTURE.md, README.md и docs/READING_ENGINE.md, BLOCK_READING.md, ARABIC_TEXT_PROCESSING.md, STABILIZATION_AUDIT.md.

## Миграции и данные

Schema остаётся IndexedDB v3; destructive migrations нет. Добавлены optional preferences arabicHarakat/blockWindowLines и запись settings/libraryRemoved. Последняя хранит только удалённые IDs, не содержимое книги, и не заменяет пользовательские preferences. Новые backup v3 всегда включают её, в том числе пустую. Старые backup без неё принимаются и восстанавливают обычную видимость каталога.

Удаление книги удаляет все её source revisions/chunks, progress/preferences/resume, annotations, sessions/answers, import jobs и соответствующий draft одной транзакцией. Clear удаляет все библиотечные данные, сохраняя preferences, интерфейс/язык/тему и readingGoals. Встроенные примеры устойчиво скрываются; код системного каталога остаётся частью приложения. Оригинальные PDF/ZIP/Blob приложение не хранит, отдельных Blob-таблиц нет.

saveReadingDraft проверяет существование опубликованного пользовательского ID и атомарно пишет draft+state. Старые callbacks ограничены session/text IDs. При ошибке оптимистичный draft откатывается, успешный Toast не выдаётся. Ошибка удаления/clear откатывает всю транзакцию; SessionManager не создаёт результат для удалённого ID. Очистка не даёт продолжающемуся import resurrect chunks. UI обновляется без reload и без сброса текущих фильтров.

## Проверки

- 200/200 тестов в 19 файлах: 149 прежних сценариев сохранены, 51 новый тест. Прежние ожидания автозапуска до измерения и px-only D обновлены под новое задание.
- React DOM/jsdom: реальный Pointer Events drag, неизменность index/progress/time/WPM, masks, deferred fonts, pause/resume, mode/Harakat switches, Quiz cancel/restart/return, global replay и отмена pending launch.
- Storage: каскад одной книги, сохранность другой, clear/preferences/goals, rollback ошибок, запрет поздней записи/результата, backup и legacy restore, language relabel без изменения source.
- Форматы: автоматический pipeline TXT/EPUB/DOCX/MD/HTML; в браузере дополнительно настоящий PDF text extraction. После каждого из шести импортов проверены Standard/Auto/Guided/RSVP и A–E. Пустой TXT, сломанный EPUB, PDF без слоя не добавили книг.
- Браузер: Guide 38→94% оставил scrollTop=39 и 20/185. D guide change оставил 46/520. Все mode/Harakat switches и reload оставили 46/520. На 360/390/768/1024/1280/1440 A сохранил 6633/6700, без overflow.
- EPUB 100 глав/6700 слов: Next/Previous у главы 99, переход к 100, последняя группа 6700–6700, auto-stop 6700/6700, явный replay к началу. Mobile Arabic Quiz reset: 0 выбранных ответов, затем возврат с 20/142. Console errors: 0.
- Удаление/восстановление UI на отдельном тестовом origin: backup до проверки; cancel оставил 10 книг, delete одной оставил 9, clear оставил 0, reload оставил 0, dark/theme сохранилась. Обычный import backup вернул 10 книг, закладку и связанный результат. Пользовательская библиотека другого origin не затрагивалась.
- Production build и Prettier прошли финальный прогон; единственное прежнее предупреждение — PDF.js chunk ~501 KB. TypeScript/ESLint scripts в проекте не настроены. Новых runtime dependencies нет.
- Production/PWA: после видимого статуса «Готово к работе офлайн» preview-сервер остановлен. Reload загрузил Library из кэша, затем без сервера выполнены импорт Arabic TXT, определение ar, сохранение, запуск Reader, Without Harakat и Block E. Отображена группа «أكل الطفل», счётчик 0/520; Console errors 0.

## Оставшиеся ограничения и ручная приёмка

Из известных критических ошибок задания нерешённых не осталось. Не выполнялась физическая матрица iOS/Android/стилуса/системных жестов; touch/pen используют общий Pointer Events controller, touch дополнительно проверен interaction test. Нужна редакторская приёмка редких Quranic ортографических сочетаний на целевых шрифтах. Автоопределение языка — эвристика, неоднозначные/смешанные документы следует проверить и при необходимости уточнить в import selector. PDF-сканы требуют внешнего OCR, DRM/сложная исходная вёрстка остаются прежними ограничениями.

## Phase 6 — повторная QA после стабилизации

На входе заново выполнены 200/200 и build. Итог: **246/246, 20 файлов**, build/Prettier успешны. Новых функций, runtime dependencies и DB migrations нет. Текущая готовность — **PARTIAL**, не полный аппаратный релиз. Подробная матрица и численные измерения вынесены в [RELEASE_READINESS.md](../RELEASE_READINESS.md).

| Новая проблема                                                                  | Причина                                               | Исправление / файлы                                                                                                         | Проверка                                                                                                                |
| ------------------------------------------------------------------------------- | ----------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| CRLF/spaced blank lines не выделяли абзацы C; неверные предположения об offsets | `split("\n\n")`, фиксированный delimiter `+2`         | `core/annotations.js`, `core/blocks.js`, `Reading.jsx`, `BlockDisplay.jsx`: исходные separators + UTF-16/code-point границы | Семь новых paragraph/heading/projection regressions; Short/Medium/Long через UI, C показывает целый абзац               |
| Ожидающее обновление смешивало новый HTML и старый cache                        | Network-first navigation                              | `services/offline.js`: единый cache-first shell/assets активной версии                                                      | Сначала воспроизведён unit failure v2 HTML/v1 cache; после исправления test PASS и браузер A→waiting B→reload A→close→B |
| SW logic changes не входили в cache version                                     | Hash только dist; binary через строку                 | `vite.config.js`, `app/main.jsx`: hash generator/bytes/sorted paths, updateViaCache none                                    | Два disposable releases, новый build cache, failed-install/cache fallback tests                                         |
| Проценты Library/Reading различались                                            | Reader использовал floor read вместо fractional index | `Reading.jsx`: percent из canonical position                                                                                | Component 12,75/80 →16% и 12 read; final production 15% и 5/39 согласованы                                              |

Новые проверки: 7 paragraph + 27 nine-mode/three-length + 8 Arabic corpus + 3 SW + 1 fractional progress. Добавлены `qa/generate-fixtures.mjs`, `qa/arabic-corpus.json`, dev-only `qa/runner.html`, `qa/prepare-releases.mjs`, `tests/release-qa.test.jsx`; дополнены offline/reader interactions. QA-код не попадает в dist и не имитирует действия пользователя.

Свежий UI: импорт шести форматов, автоязык/manual override, девять представлений на 11/660/29700 словах; 54 responsive/RTL сочетания без horizontal overflow, Dark/Light. EPUB 120 глав/4200 слов: last C/E, Previous/Next, Restart global 0. Quiz: dirty Return/confirm, paused reader, clear/retry, 3/3/100%; no-questions result. JSON export, delete 12→11, cancel clear, clear/reload→0, restore→12, тема/результаты целы. Cancel Hundreds.pdf не публикует частичную книгу.

PDF 2/600/40/4 страницы извлечены; scan отклонён с OCR-подсказкой. 600 страниц: 181800 слов, 7,65 с, JS heap peak 69 МБ; worker/process memory не измерены. API/worker 6.5.438, mismatch отсутствует. 501,34 kB PDF chunk превышает стандартный Vite 500 kB threshold; warning оставлен, функциональной ошибки не найдено.

В измеренных Auto/Guided прогонах p95 кадров 16,7 мс, long tasks 0; открытие Long: 304 мс, startup task до 187 мс. Это короткие прогоны конкретной среды, не доказательство отсутствия leak или проблем слабых устройств. TS/ESLint оценены, крупный refactor ради tooling не выполнялся. Подготовлены раздельные Desktop/Android/iOS/Stylus/PDF/Arabic/PWA manual сценарии в [TESTING.md](TESTING.md).

Финальный неинструментированный dist отдельно активирован после A/B test. Preview остановлен; reload Library, новая offline-вкладка Reader, восстановление paused state, импорт Small.pdf с PDF worker и Harakat toggle прошли. Console ошибок/предупреждений приложения в собранных logs нет. Physical Android/iOS/pen, standalone Firefox/Chrome, настоящий fullscreen, Quranic font/editorial review и длительное профилирование остаются открытыми пунктами, а не PASS.
