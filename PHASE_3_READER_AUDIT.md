# Phase 3 — Reader Audit & Mobile Architecture

Дата: 4 декабря 2026. **Выполнен только PROMPT 1. Реализация UI, навигации и финальная приёмка Phase 3 не начаты.** Основание — пользовательский Phase 3 prompt: «На этом этапе не изменять исходный код» и «дождаться отдельного одобрения реализации».

Документ различает **существующее поведение**, **наблюдения текущего аудита** и **предлагаемые изменения**. Ни один предлагаемый компонент/callback ниже ещё не добавлен. Phase 1 и Phase 2 сохранены.

## 1. Итог архитектурного решения

Предлагается один существующий Reader/controller и один набор reading state. Mobile UI — тонкая оболочка над текущими handlers, с отдельным CSS, действующим **только при `max-width:767px`**. На ≥768 новые mobile controls скрыты, существующие header/settings/footer/поведение остаются прежними.

Не создавать MobileReader с собственным ReadingEngine, Timer, RAF, word tracking или копией settings. Не переключать Reading/ChunkedReading на другой компонент по ширине. Не менять `key={draft.id}` в [App](src/app/App.jsx). Новый media state не должен управлять mount Reader.

Два принципиальных ограничения:

1. Строковое описание Block Reading из prompt не соответствует всем фактическим A–E. Сохранить действующие варианты; не превращать Page/Line/Paragraph Reading в RSVP ради дизайна. Подробности — раздел 4.
2. `await onSave()` сейчас **не подтверждает сохранение**: App не возвращает Promise из переданного Reader callback. Для будущей mobile Library navigation нужен отдельный узкий async adapter, не изменение общего onSave/Back. Подробности — раздел 8.

## 2. Проверенная архитектура

React 19 / Vite 6 / JSX / plain CSS. В [package.json](package.json) пакет Dexie — `^4.0.11`, **схема базы — v3** в [storage.js](src/services/storage.js). Упоминание Dexie v3 в prompt не является основанием менять версию зависимости. Новые зависимости или миграции не нужны.

```mermaid
flowchart TD
    App[App: draft, settings, saveDraft, hash navigation]
    Window[ChunkedReading: window loading and globalize]
    Reader[Reading: engine ref, timer, position, layout, handlers]
    Surface[Continuous / BlockDisplay / BookView / FocusView]
    Chrome[Header / settings / playback controls]
    Store[Existing Storage.saveReadingDraft]
    App -->|ordinary document| Reader
    App -->|large document| Window
    Window --> Reader
    Reader --> Surface
    Reader --> Chrome
    Chrome -->|existing handlers| Reader
    Reader -->|snapshot through callbacks| App
    App --> Store
```

На схеме показана существующая структура. Будущие mobile classes/presentational controls остаются внутри того же Reading; отдельного двигателя или store не добавляется.

## 3. Карта компонентов и ответственности

