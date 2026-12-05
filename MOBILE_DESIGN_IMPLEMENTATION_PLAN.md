# ReadSpeed: план мобильного редизайна Premium Minimal

Дата: 4 декабря 2026. **Phase 1 и Phase 2 одобрены пользователем и выполнены 4 декабря 2026. Phase 3 не начат.** Результаты и проверки: [Phase 1](docs/MOBILE_PHASE1.md), [Phase 2](docs/MOBILE_PHASE2.md). Остальные фазы ниже остаются планом; референсы используются как визуальные ориентиры, а не замена работающих компонентов.

Основание: [аудит](MOBILE_UI_AUDIT.md), [компоненты](CURRENT_COMPONENT_MAP.md), [риски](RISK_ASSESSMENT.md). После **каждой** фазы обязательна проверка desktop по [checklist](DESKTOP_REGRESSION_CHECKLIST.md). Следующую фазу нельзя начинать при необъяснённом desktop diff или нарушении Reader invariants.

## Решение по разделению mobile/desktop

| Подход                     | Применимость к текущему коду                                                                                                   | Решение                                                                                                            |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------ |
| CSS media queries          | [responsive.css](src/styles/responsive.css) уже отделяет shell на max-width:767. Большинство cards/forms используют общий HTML | Основной способ; новые правила только внутри `@media (max-width:767px)` и feature scope                            |
| Responsive rendering       | В [App](src/app/App.jsx) один ReadingScreen с key=draft.id; mount влияет на engine/timer                                       | Допустим только для небольшого chrome/toolbar; Reader/controller не заменять и не дублировать                      |
| Shared business logic      | App callbacks, core/services уже обслуживают все экраны                                                                        | Использовать существующие props/handlers; новый router/store/data layer не нужен                                   |
| Isolated mobile components | Нужны лишь там, где иначе mobile controls становятся неуправляемыми                                                            | Маленькие presentational components рядом с feature; не создавать параллельный `MobileApp` или новый Reader Engine |
| Desktop protection         | Глобальные primitives и Reader geometry общие                                                                                  | Additive scoped CSS; не переписывать base selectors и defaults ради mobile                                         |

Предлагаемая граница — **<768 CSS px**. На ≥768 остаются прежние desktop/tablet DOM layout/styles/behavior. `pointer:coarse`, UA detection и размер физического экрана не заменяют эту границу. Phone landscape ≥768 использует прежний tablet layout; изменение этого решения требует отдельного согласования.

Возможные **новые**, ещё не существующие файлы: `src/styles/mobile.css` для shell/features и `src/modules/reading/mobile.css` для Reader chrome. Их создание допустимо только после одобрения. Все rules должны иметь внешний mobile media gate; mobile CSS custom properties задавать внутри mobile scope, а не глобально. Импорт согласовать с текущим cascade [main.jsx](src/app/main.jsx) и локальными [presentation.css](src/modules/reading/presentation.css), [blockNavigation.css](src/modules/reading/blockNavigation.css). Не менять [tokens.css](src/styles/tokens.css) для desktop, не добавлять UI dependency.

CSS-first не означает прятать вторую копию Reader: сохраняется один engine, один reading viewport и один canonical cursor. Если нужны два набора chrome controls, скрытый набор исключён из layout/accessibility/focus и не имеет собственной state machine. Предпочтительнее один адаптивный набор controls. CSS visual order должен совпадать с логическим reading/focus order; для крупных перестановок non-reader экранов допускается узкая mobile presentation с общими данными, без дублирования вычислений.

## Визуальный контракт для реализации

Это предлагаемые параметры для проверки, а не уже изменённые design tokens:

