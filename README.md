# WebCraft

**Один рабочий процесс Codex для красивых, функциональных и поддерживаемых сайтов.**

WebCraft объединяет Awwwards MCP, AI Website Cloner, shadcn MCP/CLI, Unslop, deslop-please и Playwright. Это инструментарий, а не новый сайт, отдельная LLM или автономный AI-сервис. Codex читает управляющий Skill и использует подходящие инструменты. CLI WebCraft обеспечивает установку, сохранение исходников компонентов, проверяемые контрольные точки и отчёты.

## Быстрый старт (Windows / macOS / Linux)

Требуется Node.js 24+ для нового Next.js-проекта, Git, установленный Codex. Для существующего приложения CLI работает на Node 22.13+. Для полной архитектурной проверки нужен Rust/Cargo (актуальный toolchain); для Unslop-видео — ffmpeg на PATH (wrapper использует ffmpeg-static из toolbox, если доступен). Установка загружает зависимости из npm, GitHub и crates.io: проверяйте происхождение и используйте изолированный проект. Никаких секретов в репозитории.

### Новый сайт

Распакуйте этот репозиторий или клонируйте свой GitHub-репозиторий. Из каталога WebCraft:

```powershell
node bin/webcraft.mjs new --project ../my-site
cd ../my-site
npm ci
node .webcraft/runtime/bin/webcraft.mjs setup --configure-mcp
node .webcraft/runtime/bin/webcraft.mjs doctor
node .webcraft/runtime/bin/webcraft.mjs mcp-check
```

`new` использует проверенную ревизию Website Cloner, сохраняет его AGENTS.md и лицензии, не наследует remote. `setup` копирует два upstream Skills и устанавливает npm-инструменты рядом в локальный `.webcraft/tools`, чтобы Awwwards видел Playwright и ffmpeg-static. Затем ставит Chromium и deslop-please. Если чего-то не хватает, установка пишет отчёт, а не притворяется завершённой. `--configure-mcp` добавляет проектные секции MCP в `.codex/config.toml` без перезаписи чужих настроек; при конфликте сохраняет отдельный фрагмент для ручного слияния. При запуске Codex доверьте проект и перезапустите его, затем убедитесь, что оба MCP видны. `mcp-check` выполняет протокольный handshake, но не проверяет каждый удалённый метод.

Запустите Codex из приложения, а приложение — отдельным терминалом:

```powershell
npm run dev
```

Пример задачи в Codex:

```text
$webcraft mode=original-design. Создай сайт доставки пиццы, бургеров и роллов.
Исследуй лучшие референсы в разрешённых источниках. Сначала собери библиотеку
компонентов из реального кода shadcn и одобренных реестров, затем дизайн-систему,
каталог, корзину и оформление заказа. Не копируй защищённые материалы.
Проверь мобильную версию, локальную тестовую корзину и качество кода.
```

### Существующий сайт

Из каталога WebCraft:

```powershell
node bin/webcraft.mjs init --project C:/projects/my-site
node bin/webcraft.mjs setup --project C:/projects/my-site --configure-mcp
```

Никакой обязательной миграции на Next.js. Не переустанавливайте shadcn preset вслепую: сначала проверьте `components.json`, существующие Base UI/Radix, CSS и компоненты. Если приложение не React/TypeScript, адаптируйте компонентный и визуальный контракт; текущий AST-аудит рассчитан на JS/TS/JSX/TSX и не заявляет поддержку Vue/Svelte. Если уже есть отличающийся Skill/config, WebCraft остановится или отметит конфликт — не удаляйте существующий код для «зелёной галочки».

## Режимы работы

| Режим | Основной инструмент | Результат |
|---|---|---|
| `original-design` | Awwwards + Cloner inspection + shadcn | Самостоятельный дизайн на основе референсов; Unslop полирует |
| `exact-clone` | Website Cloner + анализ Awwwards | Воспроизведение собственного/разрешённого сайта; Unslop только аудит |
| `polish` | Unslop + существующие компоненты | Улучшение готового интерфейса без ненужной переработки |

`node bin/webcraft.mjs plan original-design` выводит этапы. Управляющий Skill выбирает релевантные инструменты; CLI не запускает LLM сам. Для всех режимов обязательны фактические компоненты, сохранение функций, архитектура и проверка состояния браузера.

## Главное: Component First, не рисовать кнопку с нуля

Внутри приложения (далее `WC` означает `node .webcraft/runtime/bin/webcraft.mjs`):

```text
WC component search --id button --query button
WC component preview --id button --item button
WC component install --id button --item button --file src/components/ui/button.tsx --license MIT --reason "Shared action primitive" --primitive --approve
WC component audit
```

Поиск вызывает `shadcn search`, preview — `view` и `add --dry-run`, установка — настоящий `shadcn add` с проверкой файлов. После установки изучите diff и зарегистрируйте зависимые примитивы. Реестр фиксирует source, item, license, путь, SHA-256, receipts. Если в приложении уже есть кнопка, **переиспользуйте её** через `component record --kind existing` вместо повторной установки. `init` сохраняет первичный инвентарь файлов и хешей: новую самодельную кнопку нельзя зарегистрировать как существовавшую раньше. Для вручную полученного исходника используйте `--kind imported`, отдельный исходный файл и совпадающий хеш. Используйте `requiredUsages` для заранее согласованного использования конкретного зарегистрированного компонента в конкретном файле. Аудит проверяет прямое JSX-использование импорта, не доказательство всех динамических обёрток.

