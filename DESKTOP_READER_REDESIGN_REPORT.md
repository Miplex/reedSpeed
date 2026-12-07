# Desktop Reader redesign

Дата: 8 декабря 2026. Область изменений: **от 768 CSS px**, основной Desktop — от 1024 px.

## Исходный аудит

Reader использует React/Vite, общий Reading controller и один ReadingEngine/Timer/RAF. Breakpoint `max-width: 767px` управляет отдельной мобильной веткой JSX и `mobile.css`. Desktop использовал полноширинную плоскую панель из `src/styles/prompter.css`, без отдельной зоны статистики. Состояния footerMode, его высота, opacity, WPM, прогресс и callbacks уже существовали.

Проверены `Reading.jsx`, `ReaderRange.jsx`, `ReaderSelection.jsx`, `FocusView.jsx`, `ReadingGuide.jsx`, `src/styles/prompter.css`, мобильные styles, `src/core/footer.js`, `src/core/prompter.js`, `src/core/reading.js`, переходы и сохранение в `src/app/App.jsx`, существующие tests. Нового движка, таймера, хранилища и зависимостей не создавалось.

| Существующий Mobile | Desktop-адаптация |
| --- | --- |
| Компактная шапка | Горизонтальная grid-шапка, логотип по центру |
| Кнопка библиотеки | Library с существующим callback сохранения/навигации |
| Reading Surface | Прежняя типографика и настраиваемая ширина, алгоритмы без изменений |
| Floating footer | Широкая скруглённая карточка с max-width 1360px |
| Продолжить/Пауза | Золотистая стеклянная капсула, существующие playback callbacks |
| WPM/позиция | Три зоны: Actual WPM и позиция, transport, Target WPM |
| Thumb-only slider | DesktopRange подключает прежний pointer adapter локально |
| Меню настроек | Настольная боковая карточка с прежними контролами |
| Compact/Expanded/Hidden | Прежние footerMode и восстановление панели |

## Реализация

- Desktop-only класс `reader-desktop` применяется только в настольной ветке Reading.
- Панель получила внешние отступы, скругления, полупрозрачную матовую поверхность, тонкую рамку и мягкую тень. Пространство вокруг неё продолжает существующий фон Reading Surface, включая Paper/custom surface.
- В зоне A отображаются текущий абзац/блок, фактический WPM и единица измерения. До появления достаточного активного времени выводится `—`; Target WPM не выдаётся за фактическую скорость.
- В зоне B сохранены Restart, Previous, Continue/Pause, Next, Finish и их исходная механика. Finish представлен доступной кнопкой с иконкой. Основная кнопка использует золотистый градиент, внутреннее отражение, мягкий свет и blur. Пользовательский цвет кнопки из текущих settings учитывается.
- **Blur/glass lighting применяется только к основной кнопке.** На карточке нет backdrop-filter: она матовая и полупрозрачная. Так разрешено противоречие между пожеланием blur карточки и более строгим требованием glass только для Play/Pause.
- В зоне C сохранены существующие Target WPM, диапазон 50–1000, step 10 и callbacks. Нажатие на пустую дорожку не меняет значение, захват thumb поддерживает pointer capture/cancel и native keyboard semantics. Этот же Desktop adapter подключён к верхнеуровневым range-контролам настроек Reading; специализированные вложенные компоненты не переписывались.
- Режимы панели используют прежние настройки: Compact показывает основные зоны и прогресс; Detailed добавляет метрики и пояснение; Hidden убирает карточку вместе с её отступами и оставляет прежний restore control. Регулировка высоты остаётся на нижней ручке.
- Шапка центрирована независимо от ширины боковых controls; Library при наличии `onNavigateSection` сохраняет snapshot и открывает библиотеку. Fallback `onBack` сохранён. Ошибка сохранения не вызывает переход.
- Настройки и Reader dialogs получили Desktop-only радиусы, рамки и palette-aware поверхности. Нативные Desktop selectors и Color Picker не заменялись.
- Все новые визуальные правила заключены в `@media (min-width: 768px)`. В 768–1023px Target WPM занимает отдельную строку для предотвращения коллизий. Reduced motion отключает анимацию основной кнопки и переходы панели.

## Файлы этого задания

Созданы:

- `src/modules/reading/desktop.css` — изолированный Desktop cascade.
- `src/modules/reading/DesktopReadingSummary.jsx` — stateless отображение существующих метрик.
- `src/modules/reading/DesktopRange.jsx` — локальное подключение существующего ReaderRange.

Изменены:

- `src/modules/reading/Reading.jsx` — настольные ветки/условия, импорт styles и компонентов, Desktop navigation.
- `tests/reading-interactions.test.jsx` — Desktop assertions и четыре проверки дизайна/взаимодействий.
- `tests/mobile-reader.test.jsx` — только ожидание настольного Library control в существующем тесте перехода 767→768→767; мобильные тесты не удалялись.
- `DEVELOPMENT_STATUS.md`, этот отчёт, evidence в `docs/desktop-redesign/`.