- Library ([Library](src/modules/library/Library.jsx), [TextCard](src/components/ui.jsx)): header → поиск/import → current draft, если есть → cards. Filters во вторичном доступном panel; active filter summary и reset видимы. Использовать имеющиеся title/language/category/word count/progress; не придумывать author/cover. Empty/filter-empty/import-error — разные сообщения.
- Reader ([Reading](src/modules/reading/Reading.jsx)): текст имеет высший визуальный приоритет. Компактный header с Library/tools; Play/Pause — главный control, Previous/Next/WPM/progress остаются доступны. Restart/Finish и расширенные настройки не теряются во вторичной панели. Не включать всеобщий single-word display: A–E, Book/Focus и RSVP сохраняют своё поведение.
- Statistics ([Statistics](src/modules/statistics/Statistics.jsx), [ProgressChart](src/components/Chart.jsx)): ключевые существующие metrics → существующий chart → history/goals; компактный период/filters. Без Reading by Hour и новых вычислений из картинки. При отсутствии данных — честный empty state, без демонстрационного графика.
- Для shell/cards/forms ([App](src/app/App.jsx), [ui.jsx](src/components/ui.jsx)): спокойные Light/Dark surfaces, один accent, интервалы кратные 4/8 px, mobile page gutters ориентировочно 16–20 px, cards radius ориентировочно 16–20 px. Итоговые значения принимать по реальным 360/390 screenshots.
- Primary touch targets ≥44×44 CSS px, расстояние между соседними controls желательно ≥8 px; controls доступны одной рукой, с видимым focus. Не уменьшать font input ниже 16 px там, где это вызывает нежелательное iOS zoom.
- Учитывать `env(safe-area-inset-*)`, 100dvh/visualViewport, keyboard, browser chrome, reduced motion. Не перекрывать текст app bottom-nav внутри Reader.
- Text contrast target ≥4.5:1, крупный текст и значимые UI boundaries ≥3:1. Reader surface и UI theme тестировать отдельно; существующий manual palette warning не скрывать ([ReadingSurfaceControls](src/modules/reading/ReadingSurfaceControls.jsx)).
- RU/EN/TR/AR: все новые labels через [localization.js](src/services/localization.js) и четыре существующих словаря. Logical CSS и per-content direction; Arabic без letter splitting/tracking и forced LTR. Иконки навигации используют действующий directional-icon contract.

## Контракт Reader → Library → документ

Точки интеграции: [App](src/app/App.jsx) `saveDraft/requestStart/start/resume/navigate`, [Reading](src/modules/reading/Reading.jsx) `pause/snapshot`, [ChunkedReading](src/modules/reading/ChunkedReading.jsx) `globalize`, [Storage.saveReadingDraft](src/services/storage.js), [prepareReadingDocument](src/services/readerDocument.js).

1. Новый mobile Library action вызывает существующий pause, затем получает **свежий** snapshot. Старый draft из React props может отставать от текущего cursor.
2. Для chunked документа callback переводит local snapshot в global cursor тем же globalize, что onBack/onFinish. Во время window shift действие блокируется/дожидается согласованного состояния; не сохраняет local index как global.
3. App ждёт `saveDraft(value)` и проверяет boolean success. Только при успехе делает `navigate('library')`; failure оставляет Reader на паузе с error. Не вызывать `onFinish`, quiz transition или SessionManager.complete.
4. Library показывает возврат к текущему draft через имеющийся resume. Preview/Start того же документа используют requestStart. Выбор другого сохраняет existing replace confirmation; cancel оставляет исходный draft.
5. При возврате к старому документу использовать per-document readingResume только при sourceIdentity match. Existing start создаёт новый attempt id; новый UI не объединяет попытки и не создаёт параллельные quiz drafts.
6. Reload/return восстанавливает paused state; повторный Play — явное действие. Изменения текста/удаление, dirty quiz и stale requests проходят существующие проверки.

Предлагаемый минимальный новый callback — `onOpenLibrary` между App, ChunkedReading и Reading; название окончательно выбрать в реализации. Он добавляет destination к UI, не новый движок. Существующий desktop onBack→Dashboard остаётся прежним. Доработка существующего desktop error handling, если понадобится, должна обсуждаться отдельным bugfix scope.

## Phase 1 — границы, baseline и mobile shell

**Зависимость:** одобрение этого плана. **Цель:** безопасная основа Premium Minimal без изменения feature behavior.

Работа: зафиксировать desktop screenshots/computed geometry до изменений; mobile tokens/scope/import, header/bottom-nav/spacing. Файлы: [App](src/app/App.jsx), [main.jsx](src/app/main.jsx), существующие [responsive.css](src/styles/responsive.css) и [ui.jsx](src/components/ui.jsx) как reference; новые mobile styles при необходимости. Base desktop selectors не менять.

Переиспользуется: navigation array, hash routes, theme/language controls, common primitives. Не добавляются screen routes или dependencies.

**Независимая приёмка:** Dashboard/Library/Statistics/Settings при 360/390 и граница 767↔768; 4 nav destinations, active states, 44 px targets, safe-area, long labels, RU/AR и Light/Dark. На 768/1024/1280/1440 сравнить до/после: sidebar/header/layout/colors/spacing без изменений. `npm test`, `npm run build`; screenshot diffs объяснены. Rollback — только mobile stylesheet/import и mobile hooks этой фазы.

## Phase 2 — Library и document dialogs

**Статус:** выполнен. Реализация и фактический охват — в [отчёте Phase 2](docs/MOBILE_PHASE2.md).