| Существующий компонент / файл                                                                                                                                                                    | Ответственность                                                                                                                                         | Граница будущего mobile UI                                                                                                                          |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| [App](src/app/App.jsx), `activeReading`, `ReadingScreen`, `start/requestStart/resume/saveDraft`                                                                                                  | Выбор Reading/ChunkedReading, snapshot документа, active draft, per-document resume, serialized writes, hash routes. Reader рендерится вне `.app-shell` | Только добавочный async callback для mobile Library после отдельного этапа UI. Существующие onBack/onFinish/onSave и desktop navigation сохраняются |
| [Reading](src/modules/reading/Reading.jsx), строка 81                                                                                                                                            | Общий controller всех режимов: refs, engine, geometry, active time, lifecycle, seek, surface и chrome                                                   | Добавочные mobile classes и организация controls; без переписывания controller                                                                      |
| `.prompter-header` в Reading, около строки 846                                                                                                                                                   | Back, brand, theme, fullscreen, tools                                                                                                                   | Compact Header; текущий desktop Back→Dashboard остаётся прежним                                                                                     |
| `.prompter-settings` в Reading, около строки 887                                                                                                                                                 | Mode/presentation, typography, guide/masks, footer, colors, annotations, document sections                                                              | Один существующий `panel` state, существующие поля/callbacks, mobile scrolling/focus/Escape                                                         |
| `.prompter-stage` / `.prompter-reading-surface` / `.prompter-viewport` / `article.prompter-text` в Reading                                                                                       | Caption, измерительный исходный текст, scroll surface, выбор видимого представления                                                                     | Сохранять DOM refs, source text и измерительную статью; не заменять её декоративной mobile разметкой                                                |
| `.prompter-controls` в Reading, около строки 1319                                                                                                                                                | Footer mode/resizer, progress, Restart, Previous, Play/Pause, Next, Finish, WPM, metrics/errors                                                         | Playback Control Panel с primary/secondary hierarchy; действия не исчезают                                                                          |
| [ChunkedReading](src/modules/reading/ChunkedReading.jsx)                                                                                                                                         | Загрузка окна текста, request token, `changing`, inert/loading/error, local↔global cursor                                                               | Новому leave callback понадобится тот же `globalize`, что onBack/onFinish; не новый chunk loader                                                    |
| [BlockControls](src/modules/reading/BlockControls.jsx)                                                                                                                                           | A–E cards и применимые variant settings                                                                                                                 | Переиспользовать состояние/ID A–E, не дублировать настройки                                                                                         |
| [BlockDisplay](src/modules/reading/BlockDisplay.jsx)                                                                                                                                             | Отображение A/B/C/E и standalone RSVP, B context, auto-follow B/C, source-preserving paragraphs/BiDi                                                    | Сохранить ranges, active fragment, paragraphs, own scroll и swipe semantics                                                                         |
| [BlockNavigation](src/modules/reading/BlockNavigation.jsx)                                                                                                                                       | A–C First/Previous/Next/Last, block/window status и progress                                                                                            | Сохранить доступность при скрытом общем footer                                                                                                      |
| [BookView](src/modules/reading/BookView.jsx)                                                                                                                                                     | Measured pagination, page/spread navigation, source anchors                                                                                             | Не заменять fixed CSS pages и не подменять navigation шагом 20 слов                                                                                 |
| [FocusView](src/modules/reading/FocusView.jsx), [FocusWordHighlight](src/modules/reading/FocusWordHighlight.jsx)                                                                                 | Focus lines, current whole word, focus anchor, собственная line navigation и optional smooth overlay                                                    | Не разрезать арабское слово и не смешивать Focus с другими режимами                                                                                 |
| [ReadingGuide](src/modules/reading/ReadingGuide.jsx)                                                                                                                                             | Pointer/keyboard guide, percentage, grip, live mask preview                                                                                             | Hit area не должна перехватывать selection/scroll/swipe/footer drag                                                                                 |
| [PresentationControls](src/modules/reading/PresentationControls.jsx), [Appearance](src/modules/reading/Appearance.jsx), [ReadingSurfaceControls](src/modules/reading/ReadingSurfaceControls.jsx) | Presentation options и независимые фон/цвета документа                                                                                                  | Сохранять применимость, values и palette inheritance                                                                                                |
| [Annotations](src/modules/library/Annotations.jsx), [BidiText](src/components/BidiText.jsx)                                                                                                      | Notes/bookmarks/selection offsets и mixed-direction runs                                                                                                | Phase 2 разметку/данные не переписывать; Reader toolbar только делегирует                                                                           |

## 4. Фактические режимы и расхождение со «строкой блоков»

Источники: [blocks.js](src/core/blocks.js), [blockNavigation.js](src/core/blockNavigation.js), [presentation.js](src/core/presentation.js), [Reading](src/modules/reading/Reading.jsx), [BlockDisplay](src/modules/reading/BlockDisplay.jsx).

