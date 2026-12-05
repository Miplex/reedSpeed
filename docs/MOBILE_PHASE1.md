# Mobile UI — Phase 1

4 декабря 2026. Phase 1 выполнен после одобрения пользователя. Phase 2 не начат. Основание: [план](../MOBILE_DESIGN_IMPLEMENTATION_PLAN.md), [аудит](../MOBILE_UI_AUDIT.md).

## Что изменено

- Новый [mobile.css](../src/styles/mobile.css), подключённый после localization.css в [main.jsx](../src/app/main.jsx). Все правила находятся внутри `@media (max-width:767px)` и `.app-shell`. Дополнительная граница 380 px меняет только gutter и ширину language picker.
- Mobile-only surface/text/border/radius tokens для Light/Dark, фон shell и интервалов страниц. Header стал спокойнее: прозрачный фон без разделителя, язык в компактном поле, theme action с круглой областью касания.
- Нижняя навигация использует те же четыре ссылки и aria-current, получила отдельную округлую панель с active state. Учтены safe-area insets; footer оставляет место под панель в конце документа.
- Mobile gutters 20 px / 16 px на узком экране, page title 30 px, Arabic сохраняет свой line-height и отсутствие letter spacing. Touch targets header/navigation не меньше 44 px; language select 16 px, keyboard focus виден.

Компоненты, маршруты, data models, локализация, зависимости и алгоритмы не менялись. Новый CSS не применяется к standalone Reader: он находится вне `.app-shell`. Reader chrome, Library filters/cards hierarchy и Statistics composition относятся к следующим фазам и здесь не переделаны.

## Проверки

| Проверка           | Фактический результат                                                                                                                                                                |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Существующие тесты | `npm test`: 308/308, 24/24 файла                                                                                                                                                     |
| Production         | `npm run build`: успешен; остаётся предупреждение Vite о чанках >500 kB                                                                                                              |
| Mobile shell       | 96 сочетаний: Dashboard/Library/Statistics/Settings × RU/EN/TR/AR × Light/Dark × 360/390/767 px, высота 844                                                                          |
| Mobile navigation  | Все четыре ссылки открывают правильный экран; ровно один aria-current=page. Header/nav targets ≥44×44, root horizontal overflow отсутствует во всех 96 сочетаниях                    |
| Keyboard           | Tab из language select переводит focus на theme button; видимая outline 2 px, включая Arabic RTL                                                                                     |
| Desktop/tablet     | 32 пары: четыре экрана × 768/1024/1280/1440 px × RU/Light и AR/Dark. Проверенные geometry/styles совпали; все 32 пары JPEG после декодирования имеют одинаковые пиксели              |
| Reader guard       | Восстановленный Auto Scroll draft оставался на паузе и 12% при resize 360→767→768→1024→1440→390. Shell/bottom-nav в Reader отсутствуют, overflow нет; existing Back вернул Dashboard |
| Console            | Ошибок приложения в проверенных сценариях не обнаружено                                                                                                                              |

Desktop baseline получен от текущего дерева, включая ранее сделанные изменения, с временно отключённым **только** новым CSS import. При захвате после resize обнаружен compositor artifact: часть кадров обрезалась. Эти кадры исключены; окончательные 32 пары пересняты с reload после смены ширины и click по heading для одинакового hover/focus состояния. Сравнение итоговых пар — без масок. Ни screenshot совпадение, ни 308 unit tests не являются полной проверкой всех экранов/состояний приложения.

Проверка контраста новых chrome цветов по sRGB: Light text/surface 17.36:1, muted/surface 5.78:1, active nav 5.64:1; Dark text/surface 15.02:1, muted/surface 7.47:1, active nav 4.93:1. Это проверка перечисленных цветов, а не всех existing content/background combinations.

Воспроизводимые результаты и SHA256 desktop кадров: [verification.json](mobile-phase1/verification.json). Исходные полные серии before/after этого запуска сохранены в `/tmp/readspeed-phase1`; репрезентативные пары сохранены в репозитории:

- [Desktop RU/Light до](mobile-phase1/desktop-ru-light-before.jpg) / [после](mobile-phase1/desktop-ru-light-after.jpg), 1280 px.
- [Tablet AR/Dark до](mobile-phase1/tablet-ar-dark-before.jpg) / [после](mobile-phase1/tablet-ar-dark-after.jpg), 768 px.

## Результат mobile

![Dashboard, RU Light, 390 px](mobile-phase1/mobile-ru-light.jpg)

![Library, AR Dark, 390 px](mobile-phase1/mobile-ar-dark.jpg)

## Границы проверки и следующий шаг

Проверки выполнены во встроенном Chromium на отдельном учебном origin. Физические Android/iOS, keyboard телефона, реальный notch/safe areas, Safari/Firefox, screen reader, production offline/update и все Reader modes в браузере заново не проверялись. Safe-area поддержка здесь основана на CSS; её device-проверка остаётся в финальном gate. Новая функциональность и Phase 2 не реализовывались.

Следующий запланированный этап — Library и document dialogs: сокращение первого экрана фильтров, search/import hierarchy и карточки. Откат Phase 1: удалить только import mobile.css и сам stylesheet; data migration не требуется. Более ранние изменения проекта сохранять.
