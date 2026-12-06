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

## Mandatory addendum — Mobile Live Preview & Custom Color Picker

Реализовано 5 декабря 2026, строго ≤767 CSS px. Предыдущие результаты отчёта относятся к соответствующим итерациям; текущий полный результат — **377/377 tests, 26 файлов**.

### A. In-app color picker

Новый `src/modules/reading/ReaderColorPicker.jsx` заменяет user-facing native color input только в мобильном Reader. Компонент использует существующий Reader context, Modal и callbacks ReadingSurfaceControls; Desktop возвращает прежние label/input type=color. Никаких сторонних зависимостей, schema migrations или отдельных preference stores не добавлено.

Возможности: Hue 0–359°, Saturation 0–100%, Value 0–100%; preview swatch, editable HEX с проверкой шести цифр, RGB values, десять preset swatches, Cancel/Apply. Неполный HEX блокирует Apply. Изменения немедленно проходят прежний callback и видны на документе; Cancel/Close восстанавливают исходный цвет тем же callback, Apply оставляет выбранное значение. Параметры документа, override и существующая очередь persistence сохранены. При переходе на Desktop незавершённый picker закрывается с откатом; фокус после закрытия возвращается к trigger.

Picker наследует Light/Dark/Reader palette и направление UI. Добавлены подписи во все RU/EN/TR/AR словари; parity — 443 ключа. Цветовые swatches, range inputs и действия имеют touch areas ≥44 px. HEX/RGB числа имеют LTR presentation внутри RTL UI. Desktop native input не заменяется.

### B. Translucent Live Preview

Новый `useLivePreview.js` подключён к существующему Settings aside через event capture. Он автоматически охватывает range controls дочерних components: шрифт, line height, ширину, paragraph spacing, Book/Focus margins, размеры блока/окна, guide, masking/opacity, а также HSV/HEX/presets picker. Существующие callbacks обновляют визуальное состояние немедленно; изменения settings не debounce-ятся.

При pointer/touch adjustment фон/blur панели убираются, неактивные labels приглушаются, активная область сохраняет непрозрачный контрастный фон, outline, track/thumb/label/value. Opacity всего aside не уменьшается. Геометрия Reading Surface не меняется; активная карточка не меняет padding/размер input. Цветовой dialog в preview также прозрачен, backdrop blur временно убран.

Pointer release/cancel восстанавливает оформление через 180 ms; keyboard/input adjustment — через 700 ms покоя с плавной сменой фона. UI timeout не управляет Engine/Timer. Закрытие Settings, смена breakpoint и unmount очищают preview classes/timeouts. Состояние UI не remount-ит Reading и не вводит новые cursor/measurement algorithms. На Desktop preview listeners не подключаются, CSS ограничен mobile media queries.

### Проверки addendum

- **377/377 tests, 26 файлов**; production build успешен, 1703 modules. Прежнее предупреждение Vite о chunks >500 kB сохранено. git diff --check проходит.
- 13 новых tests: pointer/touch preview и восстановление для fontSize/lineHeight/textWidth/paragraphSpacing/guidePosition/footerOpacity/viewMargin/blockWindowLines/maskTransitionHeight; закрытие Settings во время keyboard adjustment; HSV↔HEX round trips; immediate color preview и Cancel/Apply. Проверяется прежний DOM source surface и canonical cursor.
- Browser: picker в 14 комбинациях RU/EN/TR/AR × Light/Dark; для RU ширины 360/390/412/767, для остальных 390. Нативных color inputs на mobile — 0, horizontal overflow нет, dialog bounds внутри viewport. Проверены HEX validation, keyboard live preview и изменения цвета документа. Evidence: `docs/mobile-live-preview/checks.json`, `picker.jpg`, `color-preview.jpg`, `slider-preview.jpg`.
- ≥768 px: browser подтвердил один native color input и ноль custom triggers при custom surface. Контрольные Book screenshots 768/1024/1280/1440 полностью совпали decoded RGB с предыдущими изображениями без масок (`docs/mobile-live-preview/desktop-comparison.json`).

Изменены Reading.jsx, ReadingSurfaceControls.jsx, mobile.css, четыре dictionaries, tests/mobile-reader.test.jsx; добавлены ReaderColorPicker.jsx/useLivePreview.js и evidence. Core/Reader Engine, общие styles, App/navigation и dependencies этим addendum не менялись.