| Существует                     | Текущее поведение, которое необходимо сохранить                                                                     |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------- |
| Standard (`standard`)          | Ручной continuous scroll; общий timer и cursor; footer Previous/Next сдвигают на 20 слов, кроме Book                |
| Auto Scroll (`auto`)           | Движение по measured geometry/weighted beats с target WPM; pause/seek/active time общие                             |
| Guided Teleprompter (`guided`) | То же движение с guide/masks. Движение guide не меняет canonical cursor или скорость текста                         |
| Standalone RSVP (`rsvp`)       | Discrete показ **одного** слова, использует E renderer, но остаётся отдельным mode                                  |
| A — Page Reading               | Блоки по измеренным строкам и доступной высоте, manual/auto/delay; A–C navigation                                   |
| B — Line Blocks                | 2/4/6/8/custom строк, previous/future context; auto-follow длинного active content                                  |
| C — Paragraph Reading          | Целые абзацы исходного документа, manual/auto; длинный абзац прокручивается, не переписывается в группы             |
| D — Focus Window               | Continuous motion, ограниченное окно около guide, настройки высоты/скрытия; **не discrete BlockDisplay**            |
| E — Group Reading              | Discrete группы 1/2/3 слова, punctuation timing, target WPM, pause/seek; отличается от standalone RSVP              |
| Continuous                     | Базовое представление для Standard/Auto/Guided; effective presentation для block/RSVP также continuous              |
| Book                           | Отдельное представление только для Standard/Auto/Guided; measured pages/spread, собственная page navigation         |
| Focus                          | Отдельное представление только для Standard/Auto/Guided; line groups и whole-word highlight текущего canonical word |

**Установленное расхождение:** BlockDisplay выводит `p`/BidiText для целого блока; A/B/C могут занимать много строк. E центрирует группу, допускает перенос длинного содержимого. Отдельного выбора «центрального слова блока» в A–E нет. Focus выделяет **текущее** слово по canonical index, а не среднее слово любого A–E блока. Заявлять, что все A–E уже реализуют одну стабильную однострочную строку с central-word focus, было бы неверно.

**Предлагаемая граница одобрения:** сохранить эту фактическую семантику и переработать только mobile chrome. Строковой ориентир применять к существующим RSVP/E/Focus настолько, насколько он не меняет их контракт. Если требуется универсальная новая строковая механика, её нельзя незаметно включать в этот UI этап: она противоречит запрету изменения алгоритмов/группировки и требует отдельного уточнения scope.

### Наблюдения в браузере

Реальный App, учебный `ru-garden`, 143 слова, RU/Light, 390×844, paused, начало документа. В каждом варианте выполнены Next → Previous:

| Mode                     | Начальный видимый диапазон | Progress после Next      | После Previous |
| ------------------------ | -------------------------- | ------------------------ | -------------- |
| Standard / Auto / Guided | Continuous                 | 14% (20 слов)            | 0%             |
| RSVP                     | 1–1                        | 1%                       | 0%             |
| A                        | 1–36                       | 25%                      | 0%             |
| B, 4 строки              | 1–17                       | 12%                      | 0%             |
| C                        | 1–32                       | 22%                      | 0%             |
| D                        | Continuous window          | 14%                      | 0%             |
| E, 2 слова               | 1–2                        | 1%                       | 0%             |
| Book                     | Measured page              | 29% (следующая страница) | 0%             |
| Focus                    | Current word `В`           | 14%, current word `двор` | 0%             |

Размеры групп A/B зависят от geometry и не являются константами. Округлённый percent не различает шаг 1 и 2 слова на коротком тексте; проверять нужно canonical index/ranges, а не только percent. Данные: [modes.json](docs/phase3-baseline/modes.json), [presentations.json](docs/phase3-baseline/presentations.json).

## 5. Reading state и lifecycle

### Состояние

| Источник            | Существует                                                                                                                                                                            |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `engine.current`    | [ReadingEngine/Timer](src/core/reading.js): draft, elapsed milliseconds, monotonic `performance.now()`, start/pause/restart/snapshot                                                  |
| Refs Reading        | `position.current` — fractional **local word index**, `beat`, geometry, blocksRef, blockWait, measured/fontsReady, pendingPlay, active, prefsRef, callbacks, operations, shifting     |
| React state Reading | documentPrefs, ready/paused/seconds/read, blocks/blockIndex, panel/fullscreen/error/busy/notes/selection, chromeHidden/viewportHeight                                                 |
| Preferences         | readingDefaults → settings → documentPrefs; mode/presentation/typography/guide/masks/footer/surface/block settings. Mode/variant change сейчас вызывает pause и сбрасывает block wait |
| Chunk window        | baseWord=`windowInfo.wordStart`, basePoint=`pointStart`, totalWords, lower/upper/window version. Локальный index не равен глобальному, если baseWord>0                                |
| App/Dexie           | Один global draft, per-document readingResume/preferences, sourceIdentity, textSnapshot. Это не несколько параллельных engine/quiz sessions                                           |