Дополнительные библиотеки собраны в `templates/registries.catalog.json`. `WC registry list` показывает источники, `WC registry enable --name magic-ui --license "reviewed item terms" --approve` добавляет подтверждённый namespace в оба конфига без замены других реестров. Поддержаны Magic UI, Aceternity, React Bits, Tailark OSS (с учётом Base UI/Radix), Shadcnblocks и Motion Primitives. Origin UI и 21st.dev оставлены как ручные источники реального кода; для 21st используйте официальный CLI search/get и проверенную команду автора. Лицензия и доступ проверяются для каждого item; платные планы/генерация изображений не подключаются автоматически. Для частного реестра держите секреты вне файлов и не публикуйте закрытые receipts. Используйте один набор токенов и один утверждённый каталог компонентов; Storybook — опциональный уже существующий инструмент проекта, либо локальная страница дизайн-системы.

## Визуальный и архитектурный контроль

1. Опишите meaningful routes/states в `webcraft.config.json`, поставьте `readySelector`, `steps`, `assertVisible`. Например, добавить тестовую пиццу в корзину, открыть панель, проверить количество. Используйте локальную mock-среду, не реальный магазин. Браузер блокирует сетевые запросы за пределы origin локального тестового сайта; раздавайте необходимые тестовые ресурсы локально.
2. После визуального согласования человеком сохраните baseline: `WC visual --update --approve`.
3. Проверяйте `WC visual` и `WC gate`. Не обновляйте baseline для устранения ошибки. Отсутствие baseline — блокировка. `WC gate --static` не полный pass.
4. `deslop-please` проверяет архитектурные зависимости, а не стиль UI. Существующий техдолг допускается только по проверенному allowlist, который не обновляется автоматически. `npm run lint`, `typecheck`, `build`, опциональные `test`/`build-storybook` дополняют его.

Результаты `.webcraft/setup-report.json`, `.webcraft/gate-report.json`, `.webcraft/logs` локальны. Шаги имеют статусы pass/fail/blocked/skipped; пропуск не считается успехом. Визуальные базовые снимки в `tests/webcraft/baselines` можно коммитить только после проверки прав и конфиденциальности. Exact-clone дополнительно требует matched source/local screenshots и ручной проверки, поскольку Awwwards verify_build сравнивает структуру/движение, не пиксели.

## Структура репозитория

```text
webcraft/
├── bin/webcraft.mjs             # единая CLI
├── lib/                        # установка, MCP, AST-аудит, gates
├── skills/webcraft/             # оркестратор Codex + правила
├── templates/                  # конфигурация, AGENTS, Playwright
├── upstream.lock.json          # версии и commit SHA
├── tests/                      # тесты CLI и политики (без внешней сети)
├── docs/                       # архитектура, тройная проверка, ограничения
├── .github/workflows/ci.yml     # CI тестирует сам WebCraft
└── NOTICE.md                   # лицензии и атрибуция
```

В приложении появятся `.agents/skills/webcraft`, установленные upstream Skills, `webcraft.config.json`, `docs/webcraft/components.json`, `.webcraft/runtime`, `.webcraft/tools`. `.webcraft` игнорируется Git, чтобы не коммитить кэш/инструменты. Повторный `init` сохраняет существующие файлы; изменившийся управляемый блок требует ручного слияния. Для обновления toolkit проверяйте lock, changelog и diff, затем создавайте новый runtime только после резервной копии. Никаких автообновлений и скрытой отправки данных.

## Проверка и публикация WebCraft

В корне **этого инструментария**, не приложения:

```powershell
npm install --ignore-scripts
npm test
```

Сначала `npm install --ignore-scripts` (devDependency TypeScript закреплена), затем `npm test`. Для офлайн-теста возможен установленный TypeScript через `NODE_PATH`; CI ставит зафиксированную devDependency. Внешний MCP/registry/browser/Cargo устанавливаются только в target app командой setup. Первые версии прямых зависимостей закреплены в `upstream.lock.json`; npm фиксирует транзитивные зависимости в `.webcraft/tools/package-lock.json` при первом реальном setup, последующие установки используют npm ci. Для абсолютно воспроизводимой установки храните проверенный lock с доступом к разрешённым registry; новая среда без него не гарантирует идентичные транзитивные версии.

Для публикации установите [GitHub CLI](https://cli.github.com/), авторизуйтесь (`gh auth login`), настройте Git имя и email (если ещё не сделано), затем:

```powershell
node bin/webcraft.mjs publish --name webcraft
```

Создаётся **private** репозиторий в текущем авторизованном аккаунте. `--public` выбирает публичный осознанно. Команда не заменяет существующий remote/репозиторий. После успешного создания push выполнит GitHub CLI. Если права приложения не позволяют создавать репозиторий — создайте пустой в GitHub и вручную добавьте remote; не передавайте токены в чат.

См. [архитектуру](docs/ARCHITECTURE.md), [тройную проверку](docs/REVIEW.md) и [NOTICE](NOTICE.md). Лицензия MIT относится к оригинальному WebCraft; сторонние материалы сохраняют собственные лицензии.
