# AI Change Log

## 2026-12-08 — Mobile Reader

- Добавлен Float Controller: отдельная drag-ручка, Pointer Capture/cancel, безопасные границы, resize, сохранение позиции, Play/Pause, WPM, возврат к полной панели.
- Settings заменяет текущую панель и восстанавливает её после закрытия; Hidden не останавливает чтение.
- Добавлены мобильная вкладка «Внешний вид», 11 акцентов, прежний HSV/HEX/RGB picker, интенсивность/отключение свечения и preview.
- Все новые визуальные правила ограничены <=767 px; Desktop/Tablet и Reader Engine сохранены.
- Проверки: 430/430 tests; production build и diff check успешны. См. MOBILE_READER_REDESIGN_REPORT.md.