### Lifecycle Reading

1. Mount создаёт refs/state из draft. App сохраняет Reader key равным draft.id. `paused` первоначально true; explicit new Start может установить pending autoStart, восстановление остаётся paused.
2. ResizeObserver следит за area/article. `document.fonts.ready` разрешает готовность layout. `measure()` строит DOM/source geometry, blocks и beats, сохраняя source word anchor при resize/типографике.
3. `startWhenReady()` запускает timer только после измерения и загрузки fonts при наличии pendingPlay. Внешняя оболочка не должна вызывать resume сама.
4. Mount effect устанавливает один RAF loop, interval 1000 ms для UI seconds/autosave, observers и selection/visibility/fullscreen/pagehide listeners. RAF продолжает существовать в paused state, но движение выполняет только при active.
5. RAF выбирает `advanceDiscrete` для RSVP/A/B/C/E; `renderPosition` для Auto/Guided/Block D; dt ограничен 0.1 s. Standard сам не начинает motion.
6. `pause()` синхронно снимает pendingPlay/active, останавливает Timer и вызывает persist. `snapshot()` читает refs/timer, а не запаздывающий React state `seconds`.
7. Seek обновляет canonical position, beat, progress и pace origin; Book и A–C используют специальные navigation paths. Guide изменяет overlay/mask, не эту позицию.
8. Hidden document вызывает pause; pagehide/unmount сохраняют snapshot. Cleanup отменяет RAF, interval, ResizeObserver, listeners, восстанавливает body overflow.

Важно: выражение `useRef(new ReadingEngine(draft))` вычисляется при каждом render, хотя используется прежний `engine.current`. Проверка только числа constructor calls не равнозначна проверке двух активных engines. Не оптимизировать существующий паттерн в mobile UI задаче; не добавлять второй используемый engine. Keyboard effect сейчас пересоздаёт handler с cleanup на renders — не менять его dependencies ради «оптимизации», иначе возможны stale closures.

Новые UI renders сами по себе не должны добавлять timer/RAF/listeners. Нельзя создавать engine или копировать mount effect в mobile component. Нельзя remount Reader из-за width, theme, panel, footer mode или settings sheet.

### Snapshot и метрики

`Reading.snapshot()` (около строки 263) объединяет engine snapshot с `readingPreferences`, local `wordPosition`, scroll percent окна, blockWait, blockTailBeat=0 и blockPosition (index + global startWord). Затем [globalReadingDraft](src/services/readerDocument.js) переводит local word index и percent в значения полного документа и сохраняет полный textSnapshot.

[readingProgress](src/core/progress.js) задаёт read/remaining/percent от позиции. Это не накопительный счётчик нажатий Next: перемотка назад корректно уменьшает текущую позицию без повторного суммирования слов. Target WPM (50–1000, step 10) — setting; Actual WPM — отдельный live pace относительно rate origin/active time после resume/seek. [SessionManager](src/core/session.js) рассчитывает итоговые session metrics при complete; navigation не должна вызывать complete.

## 6. Callback map

