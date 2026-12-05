# Reading Engine: инварианты после стабилизации

Актуально: 2 декабря 2026. Этот документ заменяет старую трактовку «слова, пересёкшие перемещаемую линию».

## Три независимых состояния

- `guidePosition`: только процент высоты viewport, ручка и граница маски/Moving Window.
- `wordPosition`: канонический индекс позиции текста, допускающий дробную часть внутри текущего слова. Изменяется только движением чтения, ручной прокруткой, Previous/Next/seek/Restart.
- `readingProgress`: чистая проекция wordPosition в read/remaining/percent. Реализована в `src/core/progress.js`; локальное окно переводится в глобальный индекс через baseWord.

Drag, клавиатура guide slider, reset guide, show/hide и изменение маски не вызывают seek и не пересчитывают прогресс по линии. При активном чтении время и движение продолжаются; на паузе drag оставляет elapsed, WPM, scrollTop и индекс неизменными. Read ограничен 0…total, percent — 0…100, remaining неотрицателен. Rewind уменьшает текущий индекс; посещённые блоки не суммируются.

## Жизненный цикл

1. `prepareReadingDocument` перечитывает выбранный ID из IndexedDB/системного каталога, проверяет удаление и validateText.
2. Inline Reading либо `loadReadingWindow` загружает нужное окно chunks. Проверяются ключ, порядок, принадлежность ID, отсутствие пропавших частей. Новый документ не получает body из предыдущего React state.
3. Reading создаёт общий ReadingEngine/Timer на паузе. Измерительная статья имеет реальную геометрию даже при скрытом отображении дискретного блока.
4. После `document.fonts.ready` и успешного DOM Range-измерения всех слов раскрывается viewport. Авторизованный Start/Resume запускается только после этой готовности.
5. Возврат/restore без явного запуска остаётся paused. Отмена ожидающего запуска потребляет его одноразовое разрешение; загрузка шрифта не запускает чтение позже сама по себе.

`Timer` использует монотонный performance.now. setInterval только обновляет UI и сохранение; число его срабатываний не определяет elapsed. rAF двигает weighted beat с учётом target WPM/пунктуации. Pause останавливает Timer. Actual WPM измеряется по изменению позиции за активный интервал после Resume/seek, отдельно от Target WPM.

## Геометрия и арабский текст

wordRanges относятся к неизменному оригиналу. Для Arabic without Harakat DOM содержит отображаемую проекцию, а измерение переводит исходные UTF-16 границы слова через `arabicProjection.toDisplay`. Количество слов и offsets аннотаций не вычисляются из очищенного текста. Обратная карта используется при выделении в viewport.

Resize/font/paragraph spacing/Footer reflow сохраняют wordPosition и перестраивают геометрию/блоки вокруг него. Mask Below Guide/Gradient — paint-only CSS mask; они не удаляют узлы статьи. Moving Window — визуальный clip вокруг guide. Все режимы используют общий индекс; отдельного guide-driven счётчика нет. Старый `blockTailBeat` принимается из backup, но больше не управляет чтением и сохраняется как 0.

## Асинхронность и сохранение

`ReadingRequest` выдаёт возрастающие токены: только последний запрос окна вправе обновить UI. Новая загрузка не отбрасывается из-за предыдущей. На загрузке старое окно inert; его периодические snapshots игнорируются. При unmount запросы инвалидируются. При штатном переходе сохраняются Timer/настройки; время загрузки не засчитывается.

`globalReadingDraft` переводит локальный индекс в глобальный с clamp. Повтор после конца большого документа запрашивает глобальный 0, а не начало последнего окна. Restart отдельно сбрасывает elapsed и индекс.

`Reading` меняет preferences книги, а не глобальные defaults. Тема остаётся общей. App сериализует draft writes; callback старого reader принимается только для текущих session ID и text ID. `Storage.saveReadingDraft` проверяет владельца пользовательского документа и атомарно сохраняет draft и textStates, не меняя progress на 100% при одном лишь открытии Quiz. Сохранение удалённого ID запрещено через libraryRemoved. При ошибке оптимистичный UI snapshot откатывается; позднее завершение Quiz также не создаёт результат для удалённого ID.

Смена mode/variant ставит чтение на паузу и сохраняет общий индекс. Finish/SessionManager и результаты остаются отдельным явным завершением; закрытие Quiz не создаёт результата. Как и раньше, метрики завершённой сессии основаны на подтверждённом пользователем завершении источника, а не на доказательстве фактического чтения глазами.

## Phase 6: абзацы и процент

Исходные delimiters абзацев больше не предполагаются равными двум LF. `textParagraphs` хранит `separator`, UTF-16 `utfStart/utfEnd` и code-point `start/end`; CRLF/CR/spaced blank lines не изменяют body. Измерение DOM и Arabic maps используют эти границы, Block C — те же paragraphs. Одиночный CRLF внутри абзаца остаётся одиночным переносом.

Percent вычисляется из fractional wordPosition, как в Library, независимо от floor read words. Component regression проверяет 12,75/80 → 16% и 12 read words; UI Phase 6 подтвердил согласованные 15% при 5/39 словах после reload. Actual WPM описывает новый активный интервал после Resume/seek, поэтому restored paused reader сначала показывает «—», сохраняя elapsed и word index.

Свежие результаты и границы аппаратной проверки: [RELEASE_READINESS](../RELEASE_READINESS.md), [TESTING](TESTING.md).

## Arabic Rendering / BiDi — 4 декабря 2026

Paragraph/word contents теперь могут содержать вложенные `bdi`. `core/domText.sourceRange` разрешает display UTF-16 offsets через TreeWalker всех text nodes; Reading, BlockDisplay и BookView больше не предполагают, что весь абзац хранится в p.firstChild. Порядок символов/пробелы/source offsets не меняются, DOM Range измеряет реальные сформированные браузером глифы. Исходная карта arabicProjection по-прежнему применяется до DOM mapping, reverse map selection — после чтения display offset. Чистая Arabic-фраза не дробится на буквы, Focus подсвечивает целый существующий word range.

Единственное необходимое изменение сегментации: общий резервный regex для TextAnalyzer/wordRanges включает attached `\p{M}`, предотвращая разрезание слов с харакатами без Intl.Segmenter. Intl path и NFC-нормализация не изменены; canonical progress, Timer, makeBlocks, SessionManager и сохранение не переписывались. Старые IDs A–E сохранены, DB v3 без миграций.

Новые тесты проверяют raw/display DOM ranges на mixed text, fallback, Arabic words/marks, A–E и whole-word Focus. Browser: mode switches сохранили 18%, reload восстановил `يَقْرَأُ`, guide drag 38→59% при активном чтении не выключил engine. Корректность исходного PDF-текста — отдельная ответственность extraction: при установленной неполной CMap показывается warning; двигатель не заменяет повреждённые символы догадками. Полный отчёт: [ARABIC_RENDERING_FIX.md](ARABIC_RENDERING_FIX.md).