**Зависимость:** Phase 1 принят. **Цель:** документы доступны без длинного вступительного scroll.

Работа: mobile search/import hierarchy, фильтры во вторичной панели, list cards/progress/current draft, empty states; адаптация preview/edit/questions/annotations/import dialog. Файлы: [Library](src/modules/library/Library.jsx), [TextDetails](src/modules/library/TextDetails.jsx), [TextEditor](src/modules/library/TextEditor.jsx), [QuestionEditor](src/modules/library/QuestionEditor.jsx), [Annotations](src/modules/library/Annotations.jsx), [App](src/app/App.jsx), [TextCard/Modal](src/components/ui.jsx). Сервисы import/storage не менять.

Переиспользуется: весь поиск, включая textChunks carry/cancel, existing filters/collections/menu, native chooser, workers/progress/cancel/PDF warning. Current draft card не меняет recent collection semantics. При необходимости mobile filter-return state хранится в App как UI state без DB schema.

**Независимая приёмка:** на 390×844 и 360×800 RU/EN/TR/AR search/import и начало списка доступны без прокрутки всей формы фильтров. Реальные empty/favorites/bookmarks/filter-empty, long filenames/titles, import success/cancel/error TXT/MD/HTML/DOCX/EPUB/PDF, language override, delete confirmation, edit save/cancel. Проверить keyboard+dialog scroll/focus. Existing library/documents/large-documents/storage tests плюс полный suite/build. Desktop checklist. Rollback — mobile presentation и styles, без обратной миграции данных.

## Phase 3 — Reader mobile chrome и Library navigation

**Зависимость:** Phase 2 принят. **Цель:** интерфейс по Reader reference над неизменной механикой.

Работа: mobile controls/header/tools grouping, compact metrics, Library callback по контракту выше. Файлы: [Reading](src/modules/reading/Reading.jsx), [ChunkedReading](src/modules/reading/ChunkedReading.jsx), [App](src/app/App.jsx), [BlockNavigation](src/modules/reading/BlockNavigation.jsx), [PresentationControls](src/modules/reading/PresentationControls.jsx), [BlockControls](src/modules/reading/BlockControls.jsx), [ReadingSurfaceControls](src/modules/reading/ReadingSurfaceControls.jsx); только layout/props/делегирование callbacks.

**Ограничение:** не менять Timer/ReadingEngine, block segmentation, DOM source mapping, word tracking, active time, chunk window logic, core footer bounds и defaults. Если для дизайна понадобится менять эти контракты — остановить эту часть и представить узкое обоснование отдельно. Не вводить viewport-dependent Reader key/remount. Не делать remount при tools open или resize.

**Независимая приёмка:**

- Standard/Auto/Guided/RSVP и Block A/B/C/D/E доступны и ведут себя как до изменения. A–C first/previous/next/last, E groups 1/2/3, D window, auto/manual/delay, punctuation, context сохраняются.
- Continuous/Book/Focus для applicable modes, whole-word central focus, Harakat и mixed BiDi; после изменения viewport тот же source anchor, допустима лишь естественная перепагинация.
- Play/Pause/Resume/Restart/Finish, Target 50–1000 step10, Actual WPM не подменён target; read/remaining/progress сохраняют canonical semantics. Перемотка назад не создаёт накопительный duplicate count.
- Guide drag мышью/пальцем, boundaries/percent/resize/reload; drag не останавливает чтение и не конфликтует с footer resize, swipe/selection или tools. Hidden controls можно восстановить; block navigation остаётся доступна.
- Reader→Library→same document; другой документ→cancel/confirm→старый документ; reload paused; save failure не уводит со страницы; chunk-boundary leave/seek, large document, deleted/edited source, background/foreground; quiz guards и native Back/Forward сохранены.
- 360/390 portrait и низкий landscape; 767↔768 resize во время play/pause не сбрасывает draft id/index/elapsed. Desktop baseline unchanged на 768/1024/1280/1440.

Проверки опираются на существующие [reading-interactions](tests/reading-interactions.test.jsx), [prompter](tests/prompter.test.js), [blocks](tests/blocks.test.jsx), [presentation](tests/presentation.test.jsx), [guide](tests/guide.test.js), [large-documents](tests/large-documents.test.js), [stabilization](tests/stabilization.test.jsx), [arabic-rendering](tests/arabic-rendering.test.jsx), [block-navigation-surface](tests/block-navigation-surface.test.js). Список указывает существующие точки покрытия; новые сценарии перехода в Library потребуют дополнительных проверок. Добавить только meaningful navigation/visibility/regression cases, не тесты копирования CSS implementation. Полный suite/build и desktop checklist обязательны. Rollback — mobile chrome/callback/styles этой фазы, существующий desktop flow остаётся доступен.