| Существующий callback / handler                 | Контракт                                                                                               | Риск для будущей оболочки                                                                           |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------- |
| `toggle`, `pause`, `restart` в Reading          | Управляют тем же engine/timer/position; restart сбрасывает попытку чтения намеренно                    | Не реализовывать аналогичные функции в UI component                                                 |
| `stepBlock(direction)`                          | A–C block starts; Book pages; continuous/Focus footer ±20 слов; RSVP/E и другие discrete — blockTarget | Универсальный Next с фиксированными N словами нарушит semantics                                     |
| `navigateBlock(action)`                         | A–C First/Last/Previous/Next, global boundary seek при chunked                                         | Сохранить navigation при hidden footer                                                              |
| `seekPresentation`                              | Общий source cursor, global seek на границе окна                                                       | Не сохранять page number как независимый cursor                                                     |
| `updateSettings(patch)`                         | Document prefs; theme делегируется глобальному updateSettings. Mode/variant pause уже существует       | Не создавать mobile settings store; не менять global defaults                                       |
| `onSave` из App                                 | Guard по draft id/textId/stage, вызов saveDraft **без return**                                         | Promise/boolean из него сейчас получить нельзя                                                      |
| `onBack(snapshot)`                              | Header вызывает pause→snapshot; chunked wrapper globalize; App await saveDraft→Dashboard               | App не проверяет false перед navigate. Это существующая desktop семантика; не исправлять её попутно |
| `onFinish(snapshot)`                            | Переход в quiz после сохранения                                                                        | Нельзя использовать как leave-to-Library                                                            |
| `onLaunched`                                    | Снимает launchId/pending explicit start                                                                | Не обходить при pause/navigation                                                                    |
| `onWindowShift`, `onSeekGlobal`, `onSeekOffset` | Globalize/current window, cancellation/latest request, active-state transfer                           | Только ChunkedReading владеет load/index/version и global/local translation                         |
| Annotation callbacks / `onLoadWhole`            | Existing note/source operations                                                                        | Не загружать целиком большой документ ради mobile chrome                                            |

## 7. CSS map и desktop protection

| Существующий файл                                                                                                                                                                                                           | Роль / границы                                                                                                                             | Предлагаемая защита                                                              |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------- |
| [main.jsx](src/app/main.jsx)                                                                                                                                                                                                | Fonts; tokens→typography→components→responsive→prompter→localization→Phase 1/2 mobile styles                                               | Только добавить новый import в конце, без перестановки существующих              |
| [prompter.css](src/styles/prompter.css)                                                                                                                                                                                     | Reader flex/100dvh, controls, settings, guide/mask/block. Sidebar ≥1024, overlay ≤1023; mobile ≤767; landscape ≤560h; container query ≤309 | Файл не менять; новые overrides отдельно и только mobile                         |
| [presentation.css](src/modules/reading/presentation.css)                                                                                                                                                                    | Book/Focus geometry/visuals, ≤600 и reduced motion                                                                                         | Не менять ради единой mobile раскладки всех режимов                              |
| [blockNavigation.css](src/modules/reading/blockNavigation.css)                                                                                                                                                              | A–C navigation, ≤500                                                                                                                       | Сохранить исходные правила ≥768; mobile overrides в новом scope                  |
| [readingSurface.css](src/modules/reading/readingSurface.css)                                                                                                                                                                | Независимая поверхность документа                                                                                                          | Не переопределять общий reading palette новым chrome                             |
| [tokens.css](src/styles/tokens.css), [typography.css](src/styles/typography.css), [components.css](src/styles/components.css), [responsive.css](src/styles/responsive.css), [localization.css](src/styles/localization.css) | Shared primitives, Arabic/fonts/RTL, layout и breakpoints                                                                                  | Полностью сохранить в этом этапе                                                 |
| [mobile.css](src/styles/mobile.css), [mobileLibrary.css](src/modules/library/mobileLibrary.css)                                                                                                                             | Phase 1 shell и Phase 2 Library/dialogs                                                                                                    | Не редактировать: Reader вне app-shell; не распространять новые стили на Library |

Предлагаемый **новый** файл `src/modules/reading/mobile.css` пока отсутствует. Все layout/paint rules — внутри `@media (max-width:767px)` и Reader-specific classes (`reader-mobile-*`/`.prompter`). Для новых mobile-only элементов допустим отдельный hide guard на противоположной media query; он скрывает только новые controls, не существующий desktop UI. Проверять specificity: общие `.prompter .button` не должны случайно сделать mobile-only кнопку видимой на desktop.

Не использовать ≤1023 как mobile boundary, pointer:coarse или UA detection. Tablet 768–1023 защищён целиком. Fractional widths и zoom проверять на отсутствие одновременно видимых двух наборов chrome. Не менять root CSS variables, base Button/Select defaults, общие min/max footer или font/palette defaults.

## 8. Предлагаемая mobile architecture и безопасная Library navigation

### PROMPT 2: только оболочка после одобрения

