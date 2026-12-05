# Mobile Library и document dialogs — Phase 2

4 декабря 2026. Phase 2 выполнен по одобрению пользователя. Phase 3 не начат. Основание: [план мобильного редизайна](../MOBILE_DESIGN_IMPLEMENTATION_PLAN.md).

## Изменения

- [Library](../src/modules/library/Library.jsx): мобильные поиск и import action перед списком, коллекции в отдельной прокручиваемой строке, фильтры в раскрываемой панели с текущими значениями, сбросом и возвратом фокуса. Форматы и очистка библиотеки доступны в этой панели; существующее подтверждение очистки сохранено.
- Карточка продолжения текущего документа использует существующие `draft` и `resume` из App. Она не создаёт попытку, не завершает чтение и не подменяет коллекцию «Недавно прочитанные». Отсутствующий документ и текущие фильтры учитываются при показе карточки.
- Mobile list cards стали горизонтальными: прежнее оформление категории/языка, название, метаданные, прогресс и annotations count. Обложки/авторы не выдумываются. Длинные названия ограничены визуально тремя строками, полный текст остаётся в доступном имени и preview.
- Меню карточки на mobile расположено над нижней навигацией, содержит название выбранного документа и кнопку закрытия. Одновременно открыта одна панель; закрытие возвращает focus к summary. Исправлено обнаруженное перекрытие Delete нижней навигацией на коротком списке.
- [TextDetails](../src/modules/library/TextDetails.jsx), import dialogs и library confirmations в [App](../src/app/App.jsx) получили явный `document-dialog` scope. Mobile sheet имеет ограниченную высоту, собственную прокрутку, закреплённый header/Close, одноколоночные поля; actions длинных форм остаются доступны при прокрутке. Сохранены info/edit/questions/notes и исходные save/cancel/validation callbacks.
- [Modal/ConfirmDialog/Dropdown](../src/components/ui.jsx) принимают необязательные presentation/event props. Для мобильных document dialogs исправлен возврат focus после React unmount; desktop не получает дополнительного focus override. Native dialog/summary, Escape и aria names сохранены.
- Добавлены два UI ключа `libraryFilters`, `readingNow` во все RU/EN/TR/AR словари: теперь по **424 ключа**. Arabic direction, BidiText и content language независимы от UI locale.

## Изоляция

Все feature overrides находятся в [mobileLibrary.css](../src/modules/library/mobileLibrary.css), подключённом после общих/mobile styles в [main.jsx](../src/app/main.jsx). Mobile layout применяется до 767 px включительно. На остальных ширинах скрыты только новые `.library-mobile` узлы; прежний toolbar и карточки используют исходные desktop styles. Неприменимые узлы исключаются из layout/accessibility через display:none, второго состояния фильтров нет.

Обе версии controls используют те же query/language/difficulty/category/collection и общие render helpers. Поиск textChunks/carry/cancel, workers, import formats, source identity, Reader Engine, Timer, SessionManager, progress, Dexie schema и зависимости не переписывались. Общая навигация Reader → Library относится к Phase 3; здесь добавлен только Library → существующий Resume.

## Проверки

| Проверка                       | Результат                                                                                                                                                                                                                                                                                |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Полный suite                   | **320/320 тестов, 25/25 файлов**. Добавлены 12 meaningful проверок в [mobile-library.test.jsx](../tests/mobile-library.test.jsx)                                                                                                                                                         |
| Новые тесты                    | Общие desktop/mobile filters и search/reset; resume без preview; отсутствующий/отфильтрованный draft; favorites/bookmarks/completed recent; panel dismissal/focus; preview callback; настоящая empty library; mobile-only modal focus; exclusivity menus только на mobile; закрытие меню |
| Production build               | `npm run build` успешен. Сохраняется предупреждение Vite о JS chunks >500 kB                                                                                                                                                                                                             |
| Mobile matrix                  | RU/EN/TR/AR × Light/Dark × 360×800 / 390×844: **16 сочетаний** Library, action panel и preview. Page/dialog overflow нет, action targets ≥44×44, меню выше bottom-nav, Escape возвращает focus на карточку                                                                               |
| Первый экран                   | В проверенных состояниях с текущим draft начало карточек находится примерно на y=558–601 px, вместо прежнего y≈872 при 390 px. Без draft список начинается раньше                                                                                                                        |
| Desktop до возобновления       | 32 состояния четырёх shell screens на 768/1024/1280/1440, RU/Light и AR/Dark, плюс 8 preview: **40/40 пар** совпали пиксель в пиксель; проверенные geometry/styles совпали                                                                                                               |
| Desktop после финальных правок | Повторены Library и preview: 8 сочетаний четырёх ширин и RU/Light / AR/Dark. Mobile controls скрыты, три прежних select доступны; page/dialog overflow нет. Dashboard RU/Light 1280 и AR/Dark 768 совпали пиксель в пиксель с сохранёнными эталонами Phase 1                             |
| Reader smoke                   | Карточка Resume открыла существующий paused draft на 12%, без автозапуска; Back остался прежним. Reader source/algorithms не менялись                                                                                                                                                    |

