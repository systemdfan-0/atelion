# Atelion · Ателион

<p align="center">
  <img src="docs/screenshots/editor.png" alt="Редактор заметок / Note editor" width="32%">
  <img src="docs/screenshots/ai-drawer.png" alt="Панель ИИ / AI drawer" width="32%">
  <img src="docs/screenshots/orbit.png" alt="Орбита знаний / Knowledge orbit" width="32%">
</p>
<p align="center">
  <img src="docs/screenshots/table.png" alt="Блок «Таблица» / Table block" width="32%">
  <img src="docs/screenshots/self-check.png" alt="Самопроверка / Self-check" width="32%">
  <img src="docs/screenshots/mobile.png" alt="Android" width="32%">
</p>

> **Русский & English** · Local-first, painterly workspace for study notes, semantic links and a lightweight AI assistant on **Android**, **Windows** and **Linux**.

**Скачать / Download:** https://github.com/systemdfan-0/atelion/releases/latest · **Web Reader:** https://systemdfan-0.github.io/atelion/

---

## Русский

### Что нового в 3.2
- **Android: «Сохранить как»** — резервная копия и Markdown сохраняются через системный диалог в любую папку («Загрузки», Диск…). «Поделиться» осталось отдельной кнопкой. Приложение пишет «сохранено» только когда файл действительно записан.
- **Android: кнопка «Назад»** — сначала закрывает окно или панель, потом возвращает из Орбиты к заметкам и только потом сворачивает приложение.
- **Android: клавиатура** — нижняя панель прячется, пока набираешь текст.
- **Орбита на весь экран** — у каждой папки свой цвет, подписи не наезжают друг на друга, система вписывается в экран целиком.
- **Спокойнее редактор** — кнопки «+» и корзина появляются только у выбранного блока, на телефоне — маленькой капсулой.
- **Честнее офлайн-ИИ** — если просишь конспект на тему, которой нет в заметке, Ательер так и скажет, а не выдаст конспект заметки. Определения вида «X является …» показываются целиком.
- **Мелочи** — слэш-меню на английском, предупреждение про `http://` для Ollama на телефоне, печать в светлых тонах, самопроверка поверх всего экрана.

### Что нового в 3.1
- **Резервная копия базы** — Профиль → «Данные»: сохранить всю базу в `atelion-backup-ГГГГ-ММ-ДД.atelion.json` и восстановить её («Заменить всё» или «Добавить к текущим»). Работает и на Android.
- **Импорт Markdown** — сразу несколько `.md`-файлов: заголовки, списки, чек-листы, цитаты, код, разделители и таблицы превращаются в блоки.
- **Честный офлайн-ИИ** — встроенная модель больше не пишет шаблонную «воду» на незнакомые темы. Она работает с твоими материалами: выжимка, конспект из твоего черновика, режим **«Термины»** и поиск связей по базе.
- **Облачный генератор (по желанию)** — выключен по умолчанию. Можно подключить **Gemini API**, **OpenRouter**, **Groq** или локальную **Ollama** со своим ключом. Ответ приходит потоком, его можно остановить. Ключ хранится только на устройстве и не попадает ни в резервные копии, ни в ссылки.
- **Блок «Таблица»** — `/таблица` (`/table`, `/tbl`): ячейки редактируются на месте, Tab переходит к следующей ячейке. На телефоне таблица прокручивается по горизонтали. Экспортируется в Markdown, видна в режиме чтения и в PDF.
- **Самопроверка** — в меню `⋯` заметки: карточки из спойлеров, определений «X — это …» и таблиц из двух столбцов. «Знаю» / «Повторить», в конце итог «Знаю N из M».

### Что умеет Ателион
- **Мягкий художественный интерфейс** — 6 тем в стиле известных картин и пейзажей, свой баннер и аватар профиля.
- **Блочный редактор** — `/`-команды, панель форматирования, чек-листы, спойлеры, врезки, код, таблицы, `[[связи]]`, папки, закреп, корзина, экспорт в Markdown и PDF.
- **Два слоя («Поля Ательера»)** — твой текст остаётся нетронутым, ответы ИИ лежат отдельным сворачиваемым слоем. Плюс **«Быстрые искры»** для мыслей на ходу.
- **Смысловые связи** — похожие по содержанию заметки находятся сами, даже без тегов и ссылок.
- **«Орбита»** — карта папок-планет и заметок-спутников с плавным масштабированием.
- **Ссылки для чтения** — заметка сжимается прямо в ссылку и открывается в режиме чтения на любом устройстве.
- **Мост для ИИ-агентов на ПК** — заметки зеркалируются в `~/AtelionVault` (`.md`), встроенный MCP-сервер подключает **Claude Code**, **Antigravity**, **Codex** и **OpenCode**.