1. **Compact Header:** существующие brand/document context, theme/fullscreen/tools. Не добавлять лишний ряд действий. До реализации PROMPT 3 оставить честный Back→Dashboard: нельзя подписать старую кнопку «Library», пока она ведёт на Dashboard. После проверки нового async flow mobile Library заменит видимое mobile Back action; desktop Back остаётся тем же.
2. **Reading Surface:** сохранить main/area/article refs, caption, guide, source geometry, conditional renderers и их own navigation. Не добавлять wrapper с transform/overflow, меняющий containing block или clipping текста. Source font/preferences не сбрасывать в новые defaults.
3. **Playback Panel:** visually primary Play/Pause, Previous/Next/progress/Target WPM; Restart/Finish/metrics/режим/footer controls остаются доступны во вторичном уровне. Использовать существующие handlers, не вычислять новые позиции/скорость в chrome. Footer height/resizer/opacity/autohide/restore сохраняются. Общий [footerBounds](src/core/footer.js) не менять: compact min=208, expanded min=280, с viewport caps. Уменьшение фактической высоты отдельно от bounds создаст несогласованные ARIA/drag values.
4. **Settings:** переиспользовать aside и `panel`, existing controls/applicability. Mobile close возвращает focus на tools; Escape работает и при focus на поле без изменения desktop keyboard handler. Не объявлять aria-modal без реального modal/focus/inert поведения. Открытие settings само по себе не должно останавливать чтение; существующая mode-change pause сохраняется.
5. **Typography/RTL:** новые chrome colors/touch spacing scoped отдельно от reading surface. Минимум 44×44 для buttons; RTL logical layout, целые Arabic words/marks, без tracking/letter splitting. Primary button contrast проверять независимо от пользовательской палитры документа.

Предпочтительно CSS-first и небольшие добавочные classes к существующему JSX. Отдельный presentational `MobileReaderChrome` допустим только если действительно упрощает layout: props от текущего controller, никаких engine effects/новой сессии/параллельных prefs. Извлекать или переписывать desktop renderer не требуется.

### PROMPT 3: отдельный этап после проверки UI

Предлагаемый новый `onOpenLibrary` adapter проходит App→ChunkedReading→Reading. Его пока нет.

1. Mobile-only handler блокирует повторное нажатие локальным in-flight ref/UI busy; бизнес-состояние чтения не дублируется.
2. Синхронно вызывает существующий pause, затем **свежий** snapshot из refs/Timer. Нельзя брать старый draft из props или ждать React seconds.
3. ChunkedReading вызывает существующий globalize. Во время changing/loading/error новая навигация не должна сохранять несогласованное окно; inert/guard/retry переиспользуются.
4. App проверяет owner id/textId/stage и ждёт **saveDraft(globalSnapshot)**. Нужен return его boolean/Promise из нового adapter; существующий onSave не переделывать.
5. `pause()` уже запустил autosave; финальная запись ставится в существующую serialized queue. Одна navigation attempt не означает ровно одну DB write: interval/unmount также легально сохраняют snapshot. Не отключать autosave ради искусственного счётчика теста.
6. Только success и всё ещё тот же active draft разрешают navigate('library'). Не вызывать onFinish, quiz или SessionManager.complete.
7. Failure оставляет Reader paused, показывает localized error и доступный retry даже при скрытом footer. Снимается только UI busy, cursor/time/prefs не сбрасываются. Повторное быстрое нажатие не создаёт вторую navigation operation.
8. Library Phase 2 уже использует draft/resume. Восстановление текущего документа остаётся paused; другой документ идёт через requestStart/replace confirmation/sourceIdentity. Global word index не заменять номером страницы/окна.

Это добавочная mobile integration, а не изменение existing desktop Back или исправление его error path. Подробные отчёты UI/navigation/final QA создаются только после соответствующей реализации.

## 9. Риски и наблюдаемые UX-проблемы