Физический Android/finger, системные плотности/font scaling и Safari/Firefox не проверены; touch event paths покрыты tests, browser input проверен в Chromium. Отдельная RGB-редактура и двухмерное SV-поле не добавлялись: RGB отображаются значениями, Hue/Saturation/Value редактируются самостоятельными sliders, как требует addendum.

## Final Mobile Reader redesign — 6 декабря 2026

### Реализовано в текущем проходе

- Сохранён baseline текущего дерева до изменений: `docs/final-glass/before-{768,1024,1280,1440}.png`.
- Существующая стеклянная панель сохранена; добавлена полупрозрачная градиентная Play/Pause-капсула с каймой, внутренним отражением и мягким переливанием (5 s, reduced-motion отключает анимацию). Ранее согласованные glow selectors сохранены.
- Theme Default использует светлый/тёмный вариант акцента; Custom Color использует существующий ReaderColorField/HSV picker. Есть образец кнопки, сброс цвета и прежние Cancel/Apply picker. Цвет хранится глобально в существующих settings (`readerPlayColorMode`, `readerPlayColor`), без document preferences или нового хранилища.
- Settings доступны непосредственно из transport. При открытии footer становится прозрачным, невидимым и inert/aria-hidden. Меню закреплено у нижнего края с safe-area. Закрытие восстанавливает прежний compact/navigation/hidden state; Reader и текстовый DOM остаются смонтированными. Engine/Timer/RAF и механика режимов не изменены.
- Добавлена компактная навигация к существующим настройкам Guide/Text/Background/Reading. Это переходы к существующим контролам внутри меню, без копирования состояния или алгоритмов.
- Target WPM виден и изменяется кнопками ±10 в прежних границах 50–1000; прогресс виден в Compact. Playback callbacks сохранены.
- Live Preview использует прежнюю реализацию и тесты. Мобильный thumb-only adapter уменьшает порог начала горизонтального движения с 4 до 1 CSS px; сохраняет линейный mapping полного диапазона, шаг, pointer capture, cancellation и защиту вертикального свайпа. Debounce не добавлялся.
- Новые подписи переведены RU/EN/TR/AR. Цвет не зависит от UI/document language; изменение темы проходит прежним глобальным callback.

### Изменённые файлы

`src/modules/reading/Reading.jsx`, `ReaderRange.jsx`, `mobile.css`, `src/data/translations/{ru,en,tr,ar}.json`, `tests/mobile-reader.test.jsx`. Все новые визуальные правила ≤767px; Desktop JSX не перерабатывался. Dependencies/schema/core algorithms не менялись.

### Проверки

- **393/393 tests, 26 файлов**; `npm run build` успешен. Прежнее предупреждение о bundle >500 kB сохраняется. `git diff --check` проходит.
- Новые tests: footer inert/aria-hidden при Settings, неизменный DOM чтения, возврат в Navigation, глобальный callback сброса цвета; persistence цвета/темы для 4 UI × 4 document languages × 2 themes.
- Прежние тесты Reader, Live Preview, thumb-only pointer/cancel/keyboard paths и A–E проходят.
- Browser RU: Compact и Settings, переход туда/обратно; настройки заменяют footer, меню у нижнего края, кнопка и controls помещаются. Root overflow отсутствовал на 360/390/412/767px. Снимки в `docs/final-glass/`.
- **4/4 Desktop before/after пары совпали decoded RGB без масок**, 768/1024/1280/1440px, одинаковая пауза/RU/тема/документ. Результат: `docs/final-glass/comparison.json`. При 768px снимок повторён после завершения перехода breakpoint; промежуточный кадр во время responsive effect исключён.

### Границы проверки и оставшаяся приёмка

Полная финальная приёмка этого большого задания пока не объявляется: в текущем проходе не повторена ручная browser-матрица новых элементов RU/EN/TR/AR × Light/Dark, landscape/экранная клавиатура и физический Android drag. Их нужно проверить отдельно, включая визуальный контраст произвольного custom цвета и непрерывное чтение при работе с picker. Программные проверки сохранения независимых параметров и прежние тесты RTL/Live Preview проходят, но не заменяют эти ручные проверки.

Навигация категорий сейчас прокручивает общий список; отдельных фильтруемых вкладок нет. Закрытие Settings немедленное, появление Settings и возврат footer анимированы; отдельная выходная анимация и свайп закрытия меню не реализованы. Изменение чувствительности требует проверки пальцем на реальном устройстве перед окончательной оценкой UX. Эти пункты остаются для следующего прохода; корректное рабочее состояние сохранено.
