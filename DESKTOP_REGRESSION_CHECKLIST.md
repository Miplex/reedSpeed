# ReadSpeed: защита desktop при мобильном редизайне

Дата: 4 декабря 2026. Это **план проверок после каждой будущей фазы**. Незаполненные пункты не означают обнаруженную ошибку; они ещё не выполнены для будущего UI. Phase 0 не меняет приложение.

Контекст: [аудит](MOBILE_UI_AUDIT.md), [план](MOBILE_DESIGN_IMPLEMENTATION_PLAN.md). Ответственный за каждый gate — исполнитель соответствующей фазы. При необъяснённом desktop diff следующая фаза блокируется до исправления или явно одобренного изменения scope.

## Baseline и условия сравнения

- [ ] До Phase 1 сохранить screenshots **текущего рабочего дерева**, а не старого git HEAD: в репозитории уже есть изменения предыдущих этапов.
- [ ] Использовать отдельную QA origin/профиль с фиксированными документами и sessions, одинаковыми locale/theme/settings, viewport, zoom, scroll, загрузившимися fonts; не удалять пользовательскую IndexedDB.
- [ ] Сравнивать 768×1024, 1024×900, 1280×900, 1440×900; дополнительно 767↔768, 1023↔1024, 1279↔1280 и существующий ≥1600 layout. 768–1023 считается защищённым текущим tablet UI.
- [ ] Для desktop screenshot сравнения использовать paused Reader и фиксированный word anchor; исключать только объяснённые динамические date/time/caret области. Нельзя маскировать карточки/spacing/controls ради прохождения diff.
- [ ] Сохранять таблицу: phase, commit/worktree snapshot, browser/version, viewport, locale/theme/state, before/after evidence, outcome и объяснение каждого отличия. Pixel differences fonts/antialias проверять совместно с geometry/computed style.

Источники границ: [responsive.css](src/styles/responsive.css), [prompter.css](src/styles/prompter.css), [presentation.css](src/modules/reading/presentation.css), [blockNavigation.css](src/modules/reading/blockNavigation.css).

## Структура и визуальные стили

- [ ] [App](src/app/App.jsx): прежние sidebar width, main-shell offset, header/actions/breadcrumb, content max-width, footer, nav selection и desktop отсутствие mobile bottom-nav.
- [ ] [tokens.css](src/styles/tokens.css), [typography.css](src/styles/typography.css): прежние desktop theme colors/fonts/sizes/line-height; новые mobile variables не протекают в root при ≥768.
- [ ] [ui.jsx](src/components/ui.jsx): прежние Button/IconButton/Card/Tabs/Select/Modal/Dropdown размеры, shadows/borders/radii/focus/disabled states.
- [ ] [Dashboard](src/modules/dashboard/Dashboard.jsx): hero/book scene, grid columns, Metric positions, chart/recommendations и Continue behavior совпадают.
- [ ] [Library](src/modules/library/Library.jsx): toolbar/filters/collections/card grid/menus/progress и import button сохранили layout. Search и фильтры дают те же результаты.
- [ ] [Statistics](src/modules/statistics/Statistics.jsx), [ProgressChart](src/components/Chart.jsx): порядок Goals/filters/metrics/charts/history, grids/table/legend/axis/tooltip без desktop изменений.
- [ ] [Settings](src/modules/settings/Settings.jsx), [Results](src/modules/results/Results.jsx), [SessionDetails](src/modules/statistics/SessionDetails.jsx), [Comprehension](src/modules/comprehension/Comprehension.jsx): прежние columns/actions/dialog geometry и пустые состояния.
- [ ] Никаких clipping/горизонтальной прокрутки page/dialog на длинных title/filename/URL/Arabic labels. Допустимый собственный scroll текста не превращается в overflow всего документа.

## Reader: внешний вид и поведение