### Про ИИ честно
**Офлайн-модель «Ательер»** (~3.6 МБ, `RU / EN`) работает полностью на устройстве. Она хорошо делает то, что опирается на **твои материалы**:
- краткую выжимку заметки;
- конспект из твоего текста: структура из заголовков и главные предложения, без добавлений от себя;
- список терминов и определений («X — это …», «X: …», «X является …»);
- поиск связей по базе заметок.

Конспект **с нуля по любой теме** офлайн-модель не пишет: для этого у неё слишком мало знаний. Если тема ей не знакома, а заметка пустая, она прямо скажет об этом. Для генерации с нуля есть **облачный режим**: Профиль → «ИИ», выбери провайдера и вставь свой ключ. Перед первым запросом приложение предупредит, что текст заметки уйдёт выбранному сервису.

> Ollama: запусти её с `OLLAMA_ORIGINS=*`, иначе браузер заблокирует запрос.

### Автор
**Goshakich** — [@systemdfan-0](https://github.com/systemdfan-0). Исходный код: https://github.com/systemdfan-0/atelion · Релизы: https://github.com/systemdfan-0/atelion/releases

Открытый исходный код, лицензия [MIT](LICENSE).

---

## English

### What's new in 3.2
- **Android: Save as** — backups and Markdown are saved through the system dialog to any folder (Downloads, Drive…). Share is still available as a separate button. The app only says "saved" once the file is really written.
- **Android: Back button** — closes the open dialog or panel first, then leaves Orbit, and only then minimises the app.
- **Android: keyboard** — the bottom bar hides while you type.
- **Full-screen Orbit** — each folder gets its own colour, labels don't overlap, and the whole system fits on screen.
- **Calmer editor** — the + and trash buttons appear only on the selected block; on phones as a small floating pill.
- **More honest offline AI** — ask for notes on a topic the note doesn't cover and Atelier says so instead of summarising the note. "X is a …" definitions are shown in full.
- **Small things** — English slash menu, an `http://` warning for Ollama on phones, light-palette printing, self-check covers the whole screen.

### What's new in 3.1
- **Full database backup** — Profile → *Data*: save the whole workspace to `atelion-backup-YYYY-MM-DD.atelion.json` and restore it (*Replace everything* or *Add to current*). Works on Android too.
- **Markdown import** — several `.md` files at once; headings, lists, checklists, quotes, code, dividers and tables become editor blocks.
- **Honest offline AI** — the built-in model no longer pads unknown topics with template filler. It works with your own material: summaries, study notes built from your draft, a new **Terms** mode, and links across your notes.
- **Optional cloud generator** — off by default. Connect **Gemini API**, **OpenRouter**, **Groq** or a local **Ollama** with your own key. Answers stream in and can be stopped. The key stays on the device and never goes into backups or share links.
- **Table block** — `/table` (`/tbl`, `/таблица`): edit cells in place, Tab jumps to the next cell. Tables scroll horizontally on phones, export to Markdown, and show up in read links and PDF.
- **Self-check** — in the note `⋯` menu: flashcards from spoilers, "X — is …" definitions and two-column tables. *I know it* / *Repeat*, then a "Knew N of M" score.

### Highlights
- **Soft painterly UI** — 6 artistic themes (*Picasso Atelier*, *Tuscan Dawn*, *Starry Night*, *Mist over Fuji*, *Matisse Garden*, *Nordic Fjord*), custom banners and avatars.
- **Calm block editor** — headings, checklists, bullets, toggles, callouts, quotes, code, tables, `[[wiki-links]]`, folders, pinning, trash, Markdown export, Print/PDF.
- **Dual-layer notes** — your writing stays clean; AI output lives in a separate collapsible **Atelier Margin Layer**. Plus **Quick Sparks** for fleeting thoughts.
- **Semantic connections** — related notes surface by meaning, even without tags or links.
- **Solar System orbit** — folders as planets, notes as satellites, with pinch-to-zoom.
- **Read links** — share a note as a compressed `#read=` link that opens in a clean read-only view.
- **Desktop AI agent bridge** — mirrors notes to `~/AtelionVault` as Markdown with a built-in MCP server for **Claude Code**, **Antigravity**, **Codex** and **OpenCode**.

### About the AI, honestly
The **offline Atelier model** (~3.6 MB, `RU / EN`) runs entirely on your device. It is good at things grounded in **your own material**:
- short summaries of a note;
- study notes built from your text (structure from headings plus key sentences, nothing invented);
- a list of terms and definitions;
- finding links across your notes.

It does **not** write study notes on arbitrary topics from scratch: it is far too small to know them. If the topic is unknown and the note is empty, it says so. For writing from scratch there is the **cloud mode**: Profile → *AI*, pick a provider and paste your key. Before the first request the app warns you that the note text will be sent to that service.

> Ollama: start it with `OLLAMA_ORIGINS=*`, otherwise the browser blocks the request.

### Author
**Goshakich**, [@systemdfan-0](https://github.com/systemdfan-0). Source: https://github.com/systemdfan-0/atelion · Releases: https://github.com/systemdfan-0/atelion/releases

Open source under the [MIT License](LICENSE).
