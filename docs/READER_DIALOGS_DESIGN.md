# Reader Dialogs — Unified Design, 5 декабря 2026

Реализован единый Dark Glass UI мобильных Reader dialogs (≤767 CSS px). Остальные экраны и Desktop/Tablet ≥768 px сохраняют прежнюю реализацию Select/Modal.

## Реализация

Белые системные списки HTML select нельзя надёжно оформить CSS на Android. Добавлен один ReaderSelection: combobox trigger → native HTML dialog в top layer → scrollable listbox с custom selection indicator. Все Reader Select используют его через узкий context provider; вне этого context общий Select по-прежнему возвращает прежний native select. Новые values/state/controller чтения не создавались: выбранная строка передаёт прежнее строковое значение существующему onChange. ReadingEngine, Timer, storage, schema и callback settings persistence не переписывались.

Оформлены reading mode, panel display mode, presentation и остальные общие Select внутри Reader, включая дочерние настройки. Родительский Settings и существующие Reader Modal получили тёмную полупрозрачную поверхность, скругления, тонкую рамку, светлые подписи и единый accent checkbox/radio. Документные цвета остаются независимыми: стили окна не подменяют --reading-text, используемый preview и проверкой контраста документа.

Открытие/закрытие selection dialogs и существующих Reader Modal анимировано opacity 140 ms; reduced-motion отключает анимацию. Закрытие доступно по Close, Escape и backdrop. Native showModal блокирует underlying controls и удерживает keyboard focus. После закрытия фокус возвращается к trigger. ArrowUp/Down/Home/End перемещают focus по списку; Enter/Space выбирают пункт. Длинные подписи переносятся, длинные списки прокручиваются. На коротком mobile экране Settings занимает доступную высоту с внешними отступами: устранено перекрытие trigger закреплённым заголовком.

## Изменённые файлы

- Новый `src/modules/reading/ReaderSelection.jsx`: единый контекст и компонент выбора.
- `src/components/ui.jsx`: opt-in адаптер Select и анимация Modal только при Reader context; вне него поведение прежнее.
- `src/modules/reading/Reading.jsx`: provider только для mobile.
- `src/modules/reading/mobile.css`: изолированные dark dialog styles и landscape correction.
- `tests/mobile-reader.test.jsx`: шесть дополнительных tests.
- `DEVELOPMENT_STATUS.md`, этот отчёт; screenshots/JSON в `docs/reader-dialogs/`.

Новые переводы не потребовались: labels/options/Close используют существующие RU/EN/TR/AR словари. Dependencies не добавлялись.

## Проверка

- **364/364 tests, 26 файлов**, включая прежние 358 tests. Новые проверки: выбор режима вызывает прежний handler и сохраняет canonical position/focus; отмена без изменения настройки для каждого из четырёх языков; анимированное закрытие существующего Reader modal без завершения сессии.
- Production build успешен (1701 modules). Прежнее Vite warning о chunks >500 kB остаётся. git diff --check проходит.
- Browser: 16 сочетаний readingMode/footerMode × RU/EN/TR/AR × portrait 360×800 / landscape 767×360. Диалоги не выходят за viewport, horizontal overflow отсутствует, Arabic direction RTL. Данные: `reader-dialogs/checks.json`.
- Screenshots обоих основных dialogs: `reader-dialogs/reading-mode.jpg`, `reader-dialogs/panel-mode.jpg`; дополнительные локализованные кадры рядом.
- Desktop Book 768/1024/1280/1440: **4/4** after screenshots полностью совпали decoded RGB с предыдущими кадрами, без масок (`reader-dialogs/desktop-comparison.json`). Desktop сохраняет native selects. Последняя анимация Modal активна только при mobile Reader context.
- Console error log проверенного browser session пуст.

Физический Android/WebView, системный font scaling и другие браузеры не проверялись в этом проходе. Системные окна выбора файла/цвета не заменялись; заменены Reader HTML select popups и оформление существующих Reader Modal. Системная навигация Android не менялась.

## Палитра окон — уточнение

По уточнению пользователя фиксированный dark charcoal заменён существующими Reader palette tokens. Settings, selection dialogs и Reader Modal следуют выбранному оформлению («Фон чтения»); текст, рамка, selected row, radio/checkbox accent и focus также используют цвета этой палитры. Полупрозрачность, blur, форма и взаимодействие сохранены. Отдельная система настройки цвета не создавалась: существующий выбор и сохранение оформления применяются ко всем окнам.

Browser 390×844: проверены Бумага (светлое окно/тёмный текст), Сепия (тёплое окно/тёмный текст), Графит (тёмное окно/светлый текст), overflow отсутствует. 364/364 tests, production build успешен. Изменён только mobile.css и документация; Desktop и callbacks не менялись.
