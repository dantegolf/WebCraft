# WebCraft

**От референса до работающего сайта — единый workflow для Codex.**

![Version](https://img.shields.io/badge/version-0.1.0-blue) ![Node.js](https://img.shields.io/badge/Node.js-24%2B-339933) [![License: MIT](https://img.shields.io/badge/License-MIT-lightgrey)](LICENSE) [![CI](https://github.com/dantegolf/WebCraft/actions/workflows/ci.yml/badge.svg)](https://github.com/dantegolf/WebCraft/actions/workflows/ci.yml)

[Быстрый старт](#быстрый-старт) · [Режимы работы](#режимы-работы) · [Компоненты](#component-first) · [Проверка качества](#проверка-качества) · [Документация](#документация)

WebCraft объединяет инструменты исследования дизайна, получения готовых UI-компонентов, разработки и контроля качества кода. Вместо того чтобы каждый раз просить AI придумать интерфейс с нуля, вы получаете повторяемый процесс: изучить хорошие решения, использовать их как референсы, взять реальные исходники подходящих компонентов и проверить готовое приложение.

WebCraft — управляющий Skill и CLI для Codex, а не самостоятельный генератор сайтов. Код пишет агент; CLI устанавливает инструменты, фиксирует происхождение компонентов, выполняет проверки и формирует отчёты.

## Что входит в WebCraft

| Инструмент | Задача |
| --- | --- |
| [Awwwards MCP](https://github.com/INSANE0777/Awwwards-mcp) | Поиск референсов, анализ структуры страниц, дизайн-токенов и анимаций |
| [AI Website Cloner](https://github.com/JCodesMore/ai-website-cloner-template) | Изучение реальных сайтов, desktop/mobile, состояний и интерактивности; воспроизведение с разрешения владельца |
| [shadcn/ui MCP и CLI](https://ui.shadcn.com/docs/mcp) | Поиск и установка исходного кода готовых компонентов |
| [Unslop](https://github.com/heydamir/unslop) | Визуальный аудит и полировка интерфейса |
| [deslop-please](https://github.com/deterministic-machines/deslop-please) | Анализ архитектуры кода и зависимостей между модулями |
| [Playwright](https://playwright.dev/) | Проверка взаимодействий и визуальных регрессий |
| Component First | Собственный реестр, проверка исходников, хешей и использования утверждённых компонентов |
| Quality Gate | Единая проверка компонентов, сборки, архитектуры и визуального результата |

Storybook поддерживается как необязательный каталог компонентов, если уже настроен в приложении. Иначе можно использовать локальную страницу дизайн-системы.

## Как это работает

```mermaid
flowchart TD
    A[Задача для Codex] --> B[WebCraft: режим и план]
    B --> C[Исследование: Awwwards + Cloner]
    C --> D[Component First: существующие компоненты и реестры]
    D --> E[Дизайн-система и реализация приложения]
    E --> F[Unslop: аудит или полировка]
    F --> G[deslop-please: архитектура]
    G --> H[Quality Gate: типы, сборка, Playwright]
    H --> I{Проверки пройдены?}
    I -->|Да| J[Результат и отчёт]
    I -->|Нет| K[Исправление первопричины]
    K --> H
```

Управляющий Skill выбирает релевантные этапы, не запуская все инструменты на каждое мелкое изменение. Цикл исправлений ограничен тремя итерациями, если пользователь не согласовал продолжение. Пропущенная проверка не считается успешной.

## Быстрый старт

**Требования:** Git, Node.js 24+ для нового Next.js-приложения, npm и Codex. Для существующего проекта CLI поддерживает Node.js от 22.13. Для полной проверки архитектуры потребуется актуальный Rust/Cargo. Для видео Unslop нужен FFmpeg; обёртка может использовать `ffmpeg-static` из toolbox.

Установка требует сетевого доступа к GitHub, npm и crates.io. Проверяйте источники зависимостей и запускайте инструменты в изолированном проекте.

### Windows

В PowerShell используйте `npm.cmd ci` и `npm.cmd run dev`, если политики запуска блокируют `npm.ps1`. Для сборки `deslop-please` через Cargo нужен совместимый C-компилятор. Для стандартного Rust MSVC установите [Visual Studio Build Tools с компонентами C++ и Windows SDK](https://rust-lang.github.io/rustup/installation/windows.html). WebCraft повторно использует рабочую закреплённую версию линтера, если она уже доступна на `PATH`, и сохраняет вывод сборки в `.webcraft/logs/deslop-install.json`.

Для Windows x64 проверен вариант с Rust `gnullvm` и [llvm-mingw UCRT x86_64](https://github.com/mstorsjo/llvm-mingw/releases). Распакуйте llvm-mingw, подставьте путь к его каталогу `bin` и один раз соберите линтер. Каталог `%USERPROFILE%\.cargo\bin` должен быть на `PATH`.

```powershell
rustup toolchain install stable-x86_64-pc-windows-gnullvm --profile minimal --component rust-mingw
$llvmBin = 'C:\tools\llvm-mingw-ucrt-x86_64\bin'
$compiler = Join-Path $llvmBin 'x86_64-w64-mingw32-clang.exe'
$env:CC_x86_64_pc_windows_gnullvm = $compiler
$env:CARGO_TARGET_X86_64_PC_WINDOWS_GNULLVM_LINKER = $compiler
$env:AR_x86_64_pc_windows_gnullvm = Join-Path $llvmBin 'llvm-ar.exe'
cargo +stable-x86_64-pc-windows-gnullvm install --locked --force --version 0.2.0 deslop-please
deslop-please --version
```

### 1. Создать новый сайт

В терминале Windows (PowerShell), macOS или Linux:

```bash
git clone https://github.com/dantegolf/WebCraft.git
cd WebCraft
node bin/webcraft.mjs new --project ../my-site
cd ../my-site
npm ci
node .webcraft/runtime/bin/webcraft.mjs setup --configure-mcp
node .webcraft/runtime/bin/webcraft.mjs doctor
node .webcraft/runtime/bin/webcraft.mjs mcp-check
```

`new` создаёт приложение из закреплённой ревизии Website Cloner: Next.js, React, TypeScript, Tailwind CSS и shadcn/ui. Новый локальный Git-репозиторий создаётся без upstream remote. WebCraft регистрирует входящий в шаблон `Button` с исходной ревизией и хешем, чтобы компонентный аудит работал сразу.

`setup` устанавливает Skills, локальный toolbox с Awwwards и shadcn, Playwright/Chromium и архитектурный линтер. MCP настраивается в `.codex/config.toml` приложения без замены чужих серверов. При конфликте сохраняется отдельный фрагмент для ручного слияния.

`doctor` проверяет наличие инструментов, включая локальный FFmpeg для Unslop. GitHub CLI (`gh`) нужен для команды публикации toolkit. `mcp-check` выполняет MCP `initialize` и `tools/list`. Это проверка подключения, не каждого удалённого метода.

### 2. Запустить Codex

Откройте **папку приложения `my-site`**, а не репозиторий WebCraft, в Codex. Доверьте проект после проверки его содержимого, перезапустите агент и проверьте доступность Awwwards и shadcn MCP.

В отдельном терминале приложения:

```bash
npm run dev
```

Пример запроса к Codex:

```text
$webcraft mode=original-design

Создай сайт доставки пиццы, бургеров и роллов.
Изучи референсы. Получи настоящий код подходящих UI-компонентов.
Сформируй единую дизайн-систему, каталог, корзину и оформление заказа.
Используй тестовые данные, проверь desktop/mobile, взаимодействия и код.
Не копируй защищённые материалы и не подменяй готовые компоненты самодельными.
```

### Подключить WebCraft к существующему проекту

Из корня клонированного WebCraft (путь приведён для Windows):

```powershell
node bin/webcraft.mjs init --project C:/projects/my-site
node bin/webcraft.mjs setup --project C:/projects/my-site --configure-mcp
node bin/webcraft.mjs doctor --project C:/projects/my-site
node bin/webcraft.mjs mcp-check --project C:/projects/my-site
```

Обязательной миграции на Next.js нет. `init` сохраняет существующие файлы и исходный инвентарь компонентов. Не заменяйте существующий shadcn preset, Base UI/Radix или фирменные стили без проверки совместимости. При конфликте конфигураций установка останавливается или отмечает блокировку, а не перезаписывает код.

> Текущий AST-аудит рассчитан на JS/TS/JSX/TSX. Для Vue, Svelte и других стеков понадобится адаптация компонентного и визуального контракта.

## Режимы работы

| Режим | Когда использовать | Правила |
| --- | --- | --- |
| `original-design` | Новый сайт по нескольким референсам | Awwwards и Cloner помогают исследовать дизайн, shadcn предоставляет компоненты, Unslop полирует оригинальный результат |
| `exact-clone` | Воссоздание собственного сайта или сайта с разрешением владельца | Cloner — основной инструмент; Unslop только аудирует, не меняет утверждённый дизайн |
| `polish` | Улучшение готового проекта | Сначала фиксируется существующее поведение; затем выполняются целевые изменения с переиспользованием компонентов |

План любого режима можно посмотреть из корня инструментария:

```bash
node bin/webcraft.mjs plan original-design
node bin/webcraft.mjs plan exact-clone
node bin/webcraft.mjs plan polish
```

Команда выводит порядок этапов, но не запускает LLM автономно.

## Component First

**Если подходящий готовый компонент уже существует, не нужно писать его заново.**

Это не только рекомендация агенту. WebCraft реализует отдельный проверяемый процесс получения и использования компонентов:

1. Найти существующий утверждённый компонент в проекте.
2. При его отсутствии выполнить поиск в доступных реестрах.
3. Посмотреть исходный код, зависимости и результат пробной установки.
4. Установить подходящий компонент и зарегистрировать его источник, лицензию, файлы и SHA-256.
5. Проверить использование утверждённого компонента на целевой странице.

Пример работы в корне приложения:

```bash
node .webcraft/runtime/bin/webcraft.mjs component search --id card --query card
node .webcraft/runtime/bin/webcraft.mjs component preview --id card --item card
node .webcraft/runtime/bin/webcraft.mjs component install --id card --item card --file src/components/ui/card.tsx --license MIT --reason "Shared content container" --primitive --approve
node .webcraft/runtime/bin/webcraft.mjs component audit
```

Пример предполагает, что shadcn уже корректно настроен в приложении, пути совпадают с его конфигурацией, а результат preview и лицензия проверены. Не используйте `--approve` до проверки.

Поиск вызывает `shadcn search`, предварительная проверка — `view` и `add --dry-run`, установка — настоящий `shadcn add`. После установки изучите diff и зарегистрируйте зависимые примитивы.

Если компонент уже есть, используйте `component record --kind existing`. Для вручную полученного исходника — `component record --kind imported` с отдельно сохранённым оригиналом. Собственная реализация требует обоснования, доказательства поиска и согласования в предусмотренных правилами случаях. Изменения утверждённого компонента фиксируются через `component accept-change`.

Реестр `docs/webcraft/components.json` и начальный инвентарь позволяют выявлять незарегистрированные примитивы, дрейф хешей и подмену нового компонента ранее существовавшим. `requiredUsages` в `webcraft.config.json` проверяет прямой импорт и JSX-использование конкретного компонента. Это не абсолютная защита от сознательной подделки доказательств и не анализ всех динамических обёрток.

### Каталоги компонентов

| Источник | Назначение | Подключение |
| --- | --- | --- |
| [shadcn/ui](https://ui.shadcn.com/) | Базовые UI-примитивы | Встроенный |
| [Magic UI](https://magicui.design/) | Анимированные компоненты | Registry |
| [Aceternity UI](https://ui.aceternity.com/) | Визуальные эффекты и секции | Registry |
| [React Bits](https://reactbits.dev/) | Интерактивность и анимации | Registry |
| [Tailark](https://tailark.com/) | Готовые блоки | OSS registry |
| [Shadcnblocks](https://www.shadcnblocks.com/) | Секции и компоненты | Registry |
| [Motion Primitives](https://motion-primitives.com/) | Анимации | Registry |
| [Origin UI](https://github.com/shadcn/originui) | Вариации базовых элементов | Ручной импорт исходника |
| [21st.dev](https://21st.dev/) | Дизайнерские компоненты | Официальный CLI, ручной импорт |

```bash
node .webcraft/runtime/bin/webcraft.mjs registry list
node .webcraft/runtime/bin/webcraft.mjs registry enable --name magic-ui --license "reviewed item terms" --approve
```

Подключение сохраняет существующие конфигурации реестров. Проверяйте лицензию каждого компонента, совместимость Base UI/Radix и регистр имён React Bits. У Motion Primitives доступность индекса поиска нужно проверять отдельно. Для Origin UI и 21st.dev автоматические namespaces не настроены. Платные планы, закрытые компоненты и генерация изображений не подключаются автоматически.

Список источников хранится в [registries.catalog.json](templates/registries.catalog.json). Подробнее — [Component First](skills/webcraft/references/component-first.md).

## Проверка качества

Quality Gate объединяет аудит компонентов, `lint`, `typecheck`, `build`, deslop-please и браузерные тесты. Дополнительные `test` и `build-storybook` запускаются, если присутствуют в приложении.

1. Настройте в `webcraft.config.json` реальные маршруты, состояния, `readySelector`, шаги взаимодействия и `assertVisible`.
2. Запустите локальное приложение с тестовыми данными. Не используйте реальный магазин, оплату или отправку заказов.
3. После визуального согласования человеком сохраните базовые снимки.
4. Запустите повторную визуальную проверку и полный gate.

```bash
node .webcraft/runtime/bin/webcraft.mjs visual --update --approve
node .webcraft/runtime/bin/webcraft.mjs visual
node .webcraft/runtime/bin/webcraft.mjs gate
```

По умолчанию тестируются desktop 1440 × 900 и mobile 390 × 844. Браузер блокирует внешние запросы за пределы origin локального тестового сайта; это не ограничивает сетевые запросы самого сервера, поэтому backend также должен быть тестовым.

Не обновляйте базовые снимки ради прохождения тестов. Отсутствие согласованного снимка блокирует визуальную проверку. `gate --static` не считается полным успехом. deslop-please обнаруживает архитектурные проблемы, но не заменяет ревью кода; существующий технический долг допускается только по проверенному allowlist.

В `exact-clone` дополнительно нужны скриншоты источника и результата при одинаковых размерах и состояниях: Awwwards `verify_build` оценивает структуру и движение, а не попиксельное совпадение.

| Отчёт | Где найти |
| --- | --- |
| Установка | `.webcraft/setup-report.json` |
| Проверка качества | `.webcraft/gate-report.json` |
| Логи команд | `.webcraft/logs/` |
| Реестр компонентов | `docs/webcraft/components.json` |
| Согласованные снимки | `tests/webcraft/baselines/` |

## Структура репозитория

```text
WebCraft/
├── bin/webcraft.mjs          # CLI
├── lib/                      # установка, MCP, компоненты, проверки
├── skills/webcraft/          # управляющий Skill и инструкции
├── templates/                # конфигурация приложения, AGENTS, Playwright
├── upstream.lock.json        # закреплённые версии и Git-ревизии
├── tests/                    # локальные тесты инструментария
├── docs/                     # архитектура, аудит, публикация
├── .github/workflows/ci.yml   # CI для Windows и Linux
└── NOTICE.md                 # сторонние лицензии и авторство
```

В подключённом приложении используются `.agents/skills/`, `.webcraft/runtime/`, `.webcraft/tools/`, проектный MCP-конфиг, реестр компонентов и `webcraft.config.json`. Временные инструменты и локальные отчёты исключаются из Git через `.webcraft/`. Повторный `init` не заменяет изменившиеся файлы; обновление требует проверки diff и ручного слияния при конфликте.

Версии прямых зависимостей и ревизии upstream закреплены в [upstream.lock.json](upstream.lock.json). Транзитивные npm-зависимости фиксируются при первой сетевой установке в `.webcraft/tools/package-lock.json`; последующие установки используют `npm ci`. Без проверенного lock-файла абсолютная воспроизводимость между новыми средами не гарантируется.

## Статус проекта

WebCraft находится на стадии **v0.1.0 — ранняя интеграционная версия**.

Собственный toolkit прошёл три локальных прогона по 26 тестов. Проверены CLI, режимы, защита от конфликтов, учёт компонентов и контрольные точки. Часть тестов использует имитации внешних процессов.

Полная совместная установка закреплённых инструментов, реальные запросы MCP и реестров, браузерный прогон и архитектурная проверка приложения требуют отдельного интеграционного теста в сетевой среде с Codex и Cargo. Автоматический CI проверяет сам WebCraft, а не качество каждого создаваемого им сайта.

Для запуска локальных тестов в корне **репозитория WebCraft**, а не приложения:

```bash
npm install --ignore-scripts
npm test
```

Все результаты и ограничения описаны в [REVIEW.md](docs/REVIEW.md).

## Документация

| Документ | Содержание |
| --- | --- |
| [ARCHITECTURE.md](docs/ARCHITECTURE.md) | Архитектура и границы ответственности |
| [SKILL.md](skills/webcraft/SKILL.md) | Управляющие правила для Codex |
| [Workflow](skills/webcraft/references/workflow.md) | Этапы разработки и режимы |
| [Component First](skills/webcraft/references/component-first.md) | Работа с исходниками компонентов |
| [Quality Gate](skills/webcraft/references/quality.md) | Правила контроля качества |
| [Tools](skills/webcraft/references/tools.md) | Команды и интеграции |
| [REVIEW.md](docs/REVIEW.md) | Тройная проверка и известные ограничения |
| [PUBLISH.md](docs/PUBLISH.md) | Публикация инструментария через GitHub CLI |

Полный список команд:

```bash
node bin/webcraft.mjs --help
```

## Лицензия и авторство

Оригинальный код WebCraft распространяется по [MIT](LICENSE). Подключаемые проекты, включая Unslop (CC BY 4.0), сохраняют собственные лицензии и авторство. Подробности — в [NOTICE.md](NOTICE.md).

Используйте референсы и компоненты только в рамках соответствующих лицензий и условий источников. Воспроизведение чужих сайтов, использование изображений, шрифтов и исходников требует соответствующих прав. Не публикуйте секреты, приватные исходники и закрытые материалы в открытом репозитории.