- [ ] [Reading](src/modules/reading/Reading.jsx): прежние desktop header/Back→Dashboard/theme/fullscreen/tools/sidebar widths, caption, viewport, footer expanded/compact/hidden, resizer и restore controls.
- [ ] [footer.js](src/core/footer.js): desktop bounds/defaults/opacity/autohide не изменены ради mobile. New chrome не уменьшил desktop reading viewport и не перекрыл текст.
- [ ] Standard/Auto Scroll/Guided/RSVP сохранены; Block Reading остаётся отдельным режимом с A–E и прежними вариантами/настройками ([blocks.js](src/core/blocks.js), [BlockControls](src/modules/reading/BlockControls.jsx)).
- [ ] A–C: First/Previous/Next/Last, границы, auto/manual, delays, loaded-window labels; D window/hide previous/future; E 1/2/3-word groups и punctuation pauses. Standalone RSVP не исчез.
- [ ] [BookView](src/modules/reading/BookView.jsx), [FocusView](src/modules/reading/FocusView.jsx): прежние desktop pagination/spread/focus/line navigation; available presentations остаются mode-dependent.
- [ ] [ReadingGuide](src/modules/reading/ReadingGuide.jsx): mouse/keyboard drag, bounds/percentage/reset/visibility/opacity/thickness, persistence; guide не меняет text speed/timer/cursor. Footer drag и selection не конфликтуют.
- [ ] WPM range/step/actual pace, Play/Pause/Resume/Restart/Finish и горячие клавиши соответствуют baseline. Финальные WPM/CPM и comprehension не стали live target ([reading.js](src/core/reading.js), [session.js](src/core/session.js)).
- [ ] На paused состоянии пересечь 767↔768 и 1023↔1024: draft id, elapsed, canonical word index, mode/preferences/sourceIdentity не сбрасываются. При play нет второго RAF/engine, счётчик не ускоряется вдвое; допустима естественная перепагинация по тому же anchor.
- [ ] Background/foreground, font loading, resize/zoom, fullscreen, settings open/close, hidden footer сохраняют существующий lifecycle и pause behavior.
- [ ] [ChunkedReading](src/modules/reading/ChunkedReading.jsx), [readerDocument.js](src/services/readerDocument.js): смена окна/seek/Back сохраняют **global** index, ошибки/retry/latest request работают; большой документ не загружается целиком ради mobile view.

## Navigation, persistence и общие flows

- [ ] [App.route/navigate](src/app/App.jsx): старые hash URLs, browser Back/Forward, `session/<id>`, invalid-route fallback и dirty-quiz guard сохранены.
- [ ] Start нового документа, Resume текущего, replace confirm/cancel, возврат к ранее открытому с sourceIdentity check; reload paused и per-document settings сохраняются.
- [ ] Новый mobile Library callback не меняет desktop Back или Finish. Library navigation не вызывает [SessionManager.complete](src/core/session.js), result/quiz и не очищает ответы.
- [ ] [storage.js](src/services/storage.js): прежняя schema v3, все сущности и существующие drafts/backups читаются. Отсутствуют новые migrations/format changes из-за UI.
- [ ] TXT/MD/HTML/DOCX/EPUB/PDF: импорт/язык/progress/cancel/errors/Unicode warning, preview, edit, questions, annotations, favorite/delete/clear confirmations прежние ([documents.js](src/services/documents.js), [TextDetails](src/modules/library/TextDetails.jsx)).
- [ ] Quiz answer order, restart/return/close confirmation, unscored flow, Results/repeat/history/source snapshot; goals/filters/backup/settings работают как до фазы.

## Themes, RTL, accessibility, offline

- [ ] Повторить ключевые desktop screens в Light/Dark и Reader Paper/custom surface; независимость UI theme/document palette сохранена ([readingSurface.js](src/core/readingSurface.js)).
- [ ] RU/EN/TR/AR: labels не выпадают; Arabic UI RTL не навязывает RTL русскому/английскому документу; mixed titles и whole-word Harakat highlight не повреждены ([localization.js](src/services/localization.js), [BidiText](src/components/BidiText.jsx), [domText.js](src/core/domText.js)).
- [ ] Tabs/aria-pressed, IconButton accessible names, dialog focus/return/Escape, keyboard traversal/visible focus; скрытые mobile controls отсутствуют в Tab order и accessibility tree desktop.
- [ ] Reduced motion и zoom/увеличенные fonts не делают controls недоступными.
- [ ] Production fresh install/update/offline: desktop получает прежний UI; fonts, chunks и PDF worker доступны в existing SW cache ([offline.js](src/services/offline.js), [vite.config.js](vite.config.js)).

## Gate после каждой фазы

- [ ] `npm test`: все существующие и новые meaningful regressions проходят; записаны фактические counts и failures.
- [ ] `npm run build`: production build успешен; новые warnings рассмотрены, существующие не скрыты.
- [ ] Console errors и unhandled rejections отсутствуют в проверенных flows; desktop screenshot/geometry diffs просмотрены.
- [ ] Source diff ограничен согласованной mobile фазой; Reader algorithms, import pipeline, dependencies и DB schema не переписаны.
- [ ] Зафиксированы непроверенные browser/device cases. Chromium responsive viewport не выдаётся за real iOS/Android touch QA.
- [ ] При desktop regression откатить изменения текущей фазы выборочно, сохранив предыдущую работу и пользовательские данные; не использовать blanket reset.

На Phase 0 заново прошли 308 тестов и выборочные browser проверки, описанные в [аудите](MOBILE_UI_AUDIT.md). Этот список является будущим gate, а не заявлением, что всё перечисленное уже проверено.
