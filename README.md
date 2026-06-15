# Б24 Документы — Конструктор документов для Bitrix24

Веб-приложение-конструктор для Битрикс24:

- загрузка пользовательских шаблонов в форматах **DOC, DOCX, XLS, XLSX, PDF**;
- редактирование настроек шаблона внутри приложения (карта полей и источников);
- ручной и автоматический вывод полей из карточек **сделки, компании, клиента (контакта)**;
- генерация документов по данным CRM;
- авторизация пользователей через OAuth (ключ `vibe_app_*`) и поддержка `X-Vibe-Authorization` для встроенного запуска в Bitrix24 placement.

## Стек

- Node.js + Express
- Multer (загрузка файлов)
- Mammoth / XLSX / pdf-parse (анализ шаблонов)
- Docxtemplater (генерация DOCX)
- JWT Cookie session
- Vanilla JS frontend

## Быстрый старт

```bash
npm install
cp .env.example .env
npm run dev
```

Приложение стартует на `http://localhost:3000`.

## Переменные окружения

См. `.env.example`:

- `VIBECODE_APP_KEY` — OAuth app key формата `vibe_app_*`
- `APP_BASE_URL` — внешний URL приложения
- `SESSION_SECRET` — секрет подписи cookie
- `OAUTH_CALLBACK_PATH` — callback маршрут

## Использование шаблонов

1. Загрузите шаблон (`doc/docx/xls/xlsx/pdf`).
2. Добавьте в шаблон плейсхолдеры в формате:
   - `{{deal.title}}`
   - `{{company.title}}`
   - `{{client.name}}`
3. В блоке «Шаблоны и настройка полей» настройте:
   - `mode=auto` — значение берется из `sourcePath`;
   - `mode=manual` — значение задается вручную через `defaultValue`.

> Примечание: автоматическая финальная генерация как Office-файл реализована для `DOCX/XLS/XLSX`.
> Для `DOC/PDF` сохраняется JSON-результат с подставленными значениями (для ручного финального редактирования в интерфейсе/редакторе организации).

## Интеграция в Bitrix24 (placement)

1. Разверните приложение на сервере (VibeCode infra, порт **3000**).
2. Обновите приложение (ID из `/v1/me` → `data.app.id`), задав `appUrl` на ваш домен `https://app-xxx.vibecode.bitrix24.tech`.
3. Привяжите placement-ы через Vibe API:
   - `CRM_DEAL_DETAIL_TAB`
   - `CRM_COMPANY_DETAIL_TAB`
   - `CRM_CONTACT_DETAIL_TAB`
4. Опубликуйте приложение для портала.

При запуске через placement Gateway автоматически прокинет `X-Vibe-Authorization`, и сервер создаст пользовательскую сессию без ручного ввода токена.

## Минимальный deploy flow на VibeCode

Для полного deploy через API требуется:

- `X-Api-Key: vibe_app_*`
- `Authorization: Bearer vibe_session_*` (получается OAuth flow)
- созданный BlackHole server (`/v1/infra/servers`)

Далее используйте:

- `POST /v1/infra/servers/:id/deploy`
- `PATCH /v1/apps/:id` (указать `appUrl`)
- `POST /v1/placements/bind`
- `POST /v1/apps/:id/publish` или `POST /v1/apps/:id/deployments` (в зависимости от целевого сценария портала/маркетплейса)

## Структура проекта

```text
src/
  server.js              # REST API + OAuth + session + frontend hosting
  vibecodeClient.js      # Обертка над VibeCode API
  crmDataService.js      # Получение/нормализация данных deal/company/client
  templateEngine.js      # Парсинг плейсхолдеров + генерация файлов
  storage.js             # JSON-хранилище шаблонов и генераций
public/
  index.html
  app.js
  styles.css
```
