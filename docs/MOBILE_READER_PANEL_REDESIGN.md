# Mobile Reader Bottom Control Panel — 5 декабря 2026

## Анализ и план

Перед изменениями проверены `Reading.jsx`, `mobile.css`, пользовательские settings, словари и `tests/mobile-reader.test.jsx`. Reader использует один существующий ReadingEngine/Timer, handlers `toggle`, `restart`, `stepBlock`, `finish`; скорость задаётся `prefs.scrollSpeed`. Compact/Expanded/Hidden и дополнительная Navigation уже существовали. Мобильная граница — 767 px; Desktop начинается с 768 px.

План выполнен: изменить только мобильные JSX-ветки и CSS, переиспользовать handlers, добавить readonly indicators и глобальную настройку свайпа, затем проверить controls, локализацию, сохранение и Desktop. Основные риски: старые layout-правила, случайное изменение таймера/позиции, конфликты свайпа с текстом, потеря Desktop оформления.

## Реализация

- Compact повторяет композицию предоставленного референса: плавающий контейнер с большим радиусом, прозрачным угольным фоном, blur и тонкой обводкой; номер абзаца слева, крупная скорость справа; Restart / Previous / широкая Play-Pause capsule / Next / Complete; нижний разделитель и центральная стрелка.
- Dark использует светлую капсулу с тёмным заполненным Play. Light адаптирован светлым контейнером и тёмной контрастной капсулой. Фон самого документа и пользовательская типографика сохранены.
- Слайдер WPM и подробные controls убраны из Compact и доступны в Expanded. Существующие progress, метрики Actual WPM, mode/presentation settings и Footer resize сохранены. Дополнительная Navigation Phase 3 также сохранена в Expanded.
- Hidden сохраняет существующую кнопку восстановления. Стрелка раскрытия работает при любом значении настройки свайпа; доступны keyboard focus, Escape и возврат focus. Основные touch targets ≥44×44 px.
- Номер абзаца вычисляется из существующего canonical cursor и paragraph offsets, без отдельного tracking state. Для chunked документа подпись уточняет, что номер относится к загруженной части. Большое число показывает **Target WPM**, синхронизированный с существующим слайдером; Actual WPM остаётся отдельной существующей метрикой.
- «Открывать панель свайпом» хранится в обычных глобальных пользовательских settings как `readerPanelSwipe`. При отсутствии значения включено. Изменение не закрывает Expanded. OFF запрещает раскрытие жестом, сохраняет tap/keyboard; touch-action ручки становится `pan-y`. На чтение текста глобальные gesture restrictions не накладываются.

## Архитектурные решения и файлы

Новых компонентов и controllers не создано: контейнер панели, транспорт, summary indicators и expanded controls организованы внутри существующего Reading. Это сохраняет refs, callbacks, lifecycle, одну активную сессию и текущую систему навигации. Настройка записывается через `updateGlobalSettings`, без нового хранилища, DB migration или изменения defaults/schema.

Изменены:

- `src/modules/reading/Reading.jsx` — mobile JSX, indicators, swipe preference и UI gesture guard; Desktop transport branch сохранена.
- `src/modules/reading/mobile.css` — новые правила только внутри max-width:767px, с адаптацией Light/Dark и reduced motion.
- `src/data/translations/{ru,en,tr,ar}.json` — по четыре новых ключа; все четыре словаря содержат одинаковые 434 ключа.
- `tests/mobile-reader.test.jsx` — четыре дополнительные проверки.
- `DEVELOPMENT_STATUS.md` — результаты этой итерации.

Созданы этот отчёт и evidence в `docs/panel-redesign/`. ReadingEngine, Core, Timer, storage, SessionManager, App navigation adapter, ChunkedReading, общие styles, зависимости и архитектура приложения этой итерацией не изменялись. Предыдущие незакоммиченные изменения сохранены.

## Проверка

`npm test`: **355/355 tests**, 26 файлов. Новые tests проверяют OFF/ручную стрелку, синхронизацию скорости и Complete через прежний handler, сохранение настройки при unmount/Resume без закрытия Expanded, номер абзаца при Next/Previous. Существующие tests покрывают ON для mouse/touch Pointer Events, panel transitions, режимы, timers/RAF, navigation, failures/Retry, canonical cursor и chunk globalize.

`npm run build`: успешно, 1700 modules; сохраняется прежнее предупреждение Vite о chunks >500 kB. `git diff --check` проходит.

Браузерная проверка:

- 42 mobile screenshots: RU на 360×800, 390×844, 412×915, 767×900 и EN/TR/AR на 390×844; обе темы; Compact/Expanded/Hidden. Root horizontal overflow отсутствует, проверенные transport/toolbar targets не меньше 44×44 px. Данные: `panel-redesign/mobile.json`.
- При OFF native drag ручки вверх оставил Compact. Tap раскрыл панель; после reload checkbox оставался OFF. Затем настройка возвращена в ON.
- Визуально проверены широкая капсула, Complete, WPM, внутренний scroll и RTL. Panel занимает место в layout, а не перекрывает текст overlay.
- Desktop/Tablet: Book и Focus на 768/1024/1280/1440 px сравнены с сохранёнными кадрами предыдущей версии. **8/8 decoded RGB совпадают полностью**, без масок. Данные: `panel-redesign/desktop-comparison.json`, кадры `desktop-{book|focus}-{width}.jpg`.
- Console error log проверенного браузерного сеанса пуст.

