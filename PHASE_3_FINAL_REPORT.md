# Phase 3 — Complete Mobile Reader Redesign

Завершение: 5 декабря 2026. Baseline и визуальная проверка: 4 декабря 2026. Реализация ограничена Reader при ширине ≤767 CSS px. React/Vite, модели документов, IndexedDB и действующие алгоритмы чтения сохранены.

## Реализованный интерфейс

Мобильный Reader состоит из компактного Header, существующей Reading Surface и адаптивной нижней панели. Header содержит Library, бренд, Theme, Fullscreen и настройки. Новые стили находятся исключительно в `src/modules/reading/mobile.css` внутри `@media (max-width: 767px)`; дополнительное правило короткого экрана вложено в этот же media query.

| Состояние | Содержимое и переходы |
| --- | --- |
| Compact | Restart, Previous, выделенная Play/Pause, Next, инструменты, progress и Target WPM. Начальное состояние. |
| Expanded | Те же controls, Finish, время, Actual WPM, прочитанные/оставшиеся слова и все существующие настройки. Настройки и содержимое Footer прокручиваются внутри своих областей; toolbar остаётся видимым. |
| Navigation | Overview, Library, Statistics, Settings. Library обозначена родительским разделом Reader через `aria-current="location"`. |
| Hidden | Footer скрыт, остаётся видимая кнопка восстановления в Compact. Она получает focus, после восстановления focus переходит к Play/Pause. |

Реализованы Compact↔Expanded, Compact↔Navigation, Compact/Expanded→Hidden и Hidden→Compact. На отдельной ручке работают нажатие и вертикальные Pointer Events gestures; pointer cancellation сбрасывает gesture. `touch-action: none` применяется только к ручке панели, не ко всей поверхности чтения. Существующие guide, block swipe, Book navigation и Footer resizer сохранены.

Состояние панели существует только в UI. Оно не записывается в reading preferences и не меняет `key={draft.id}`. При изменении доступной высоты действующие механизмы измерения текста выполняют обычный reflow; алгоритм формирования страниц/блоков не заменён. Пользовательская типографика не сбрасывается.

## Исправленные UX-проблемы

- Перегруженный мобильный транспорт заменён компактной группой с заметной Play/Pause. Finish и подробные метрики доступны в Expanded.
- Добавлен прямой безопасный доступ из Reader к четырём разделам приложения и Library в Header.
- Скрытая панель имеет постоянно доступное действие восстановления.
- Настройки организованы как нижняя раскрываемая область с внутренней прокруткой и закреплённым заголовком. Убраны лишние отступы заголовка; настройки не перекрывают всю поверхность на высоком экране.
- Добавлены явные обозначения состояний, `aria-expanded`/`aria-controls`, Escape и возврат focus к открывшему панель control.
- Touch targets основных новых controls — ≥44×44 px. Учтены `100dvh`, safe-area сверху/снизу и короткая горизонтальная ориентация.
- Повторная навигация заблокирована до завершения записи. Ошибка сохранения видна даже в Hidden и содержит Retry.
- На время записи заблокированы playback, поля, guide и изменение Footer height. Горячие клавиши также блокируются, если отключённая кнопка навигации передала focus на `body`.

## Навигация и сохранение

Путь нового callback: `App → ChunkedReading → Reading`.

1. `Reading.navigateMobile` проверяет мобильный breakpoint и in-flight ref.
2. Синхронно вызывается существующий `pause()`, затем `snapshot()` читает актуальные refs и Timer.
3. `ChunkedReading` применяет существующий `globalReadingDraft` через `globalize`. Во время загрузки/ошибки окна переход не разрешён.
4. `App.navigateReaderSection` проверяет разрешённый маршрут, текущую страницу, stage, draft ID, text ID и source identity.
5. Adapter ожидает результат действующего `saveDraft`, использующего очередь записи. После записи принадлежность draft проверяется повторно. Только успешный результат разрешает `navigate(section)`.
6. При отказе/исключении Reader остаётся на паузе и на прежнем маршруте; Retry повторяет сохранение свежего snapshot.

