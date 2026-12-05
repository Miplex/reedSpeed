# Mobile Slider Interaction Fix

5 декабря 2026. Изменения только ≤767 CSS px.

## Решение

Проверены все существующие range-controls: Reading, BlockControls, PresentationControls, HSV Color Picker. Нативный input по умолчанию меняет значение при нажатии дорожки; его pointer interaction заменён общим компонентом `ReaderRange.jsx`.

На mobile native input сохранён для визуального представления, keyboard interaction и screen-reader min/max/step/value/label. Pointer events принимает прозрачный wrapper. Thumb имеет явный круг диаметром 18 px; hit test вычисляет центр из фактического input value/rect и направления LTR/RTL, проверяет круг радиусом 9 px. Вне круга drag не захватывается и callback не вызывается. После попадания используется pointer capture. Значение изменяется только после горизонтального движения; вертикальный жест освобождает capture без изменения значения и не мешает прокрутке панели.

Pointerup/pointercancel/lost capture завершают взаимодействие. Учитываются disabled, один активный pointer и уход на Desktop breakpoint. Сохраняются min/max/step, дробная точность и исходные callbacks. Цвет/круглый thumb/заполненная часть дорожки используют Reader theme tokens. Новых dependencies, settings stores или изменений Reader Engine/persistence нет.

На Desktop контекст mobile отсутствует: компонент возвращает прежний input без wrapper, обработчиков pointer drag и mobile CSS. Native keyboard ArrowLeft/Right/Up/Down, Home/End сохранён на обоих вариантах; input остаётся focusable и доступен screen reader.

## Live Preview

Захват thumb сам по себе не включает preview. Реальное изменение значения вызывает существующий UI preview; пустая дорожка, неизменившийся шаг и нажатие клавиши на границе диапазона его не включают. Keyboard preview активируется через настоящий input/change, а не сам keydown. Pointer release/cancel и закрытие Settings восстанавливают обычное оформление. Footer WPM не активирует preview настроек поверхности.

## Изменённые файлы

- Новый `src/modules/reading/ReaderRange.jsx`.
- `Reading.jsx`, `BlockControls.jsx`, `PresentationControls.jsx`, `ReaderColorPicker.jsx` — подключение общего range adapter.
- `useLivePreview.js` — activation при изменении значения и отдельное завершение drag.
- `mobile.css` — изолированные track/thumb styles и прозрачная pointer area.
- `tests/mobile-reader.test.jsx` — новые interaction tests и обновление preview tests под новое поведение.
- Этот отчёт и DEVELOPMENT_STATUS.md.

## Тестирование

Полный набор: **384/384 tests в 26 файлах**, production build успешен. Сохранилось прежнее предупреждение Vite о chunks >500 kB. git diff --check проходит.

Автоматические проверки:

1. Track pointerdown/move/up не меняют значение.
2. Thumb drag в обе стороны вызывает исходный callback.
3. Touch, mouse и pen pointer paths.
4. Pointercancel прекращает изменения; последующие move игнорируются.
5. Вертикальный свайп не меняет значение.
6. Disabled thumb не меняет значение.
7. Min/max/step, дробные значения, RTL mapping.
8. Desktop возвращает native input без pointer adapter.
9. Существующие preview tests: font size, line height, width, spacing, guide, opacity, Focus margins, block window и mask controls. Проверяется отсутствие preview до изменения и его восстановление после release; canonical cursor и source DOM сохраняются.
10. Существующие picker tests, HSV conversion и Cancel/Apply проходят с общим компонентом.

Реальный browser input, Chromium:

- Font size: пустая дорожка оставила 20; drag thumb изменил значение на 63. Keyboard Home/Right восстановили 20. Исходные настройки после проверки восстановлены.
- Color Picker Hue: track tap не изменил значение; drag thumb изменил Hue на 340. Все три HSV ranges используют общий adapter. Cancel вернул исходный цвет.
- Desktop/Tablet: mobile adapters = 0. Book screenshots при 768/1024/1280/1440 полностью совпали decoded RGB с предыдущей версией, без масок: `docs/thumb-only/desktop-comparison.json`.
- Console errors в проверенном browser session отсутствуют.

Физический Android/finger и screen reader на устройстве не проверялись: touch/pen/cancel покрыты Pointer Events tests, browser drag проверен мышью. Firefox/Safari отдельно не запускались.
