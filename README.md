# callMe

Сервис бронирования встреч: Хост создаёт типы событий и видит предстоящие бронирования, Гость выбирает свободный слот и оставляет контакты. Backend — Elysia на Bun с SQLite, frontend — React, Vite и TanStack Query/Router.

## Публичная ссылка

Приложение опубликовано на Railway (резервная площадка, так как Render MCP без API-ключа недоступен):

**https://callme-production-c2d6b00c.up.railway.app**

Один контейнер обслуживает и frontend, и API на порту из переменной `PORT` (в текущем деплое `PORT=8080`). Хост входит на `/host` по секрету `HOST_SECRET`.

## Docker

Образ собирается из корневого `Dockerfile`: frontend собирается в `node:26-bookworm-slim`, затем `frontend/dist` и backend попадают в образ на `oven/bun:1.4.5-slim`. В production Elysia раздаёт статику frontend и API на одном порту.

```bash
docker build -t callme .
docker run --rm -p 8080:8080 \
  -e PORT=8080 \
  -e HOST_SECRET=replace-with-a-secret-of-at-least-32-chars \
  -e DATABASE_PATH=/data/callme.sqlite \
  -v callme-data:/data \
  callme
```

Приложение слушает `0.0.0.0:$PORT`; если `PORT` не задан, используется `3000`. Если `HOST_SECRET` не задан при запуске контейнера, entrypoint генерирует случайный секрет на время жизни контейнера и пишет предупреждение в лог (в секрете можно войти на `/host` только до перезапуска). Для постоянного деплоя задавайте `HOST_SECRET` явно. Переменные backend:

- `HOST_SECRET` — секрет Хоста, не короче 32 символов; без него backend не запустится, а Docker-образ сгенерирует временный секрет;
- `PORT` — порт HTTP-сервера (по умолчанию `3000`);
- `HOST_TIMEZONE` — IANA-часовой пояс (по умолчанию `UTC`);
- `HOST_WORKING_HOURS` — JSON с рабочими интервалами по дням недели;
- `DATABASE_PATH` — путь к SQLite-файлу (по умолчанию `data/callme.sqlite`, в образе — `/data/callme.sqlite`).

## Деплой

### Render

В репозитории есть `render.yaml`: web-сервис собирается из `Dockerfile`, Render сам передаёт приложению `PORT`, а `HOST_SECRET` генерируется платформой. Для запуска создайте Blueprint из репозитория или сервис типа Web Service с Docker runtime и задайте переменные `HOST_SECRET`, `DATABASE_PATH=/data/callme.sqlite` (при необходимости — `HOST_TIMEZONE`, `HOST_WORKING_HOURS`).

### Railway (используется для публичной ссылки выше)

`railway.json` задаёт сборку из `Dockerfile` и healthcheck `/openapi/json`. Сервис `callme` подключён к ветке `feat/docker-deploy` репозитория `AlexNeva/ai-for-developers-project-386`. В переменных сервиса заданы:

- `HOST_SECRET` — сгенерированный секрет (не хранится в репозитории);
- `PORT=8080` — приложение слушает этот порт, публичный домен Railway направлен на порт `8080`;
- `HOST_TIMEZONE=UTC`;
- `DATABASE_PATH=/data/callme.sqlite`.

При деплое из другой ветки или после слияния в `main` подключите сервис к нужной ветке и направьте домен на фактический `PORT`.

## MCP-сервер хостинга

В проектном `opencode.json` подключены два MCP-сервера хостинга. Секреты в конфигурации не хранятся.

### Render MCP

Render MCP доступен по адресу `https://mcp.render.com/mcp`. В `opencode.json` он настроен с заголовком `Authorization: Bearer {env:RENDER_API_KEY}` — OpenCode подставляет значение из окружения.

Порядок подключения:

1. Создайте API-ключ в Render Dashboard: Account Settings → API Keys (достаточно прав для нужного workspace).
2. Экспортируйте его в окружение, где запущен OpenCode, не записывая в файлы репозитория:
   ```bash
   export RENDER_API_KEY="<ваш Render API key>"
   ```
3. Перезапустите/переоткройте OpenCode при необходимости и проверьте подключение:
   ```bash
   opencode mcp list
   ```
   Сервер `render` должен быть подключён. Если ключ не задан, запросы Render MCP возвращают `unauthorized` — это ожидаемо.

### Railway MCP

Railway MCP подключён через OAuth по адресу `https://mcp.railway.com` — без API-ключа в конфигурации:

```bash
opencode mcp auth railway
opencode mcp list
```

Команда `opencode mcp auth railway` открывает браузер для входа в Railway; токены OAuth хранятся вне репозитория. Также авторизация доступна через `/mcps` в интерфейсе OpenCode.

## Ограничения хранения данных

Данные (типы событий и бронирования) хранятся в локальном SQLite-файле по пути `DATABASE_PATH` — в контейнере это `/data/callme.sqlite`.

- Файловая система контейнера **непостоянна**: без подключённого тома/диска данные теряются при передеплое, перезапуске или замене инстанса. В частности, на бесплатном Render без persistent disk и на Railway без volume история бронирований не сохраняется между деплоями; в текущем деплое Railway том не подключён, поэтому после передеплоя данные сбрасываются.
- Для сохранения данных подключите volume/disk и смонтируйте его в `/data` (Render — платный persistent disk, Railway — volume с `mountPath: /data`), либо переведите хранилище на внешнюю БД.
- SQLite рассчитан на один инстанс приложения: горизонтальное масштабирование и несколько реплик не имеют общей БД и могут конфликтовать.
- Резервное копирование, ретеншн персональных данных Гостей и миграция на управляемую БД в рамках MVP не настроены.

## Агент в GitHub Actions

Воркфлоу `.github/workflows/opencode.yml` запускает OpenCode CLI (`@opencode/cli@2.5.1`) как кодового агента репозитория: агент читает обсуждение issue или PR, отвечает комментарием, а по задаче может создать ветку и pull request.