Существующий fire-and-forget `onSave` не используется как подтверждение записи. Старые Desktop Back/onBack и Finish/Quiz callbacks не заменены. Навигация не завершает сессию и не создаёт новую попытку. Library Resume использует механизм Phase 2 и восстанавливает прежние ID, глобальную позицию, elapsed и WPM на паузе.

## Изменённые файлы

| Файл | Изменение Phase 3 |
| --- | --- |
| `src/modules/reading/mobile.css` | Новый изолированный мобильный stylesheet. |
| `src/modules/reading/Reading.jsx` | Условная mobile presentation, состояния панели, focus/gestures и безопасный вызов навигации. |
| `src/modules/reading/ChunkedReading.jsx` | Только новый navigation callback с globalize и проверкой состояния окна. |
| `src/app/App.jsx` | Узкий async navigation adapter и его передача Reader. |
| `src/app/main.jsx` | Один CSS import. |
| `src/data/translations/{ru,en,tr,ar}.json` | Шесть необходимых ключей панели/ошибки в каждом словаре. |
| `tests/mobile-reader.test.jsx` | Тесты мобильного интерфейса, действующего playback и реального App/storage navigation. |
| `DEVELOPMENT_STATUS.md` | Результаты Phase 3. |

Проверка 130 файлов по исходному `docs/phase3-baseline/source-manifest.json`: 122 полностью совпадают, изменены только восемь разрешённых существующих source-файлов из таблицы. Новый CSS и новый test-файл отсутствовали в baseline. `src/core/*`, storage, readerDocument, ui.jsx, общие CSS, package.json/lock и остальные файлы baseline сохранены. Результат: `docs/phase3-results/source-verification.json`. Предшествующие незакоммиченные изменения проекта не удалялись и не перезаписывались.

## Новые тесты

31 тест в `tests/mobile-reader.test.jsx`, использующий действующие Reading/ChunkedReading/App и fake IndexedDB:

- Все состояния панели и переходы без remount Reading Surface, сброса позиции, elapsed или preferences.
- Escape из поля настроек, focus opener/restore, resize 767→768→767.
- Mouse/touch Pointer Events, направление swipe и cancellation.
- WPM, Play/Pause, Restart, Previous/Next через существующие handlers.
- Standard, Auto, Guided, RSVP, A–E, Book и Focus; проверяются canonical wordPosition и доступные block ranges, а не только округлённый progress.
- Свежий snapshot активного/paused Reader, все четыре navigation destinations, in-flight repeated clicks, горячие клавиши при focus на body, save failure/Retry и ошибка в Hidden.
- ChunkedReading EN/AR: окно с baseWord=40, локальная позиция 50 сохраняется как глобальная 90; Retry не добавляет base повторно и сохраняет полный snapshot источника.
- Реальный App: запись перед каждым из четырёх маршрутов, concurrent autosave, write failure, Library Resume с теми же ID/position/elapsed/WPM и без auto-start, защита от позднего перехода поверх последующего browser route.
- Один активный Reader RAF и interval при переключении панелей/размера, их cleanup после навигации, отсутствие завершённых sessions при обычном выходе.

## Полный test suite и production build

`npm test`: **351/351 тестов, 26 файлов**, включая все 320 существовавших тестов. Финальный запуск после доработки keyboard/in-flight guard.

`npm run build`: успешно, Vite, 1700 modules transformed. Сохранилось предупреждение о JS chunks >500 kB; сборочная архитектура не изменялась. `git diff --check` проходит. Новых зависимостей нет.

## Desktop/Tablet screenshot comparison

Сравнены все **24** исходных JPEG из `docs/phase3-baseline/` с actual App в том же in-app Chromium, высота 900 px, ширины 768/1024/1280/1440:

| Сценарий | Результат |
| --- | --- |
| RU/Light, Standard Book, 4 ширины | 4/4 decoded RGB полностью совпадают. |
| RU/Light, Standard Focus, 4 ширины | 4/4 полностью совпадают. |
| AR/Dark, Auto Continuous, settings closed/open | 8/8 полностью совпадают. |
| RU/Light, Auto Continuous, settings closed/open | 1/8 полностью совпадает. Остальные семь отличаются только первым JPEG-блоком 8×8 px индикатора progress: 59–63 различных decoded pixels на кадр. |