| Риск / существующее наблюдение                                           | Предлагаемое решение                                                                               | Проверка                                                            |
| ------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| Перепутать реальные A–E с единой строкой                                 | Принять сохранение существующей семантики из раздела 4; не менять blocks.js/BlockDisplay алгоритмы | Ranges/word order всех A–E до/после                                 |
| Media render remount или второй engine                                   | Один ReadingScreen/key/controller; mobile controls только presentation                             | 767→768→767 в play/pause, active time/cursor/RAF cleanup            |
| CSS меняет page/line geometry                                            | Сохранить source anchor и измерительные DOM nodes                                                  | Book/B/A pagination resize/font/RTL, без пропусков/дубликатов       |
| `await onSave` даёт ложный success                                       | Отдельный async adapter к App.saveDraft                                                            | Promise rejection/false, retry, owner race                          |
| Local chunk cursor сохранён как global                                   | Обязательный existing globalize до save                                                            | Nonzero baseWord, boundary shift/loading/error                      |
| Close settings теряет keyboard focus: в браузере activeElement стал BODY | Mobile-only focus return к tools; не применять к desktop                                           | Close/Escape, keyboard fields, resize                               |
| Escape из input игнорируется существующим global key guard               | Mobile settings-local обработка, без правки desktop effect                                         | Input/select/range + Escape; fullscreen priority                    |
| Book footer подписан «Вперёд на 20 слов», хотя handler листает страницу  | Mobile-only label в соответствии с текущим handler; desktop label не менять                        | Book page navigation и accessible name                              |
| Controls скрыты или перегружены footer                                   | Сохранить primary/secondary доступ и restore; не удалять resizer/Finish/First/Last                 | Compact/expanded/hidden, low height, keyboard                       |
| Guide/swipe/footer drag конфликтуют с новым sheet                        | Не добавлять общий touch-action:none; ограничивать grip зоны                                       | Pointer cancel/capture, selection, scroll и физические touch tests  |
| New colors протекают в Arabic/content/custom surface                     | Scoped chrome tokens, существующие BidiText/arabicProjection/sourceRange                           | UI locale отдельно от document dir; Harakat и mixed text            |
| Нет детерминированного pixel baseline                                    | Использовать реальные App screenshots и frozen source manifest                                     | Те же browser/fonts/theme/viewport/mode/anchor/UI states, без масок |

## 10. Файлы для будущих изменений

**Разрешённый узкий набор после одобрения:**

- Новый `src/modules/reading/mobile.css` — только mobile styles.
- [Reading.jsx](src/modules/reading/Reading.jsx) — classes/markup/accessibility chrome и минимальные mobile-only UI handlers; engine/motion/seek/snapshot/lifecycle блоки не переписывать.
- [main.jsx](src/app/main.jsx) — один дополнительный stylesheet import, без перестановки текущих.
- [App.jsx](src/app/App.jsx), [ChunkedReading.jsx](src/modules/reading/ChunkedReading.jsx) — только новый navigation adapter и его globalization в PROMPT 3; старые callbacks сохранить.
- Четыре [translation dictionaries](src/data/translations) — только необходимые новые mobile labels с parity.
- Тесты: дополнения к [reading-interactions](tests/reading-interactions.test.jsx), [stabilization](tests/stabilization.test.jsx), [large-documents](tests/large-documents.test.js), [presentation](tests/presentation.test.jsx) либо отдельные mobile chrome/navigation cases.
- `PHASE_3_READER_UI_REPORT.md`, `PHASE_3_NAVIGATION_REPORT.md`, `PHASE_3_FINAL_REPORT.md`, DEVELOPMENT_STATUS/ARCHITECTURE — после фактической реализации соответствующих этапов.

**Не изменять ради этого redesign:**

- Все `src/core/*`, включая [reading.js](src/core/reading.js), [prompter.js](src/core/prompter.js), [blocks.js](src/core/blocks.js), [progress.js](src/core/progress.js), [presentation.js](src/core/presentation.js), [session.js](src/core/session.js), [footer.js](src/core/footer.js), [guide.js](src/core/guide.js), [domText.js](src/core/domText.js), [arabic.js](src/core/arabic.js), [unicodeWords.js](src/core/unicodeWords.js).
- [Storage](src/services/storage.js), [readerDocument](src/services/readerDocument.js), content/import/backup services/workers, schema/models, dependencies/lockfile и build configuration.
- Существующие shared CSS, Phase 1/2 styles/components и [ui.jsx](src/components/ui.jsx); использовать primitives без изменения их defaults.
- Измерительные/word-rendering механизмы BlockDisplay/BookView/FocusView/FocusWordHighlight/ReadingGuide. Если задача потребует их изменения, сначала отдельно обосновать расширение scope; это не часть одобренной mobile оболочки.
- Android/Capacitor и другие существующие файлы вне web Reader. В рабочем дереве есть более ранние изменения; blanket reset/перезапись запрещены.