## Ограничения

Физический finger input и системное масштабирование шрифта/реальные Android safe areas в этом окружении не проверены; touch покрыт Pointer Events tests, safe-area учтены CSS. Проверка выполнена в in-app Chromium, не на физических Android/iOS и Safari/Firefox. Обязательных незавершённых изменений кода не осталось.

## Дополнение: палитра, размер настроек и glassmorphism

5 декабря 2026: панель и меню настроек используют `--reading-control-background` / `--reading-control-text` выбранного оформления Reader вместо фиксированных цветов. Капсула Play также инвертирует эти palette tokens, сохраняя контраст для светлых и тёмных фонов. Цвет меняется существующим выбором «Фон чтения», прозрачность — существующей настройкой непрозрачности панели.

Усилен glassmorphism: прозрачная цветная подложка 68%, лёгкий градиент, blur 28px/saturate, тонкая обводка и внутренний блик. Новые правила действуют только до 767 px.

Меню настроек имеет верхнюю ручку высотой 44 px: mouse/touch Pointer Events меняют высоту в пределах 18–85% viewport с ограничением областью Reader. ArrowUp/Down меняют её на 5 пунктов, Home/End задают границы. После завершения drag/keyboard значение сохраняется в обычных settings (`readerSettingsHeightPercent`); cancel откатывает незавершённый drag. По умолчанию 32%. Размер не влияет на Engine/Timer/word index, отдельное хранилище не создавалось.

Проверено: изменение палитры Сепия → Графит меняет цвет панели; native drag увеличил меню с 42% до 59%, reload восстановил 59%. На 360/390/412/767 px overflow отсутствует; кадры `panel-redesign/glass-{width}.jpg` и `resize-glass.json`. Book/Desktop 768/1024/1280/1440: 4/4 новых кадров пиксельно совпали с предыдущими, без масок (`glass-desktop-comparison.json`). Console errors отсутствуют.

Два дополнительных tests: keyboard/pointer resize с ограничениями и сохранением позиции; восстановление высоты из settings. Итог: **357/357 tests в 26 файлах**, production build успешен. Обновлены Reading.jsx, mobile.css, четыре словаря (435 согласованных ключей), tests и документация. Core, storage/schema и Desktop styles не менялись.

## Устранение фонового прямоугольника — пункт 12

Причина повторного дефекта: полностью прозрачный root Reader открывал фон страницы приложения под Footer, а индивидуальный фон документа был ограничен Reading Surface. Теперь существующий фон/текстура документа продолжаются по единому canvas Reader, включая пространство вокруг панели. Контейнеры workspace, control-inner, toolbar и section-navigation прозрачны. Отдельные нижние заливки, scrim и псевдоэлементы не добавлены; собственные glass background/border/radius/shadow/размеры Floating Control Panel не изменены.

Для mobile root получает только два display CSS tokens из существующего `surfaceStyle`; при ≥768 px эти tokens отсутствуют. Проверено в браузере с независимым фоном документа «Ночной»: цвет canvas и Reading Surface одинаковый rgb(18,21,28), все проверенные внутренние контейнеры rgba(0,0,0,0), horizontal overflow нет на 360/390/412/767 px. Результат: `panel-redesign/reader-canvas-checks.json`.

Существующие safe-area margins панели сохранены. В web-архитектуре нет Flutter Scaffold/bottomNavigationBar; chunk wrapper использует display:contents и не рисует фон. Android native navigation, Capacitor config и системные styles этой правкой не менялись; физический Android в этом проходе не проверялся.

Добавлен тест индивидуального фона canvas и удаления mobile tokens при переходе на Desktop с сохранением cursor. **358/358 tests, 26 файлов**, production build успешен, git diff --check проходит. Изменены Reading.jsx/mobile.css/tests и документация; Engine, таймеры, бизнес-логика и оформление основной панели сохранены.

## Обновление 8 декабря 2026 — Float и независимый акцент

Полная мобильная панель получила toolbar Темп / Меню / Float / скрытие. Float — самостоятельная компактная капсула с Play/Pause, WPM и возвратом в полную панель. Отдельная ручка поддерживает Pointer Capture, ограничение Safe Area, resize, клавиатуру и сохранение относительной позиции. Settings заменяет управление и возвращает предыдущий режим.

Пятая вкладка «Внешний вид» содержит 11 акцентов, существующий Color Picker, интенсивность и отключение свечения, статический preview и сброс. Настройки `mobileReader*` сохраняются существующим App/Dexie механизмом и не изменяют Desktop цвет. Полный аудит, карта состояний, результаты и ограничения: [MOBILE_READER_REDESIGN_REPORT.md](../MOBILE_READER_REDESIGN_REPORT.md).