Маски, обрезка сравниваемых изображений и подавление различий не применялись. У семи кадров совпадают текст, guide, Header, настройки, Footer, кнопки и их геометрия. Различие локализовано в начале двухпиксельной progress bar: исходный компонент анимирует ширину через `transition: width 0.2s`, а canonical position допускает дробное слово, хотя aria progress округляется до 0%. При захвате зафиксированы различающиеся inline/computed widths во время этого перехода; см. `desktop-state.json`. CSS и JSX самого ProgressBar не изменены по manifest. Это объяснённое различие динамического состояния захвата, не новое Desktop оформление. **Утверждение «24/24 изображения побитово/пиксельно совпадают» не делается: полностью совпали 17/24.**

На всех Desktop/Tablet кадрах количество новых mobile toolbar DOM nodes — 0. На ≥768 px новые CSS правила не действуют, старые transport и Back используются прежними ветками. Последняя доработка keyboard lock/inert действует только при mobile navigation in flight и не меняет эти кадры.

Raw before/after comparison: `docs/phase3-results/desktop-comparison.json`. After frames и состояния: `docs/phase3-results/`. Перечень проверенных файлов с SHA-256: `capture-manifest.json`.

## Мобильная визуальная проверка

Сохранён **71** mobile frame; `mobile-state.json` содержит viewport, locale/theme, состояние панели, overflow и размеры основных targets.

- Основная матрица: RU/EN/TR/AR × Light/Dark × четыре состояния при 390×844. Для RU дополнительно оба оформления × четыре состояния при 360×800, 412×915 и 767×900: всего 56 кадров.
- Дополнительные кадры: все A–E; Standard/Auto/Guided/RSVP; Book/Focus; 767×360 landscape; guide drag/Expanded; арабский документ с RU UI и AR UI.
- Root horizontal overflow — 0 во всех 71 проверенных кадрах. Проверенные Header/toolbar/navigation/transport/restore targets — не меньше 44×44 px.
- Light Play: `#4054c4`/white, контраст 6.40:1. Dark Play: `#8293ff`/`#121318`, 6.68:1. Остальные палитры используют существующие Reader tokens.
- Native mouse drag перемещает существующий guide во время чтения; после него работает Pause. Footer resize с клавиатуры меняет высоту существующим handler.
- Через UI выполнен Library round trip: Next → Library с 14% → Resume, позиция сохранилась, чтение paused.
- На 390 px реальные ranges Next/Previous: A `[0,36)→[36,74)→[0,36)`, B `[0,17)→[17,32)→[0,17)`, C `[0,32)→[32,82)→[0,32)`, E `[0,2)→[2,4)→[0,2)`. D сохраняет непрерывное представление; отдельная новая дискретная механика не добавлялась.
- Арабский документ: `lang=ar`, `dir=rtl`, Noto Sans Arabic, `letter-spacing: normal`, исходные слова и диакритика сохранены. Язык UI независим от языка документа. Словари имеют по 430 ключей, key parity проверена.
- Browser console error log в проверенном сеансе пуст. Необработанных rejection в tests не выявлено.

## Ограничения и оставшиеся проверки среды

Реализация Phase 3 выполнена; обязательных неработающих UI/navigation функций не осталось. Строгие raw screenshots имеют указанную выше оговорку для семи анимированных progress frames.

Физические телефоны, реальный finger input, реальные notch/keyboard safe areas, Safari/Firefox и production offline/update в этой фазе не проверялись. Touch проверен через Pointer Events tests; browser drag — мышью. Native Fullscreen в in-app Chromium недоступен, проверен существующий error path; работа Fullscreen API на целевом устройстве требует device acceptance. Существующие ограничения PDF/import и платформ не изменялись.

Новая логика чтения, отдельный мобильный Engine/Timer/RAF, зависимости, schema migration и Desktop redesign не вводились.