## Phase 4 — Statistics, Dashboard и Goals

**Зависимость:** Phase 3 принят. **Цель:** применить Statistics reference к существующим данным.

Работа: mobile hierarchy metrics/chart/history/goals, компактные filters, Dashboard Continue/summary, GoalEditor. Файлы: [Statistics](src/modules/statistics/Statistics.jsx), [SessionDetails](src/modules/statistics/SessionDetails.jsx), [Dashboard/Metric](src/modules/dashboard/Dashboard.jsx), [Goals](src/modules/goals/Goals.jsx), [ProgressChart](src/components/Chart.jsx), mobile styles.

Переиспользуется: filterSessions, previousSession, goals/history, существующие WPM/CPM/comprehension/seconds/words, periods 7/30/90/all. Никаких hour aggregates или invented data.

**Независимая приёмка:** empty/one/many sessions, with/without comprehension, deleted source snapshot, 500-character title, long history, RU/EN/TR/AR и Light/Dark. Mobile metrics появляются раньше развёрнутой goals form; график имеет читаемые labels и доступное описание, история открывает правильный session id. Фильтры и цифры совпадают с desktop при одинаковых данных; сравнить chart bounds/legend desktop. Existing history/goals/screens tests, полный suite/build; desktop checklist. Rollback — mobile presentation/styles без изменения session data.

## Phase 5 — Quiz, Results, Settings и сквозная локализация

**Зависимость:** Phase 4 принят. **Цель:** закрыть вторичные пути тем же визуальным языком.

Работа: [Comprehension](src/modules/comprehension/Comprehension.jsx), [Results](src/modules/results/Results.jsx), [Settings](src/modules/settings/Settings.jsx), shared [Modal/ConfirmDialog/Toast](src/components/ui.jsx), [App](src/app/App.jsx) overlays; дополнения во все [translation dictionaries](src/data/translations). Mobile styles и новые labels, без изменения completion/backup semantics.

**Независимая приёмка:** длинные answers/textarea с keyboard, quiz return/restart/dirty navigation confirmation, no questions и unscored results; import/export backup/cancel/error, reset confirmations, theme/system/reading language независимы. Tab/focus/Escape/reader semantics и reduced motion; RU/EN/TR/AR parity/placeholders/RTL, mixed content и Arabic marks. Existing localization/enhancement-screens/questions/backup/release-qa tests, полный suite/build и desktop checklist. Rollback — UI changes этой фазы, без data migrations.

## Phase 6 — финальная приёмка и release gate

**Зависимость:** Phase 5 принят. **Изменения:** только конкретные исправления обнаруженных UI regressions; новая функциональность не входит.

Проверить все routes и dialogs на **360, 390, 768, 1024, 1280, 1440**, дополнительно boundary 767/768 и 1023/1024; mobile portrait/landscape, touch и mouse, font scaling/200% zoom, safe areas/keyboard, Light/Dark и reading palettes, RU/EN/TR/AR. На Android Chrome и iOS Safari — реальные touch/viewport проверки; desktop Chrome/Firefox/Safari по доступности. Недоступные среды явно отметить, не выдавать Chromium emulation за iOS.

Сохранить отчёт screenshot comparisons и outcomes. Проверить production preview с существующим SW ([offline.js](src/services/offline.js), [vite.config.js](vite.config.js)): fresh install/update/offline, fonts/PDF worker/new mobile assets. Существующий [qa/presentation-browser.mjs](qa/presentation-browser.mjs) и [qa/presentation-harness.jsx](qa/presentation-harness.jsx) можно расширять, не вводя новый framework; runner требует внешнего browser environment, не является готовым screenshot baseline CI.

**Exit:** полный `npm test`, production build, отсутствие новых console errors, закрытые high risks, desktop checklist без unexplained diffs, Reader position/timer/WPM/source invariants доказаны. Обновить [DEVELOPMENT_STATUS.md](DEVELOPMENT_STATUS.md) и [ARCHITECTURE.md](ARCHITECTURE.md) уже по реально реализованным изменениям и фактическому охвату. В Phase 0 эти файлы не переписываются.

**Итоговая последовательность:** одобрение → Phase 1 → самостоятельная проверка и desktop gate → Phase 2 → gate → Phase 3 → gate → Phase 4 → gate → Phase 5 → gate → Phase 6. Выполнены Phase 0, Phase 1 и Phase 2; Phase 3 не начат.