## 11. Выполненные проверки и сохранённый baseline

- Свежий `npm test`: **320/320 тестов, 25/25 файлов**. Новые tests/source changes в аудите не создавались. Production build в этом audit-only шаге не запускался; он обязателен после реализации.
- Исходники, tests, qa/public assets, package/lockfile и Vite/index зафиксированы SHA256: [source-manifest.json](docs/phase3-baseline/source-manifest.json). В конце аудита содержимое этих 130 файлов повторно проверяется.
- **24 desktop кадра до изменений**, реальные App/fonts: RU/Light Auto/Continuous с settings closed/open на 768/1024/1280/1440 (8), RU/Light Standard Book/Focus на четырёх ширинах (8), AR UI/Dark Auto/Continuous с settings closed/open на четырёх ширинах (8). AR UI использует тот же русский документ с собственным LTR — это проверка независимости UI/content directions, а не полный тест арабского документа.
- Desktop metadata/geometry: [desktop.json](docs/phase3-baseline/desktop.json); hashes и размеры кадров — [capture-manifest.json](docs/phase3-baseline/capture-manifest.json). Это **before baseline**, а не заявление о пройденном before/after сравнении будущего дизайна.
- Mobile 360×800, 390×844, 412×915, 767×900: root overflow нет, footer=208 px; stage соответственно 536/580/651/636 px. [mobile.json](docs/phase3-baseline/mobile.json). Девять modes и Book/Focus проверены отдельными paused Next/Previous сценариями; screenshots сохранены рядом.
- Console errors в проверенном browser flow не обнаружены. Активное чтение/все punctuation timings/guide touch/chunk boundary races в браузере заново полностью не прогонялись: соответствующие существующие unit tests прошли, полноценный mobile QA остаётся после реализации.
- Physical devices, keyboard/notch, Safari/Firefox, full screen и длинные документы/Arabic text во всех combinations в этом аудите не объявляются проверенными.

QA harness [presentation-harness.jsx](qa/presentation-harness.jsx) полезен для сценарных тестов, но его порядок CSS/font imports отличается от App, и он монтирует отдельную development fixture. Он не заменяет pixel baseline реального App. Скриншоты этого аудита получены через обычный UI, без изменения source или чтения private engine state.

Перед реализацией сравнить manifest с рабочим деревом. Если за время согласования изменились Reader/fonts/styles/данные или browser environment, снять актуальный baseline **до** source edits. Для воспроизведения использовать тот же seed text, paused source anchor 0, mode/presentation, footer compact=208, font 20 / line-height 1.9 / text width 680, guide 38%, theme/UI locale, viewport, panel и scroll positions из metadata. Settings-open и settings-closed сравнивать отдельно; не маскировать ошибки layout.

## 12. Независимые gates после одобрения

1. **Mobile chrome:** CSS/classes/primary controls/settings; существующий Back остаётся правдивым до следующего этапа. Проверить 360/390/412/767 и переход 767→768. Все A–E/RSVP/Book/Focus используют прежние handlers. Сохранить desktop baseline без необъяснённых отличий; затем UI report.
2. **Safe navigation:** paused/active Reader, fresh snapshot, chunked nonzero baseWord, save false/rejection, retry, repeated click, concurrent autosave/window change, owner identity, correct prefs/WPM/time и paused Resume. Ни complete/quiz, ни новый attempt id при обычном Resume. Затем navigation report.
3. **Final QA:** RU/EN/TR/AR, Light/Dark/custom surfaces, fonts/Harakat/whole words, pointer/keyboard/fullscreen, long docs/low heights; один используемый engine, один active RAF/interval lifecycle. Все существующие tests и build, полный desktop before/after на 768/1024/1280/1440 без необъяснённых diff; final report с реальным охватом/ограничениями.

**Контрольная точка:** этот архитектурный отчёт готов к рассмотрению. Требуется отдельное одобрение реализации, как указано в PROMPT 1. UI и переход Reader → Library до этого одобрения не реализуются.