- **События:** `issue_comment` и `pull_request_review_comment` (`types: [created]`) — повторный вызов после редактирования комментария исключён.
- **Команды вызова:** `/opencode` или `/oc` в тексте комментария (например, `/oc explain this issue`). Работают только от доверенных участников (OWNER/COLLABORATOR/MEMBER), комментарии ботов игнорируются.
- **Модель:** `opencode/kimi-k3` (флаг `--model` в шаге `Run OpenCode`). Ключ провайдера хранится в секрете `OPENCODE_API_KEY`.
- **Права:** задание получает `contents: read`, `issues: write`, `pull-requests: write` и `actions: read`. Комментарии и issue агент публикует через `GITHUB_TOKEN` (события от него не запускают новые воркфлоу); ветки и PR — через fine-grained токен из секрета `AGENT_GITHUB_TOKEN` с правами только на Contents и Pull requests, поэтому на PR агента запускаются CI и авторевью.
- **Бюджет попыток:** не более 3 вызовов модели на issue/PR. Счётчик — история запусков воркфлоу (шаг `Check attempt budget` суммирует `run_attempt` по запускам с `run-name` данного PR, включая отменённые и упавшие по таймауту; повторные запуски одного run тоже считаются). При исчерпании публикуется комментарий `limit_exhausted` с последним SHA PR и ссылкой на логи, а модель не вызывается. История защищена от подделки: ни `GITHUB_TOKEN` задания (только `actions: read`), ни `AGENT_GITHUB_TOKEN` не имеют `actions: write`, поэтому удалить или переписать запуски и сбросить счётчик агент не может.
- **Отчёт о сбое:** отдельное задание `report-failure` без модели (условие — эквивалент `failure() || cancelled()` для джобы-зависимости) комментирует причину неудачи: `timeout` (лимит задания 12 минут или внутренний `timeout 420s` шага модели, коды 124/137), `infra` (сбой до вызова модели) или `agent_failed` (ненулевой код выхода модели).
- **Ограничения:** у задания `timeout-minutes: 12`, `concurrency` ограничивает параллельные запуски по номеру issue/PR; интерактивные вопросы агента запрещены (`OPENCODE_CONFIG_CONTENT`), файловые инструменты ограничены репозиторием правилом `external_directory` в `opencode.json` (разрешён `~/.agents/skills/*`).
- **Скиллы:** на раннере ставятся скиллы первого проекта (`npx skills add mattpocock/skills --global`) в `~/.agents/skills`; проектные скиллы лежат в `.agents/skills` — среди них `tdd`, `code-review`, `diagnosing-bugs`, `research`, `pr`, `report`, `domain-modeling`, `triage`, `wayfinder` и другие. Настройки трекера и доменной документации — в `docs/agents/`.
- **Трекер задач:** issues и спеки живут в GitHub Issues этого репозитория (`AlexNeva/ai-for-developers-project-387`); все операции агент выполняет через `gh` CLI — создание и чтение issue, комментарии, метки, подзадачи (sub-issues) и блокировки (см. `docs/agents/issue-tracker.md`).
- **Метки триажа:** `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix` — соответствие каноническим ролям скиллов задано в `docs/agents/triage-labels.md`.
- **Доменная документация:** перед работой агент читает `GLOSSARY.md` в корне и ADR из `docs/adr/`, называет концепции терминами глоссария и явно помечает противоречия существующим ADR (см. `docs/agents/domain.md`).
- **Проверки:** перед пушем агент прогоняет `mise run check` (OpenAPI freshness, линтеры, типы, тесты и smoke backend) — ту же команду выполняют CI (`.github/workflows/check.yml`) и hk-хук pre-push.
- **Результаты:** ответ агента появляется комментарием в том же issue/PR, история прогонов — во вкладке **Actions** репозитория (воркфлоу `opencode`).

### Автотриаж новых issue

Воркфлоу `.github/workflows/opencode-triage.yml` автоматически делает предварительный разбор новых обращений по скиллу `triage`: проверяет существующее поведение приложения, ищет связанные issue, рекомендует категорию и следующий шаг, а при недостатке данных оставляет конкретные вопросы. Код, файлы репозитория, спецификации и тикеты он не меняет и не создаёт.

- **Событие и авторы:** запуск на `issues.opened` только для логинов из repository variable `AGENT_USERS` (JSON-массив, например `["AlexNeva"]`); без переменной воркфлоу никого не пропускает.
- **Готовые задачи:** issue с меткой `ready-for-agent` пропускаются, поэтому спецификации и тикеты от `to-spec`/`to-tickets` повторно не разбираются. Публикации через `GITHUB_TOKEN` дополнительно не запускают новые воркфлоу на уровне GitHub.
- **Результат:** один комментарий с обязательным AI-дисклеймером, категория `bug`/`enhancement` и состояние `needs-info` при открытых вопросах либо `needs-triage` для дальнейшей проверки человеком.
- **Модель и доступ:** `opencode/deepseek-v4.1-flash`, ключ из `OPENCODE_API_KEY`, `GH_TOKEN` из `GITHUB_TOKEN`; права задания — `contents: read` и `issues: write`.
- **Ограничения:** тайм-аут задания 10 минут, шага агента 7 минут; `concurrency` ограничивает параллельные запуски по номеру issue, интерактивные вопросы агента запрещены.

## Разработка

Проект использует `mise` (см. `mise.toml`):

```bash
mise trust && mise install
mise run check       # OpenAPI freshness, линтеры, типы, тесты и smoke backend
mise run api:gen     # перегенерировать OpenAPI-клиент после изменения API
mise daemons start   # backend :3000 и frontend :5173 для локальной разработки
```