Рабочее дерево уже содержало результаты предыдущих мобильных задач. Они сохранены. **В рамках Desktop-задания Mobile implementation не изменён:** это подтверждено контрольными суммами `mobile.css`, `src/styles/mobile.css`, `FocusView.jsx`, `ReaderRange.jsx`, `ReaderSelection.jsx`, core ReadingEngine и prompter. Список сумм: `docs/desktop-redesign/protected-files.sha256`.

## Проверки

- **419/419 tests, 27 файлов**, полный `npm test` прошёл.
- `npm run build` успешен; сохранено прежнее предупреждение Vite о chunks >500 kB.
- `git diff --check` прошёл.
- Новые tests: разделение Actual/Target, пять playback controls, исходные Detailed/Compact/Hidden preferences и wordPosition, thumb-only WPM/cancel/min/max/step, Library snapshot и pause.
- Прежние проверки Reading modes, A–E, RTL, сессий, Timer/RAF, mobile sliders/settings/gestures прошли.
- Desktop browser: **768×900, 900×800, 1024×768, 1280×800, 1366×768, 1440×900, 1920×1080** × три состояния. Root и footer horizontal overflow отсутствуют. В Hidden карточка имеет нулевую геометрию, restore доступен. Данные и screenshots: `docs/desktop-redesign/desktop-checks.json`.
- Light/Dark проверены на 900 и 1440px с открытыми настройками, без overflow: `docs/desktop-redesign/themes.json`.
- Browser WPM: track tap сохранил 190; drag thumb изменил на 390; keyboard Home/ArrowRight восстановил 190. Прежний progress controller не заменялся.
- Финальная проверка: blur основной кнопки 16px, blur панели `none`, overflow отсутствует. Финальный снимок: `docs/desktop-redesign/desktop-final.png`.
- Console errors в проверенной browser-сессии не обнаружены.

## Mobile regression

До изменений сохранены Compact, Settings и Hidden при **360×800, 390×844, 430×932 и 767×900**; после — те же состояния, документ, тема и пауза.

- **7 из 12 пар совпали RGB полностью без масок.**
- В четырёх Compact-парах различается фаза уже существующего animated Play/Pause; в первом кадре 360px также видна фаза существующего появления footer.
- В Settings при 360px различается только исходный keyboard focus outline кнопки «Вернуть в центр». Остальные Settings и все Hidden-пары совпали полностью.
- Различия рассмотрены по bounds и изображениям, новых изменений геометрии или оформления Mobile не выявлено. Результаты с объяснениями: `docs/desktop-redesign/mobile-comparison.json`. Это не заявляется как 12/12 raw pixel equality.
- Исходные мобильные styles и interactions сохранены; новые DesktopRange/Summary в мобильную ветку не добавляются. Все существующие mobile regression tests, включая переход breakpoint и сохранение единственного RAF/Timer, проходят.

## Ограничения

- Встроенный browser не предоставляет доступный Fullscreen API. Кнопка вызывает существующее сообщение «Полноэкранный режим недоступен в этом браузере», без console error. Настоящий fullscreen следует дополнительно проверить в обычном Chrome/Firefox; его существующая реализация не менялась.
- Физические touch-устройства и Safari в этом проходе не проверялись. Desktop pointer behavior проверен браузером и tests; мобильные touch/cancel paths — прежними автоматическими tests.
- Фазы анимации и focus отличаются в пяти мобильных screenshot-парах, как указано выше; полной raw pixel идентичности всей матрицы не заявляется.

**Вывод:** Desktop получил изолированную композицию по референсу. Защищённая Mobile-версия сохранила свой код, внешний вид и поведение; необъяснённых мобильных визуальных различий не выявлено.

## Уточнение Desktop-панели — 08.12.2026

Подписи состояний выровнены по центру каждой кнопки и всей группы. Compact уменьшен с 208 до 168px на широком Desktop; сокращены внутренние отступы, цифра фактической скорости и ручка. Для 768–1023px сохранена двухрядная композиция с min-height 220px. Кнопка «Управление» переведена в поток под областью чтения: она не перекрывает навигацию и не открывает настройки. Settings по-прежнему доступны из своей кнопки. Mobile не затронут.

420/420 tests; добавлен regression test восстановления только footer с закрытым aside и последующего явного открытия Settings. Browser: высота footer 168px, clientHeight=scrollHeight=166px, horizontal overflow отсутствует, aside после Restore скрыт. Restore расположен ниже навигации по строкам без пересечения.

## Исправление промежуточных ширин

В диапазоне 768–1023px убран перенос Target WPM во вторую строку. Зоны статистики/управления/WPM остаются в одном ряду, с адаптированными колонками, отступами и типографикой. Compact сохраняет высоту 168px вместо прежнего увеличения до 220px. Для коротких окон минимальная высота ограничена dvh. Правила ≤767px и Reader logic не менялись.

Browser: последовательное сужение 1440→1024→1000→900→820→768→767→430→390→360 и возврат 767→768→900→1440. На всех шагах root/footer horizontal overflow отсутствует. На ≥768px WPM и transport остаются в одном ряду; на ≤767px используется прежняя mobile ветка. Production build успешен.