Финальные результаты: [mobile-checks.json](mobile-phase2/mobile-checks.json), [desktop-checks.json](mobile-phase2/desktop-checks.json), [verification.json](mobile-phase2/verification.json). Отдельно проверено раскрытое desktop menu: [mobile-only title/Close скрыты, прежние три actions сохранены](mobile-phase2/desktop-menu-check.json).

Временные полные before/after серии первого прогона находились в `/tmp` и не пережили перезапуск окружения во время паузы. Результат 40/40 зафиксирован в выполненном сравнении; финальные representative screenshots и две новые проверяемые пары сохранены в репозитории. Этот этап не настраивает screenshot snapshots в CI.

## Функциональные browser-сценарии

Проверки выполнены на отдельных учебных origins с синтетическими файлами, через native file chooser и действующие handlers:

- TXT: 11 слов; MD/HTML: по 5; DOCX: 8; EPUB: 4 200 слов / 120 глав; PDF: 66 слов / 2 страницы; Arabic TXT: 39 слов. Сохранение открыло существующий TextDetails.
- Текст отредактирован и сохранён с mixed Arabic/RU/EN заголовком на 500 символов, затем добавлены вопрос с двумя ответами и заметка. Горизонтального переполнения нет; длинная карточка ограничена по высоте, полный preview прокручивается.
- Большой TXT: 29 700 слов. Асинхронный поиск `word899x24` из последнего абзаца вернул ровно один документ, сохранив существующий chunk search.
- Language override EN → AR до сохранения, затем Close: число документов осталось 11/11. Cancel во время «Извлекаем текст…» для 600-страничного PDF вернул Library. Повреждённый EPUB показал локализованную ошибку без сохранения документа.
- Favorites, пустой поиск/reset, подтверждение удаления и Cancel проверены через UI. Удаление документов/очистка не выполнялись. Настоящая пустая Library (`texts=[]`) отдельно покрыта компонентным тестом; пользовательскую библиотеку ради проверки не очищали.
- Проверены закрытие filters с focus return, native Escape preview, Resume текущего документа, расположение action panel над navigation и её явное закрытие.
- После возобновления дополнительно проверена отмена редактирования: введённое `Unsaved title` не сохранилось, TextDetails вернулся к прежнему названию. [Результат](mobile-phase2/edit-cancel-check.json).

## Скриншоты

![Library RU Light](mobile-phase2/library-ru-light.jpg)

![Library AR Dark](mobile-phase2/library-ar-dark.jpg)

Дополнительно: [preview Light](mobile-phase2/preview-ru-light.jpg), [preview RTL Dark](mobile-phase2/preview-ar-dark.jpg), [action panel](mobile-phase2/card-actions.jpg), [desktop Library 1280](mobile-phase2/desktop-library-ru-1280.jpg), [tablet RTL 768](mobile-phase2/desktop-library-ar-768.jpg).

## Ограничения

Браузерная проверка — встроенный Chromium. Физические Android/iOS, экранная клавиатура телефона, notch/safe areas, Safari/Firefox и screen reader в этом этапе не проверялись. CSS учитывает safe areas/viewport; device-проверка остаётся в финальном gate. Production offline/update нового UI не проверялся. Search/filter state Library по-прежнему локальный и сбрасывается при unmount; отдельная persistence или DB migration не добавлялась.

Следующий этап — Phase 3: mobile Reader chrome и безопасный Reader → Library callback через pause/snapshot/globalize/save. Он не начат автоматически.
