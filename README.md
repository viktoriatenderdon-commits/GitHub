# Конструктор документов для Битрикс24

Приложение для создания и заполнения документов (DOCX, XLSX, PDF) из шаблонов с привязкой к CRM-карточкам Битрикс24.

## Возможности

- **Загрузка шаблонов**: DOCX, XLSX, PDF, DOC форматы
- **Автоматическое обнаружение плейсхолдеров**: `{ИМЯ_ПОЛЯ}` в документах
- **Привязка полей**: маппинг плейсхолдеров к полям сделок, контактов, компаний
- **Генерация документов**: автоматическая подстановка данных из CRM
- **Ручные значения**: ввод значений вручную при генерации
- **История документов**: список всех сгенерированных файлов
- **Интеграция с Битрикс24**: вкладки в карточках сделок/контактов/компаний

## Структура проекта

```
├── server/          # Express.js backend
│   ├── index.js     # Точка входа
│   └── src/
│       ├── routes/  # API эндпоинты
│       ├── services/ # Бизнес-логика
│       ├── middleware/ # Авторизация
│       └── db/      # SQLite база данных
├── client/          # React frontend (Vite)
│   └── src/
│       ├── pages/   # Страницы
│       ├── components/ # Компоненты
│       └── api/     # API клиент
├── deploy.py        # Скрипт деплоя
└── start.sh         # Скрипт запуска
```

## Деплой на VibeCode

### Вариант 1: Скрипт деплоя (рекомендуется)

Используйте скрипт `deploy.py` с личным API-ключом VibeCode (`vibe_live_*`):

```bash
python3 deploy.py --key vibe_live_ВАШИЙ_КЛЮЧ
```

Получить личный ключ: https://vibecode.bitrix24.tech/settings/keys

### Вариант 2: Ручной деплой через VibeCode Web UI

1. Откройте https://vibecode.bitrix24.tech
2. Перейдите в раздел «Серверы» → «Создать сервер»
3. Выберите план `bc-small`, регион `ru-central1-b`, рантайм `Node.js 20`
4. В настройках деплоя укажите:
   - **Source version**: `v6` (предзагруженные исходники)
   - **Install**: `cd server && npm install --production && cd ../client && npm install && npm run build`
   - **Start**: `node server/index.js`
   - **Port**: `3000`
   - **Переменные окружения**: `NODE_ENV=production`, `VIBE_API_KEY=vibe_app_local_6a2fa6d7ac64d5_...`

### После деплоя

После запуска откройте приложение и нажмите «Привязать автоматически» для интеграции с Битрикс24.

## Разработка локально

```bash
# Установить зависимости
npm run install:all

# Запустить в режиме разработки
ALLOW_NO_AUTH=true npm run dev

# Сборка клиента
npm run build
```

## API

| Метод | Путь | Описание |
|-------|------|----------|
| GET | /api/templates | Список шаблонов |
| POST | /api/templates/upload | Загрузка шаблона |
| GET | /api/templates/:id | Детали шаблона |
| PATCH | /api/templates/:id | Обновление шаблона |
| DELETE | /api/templates/:id | Удаление шаблона |
| GET | /api/fields/:templateId | Поля шаблона |
| POST | /api/fields/:templateId | Создание поля |
| PATCH | /api/fields/:templateId/:fieldId | Обновление поля |
| POST | /api/fields/:templateId/bulk-update | Массовое обновление |
| GET | /api/crm/fields/:entityType | Поля CRM |
| GET | /api/crm/search/:entityType | Поиск в CRM |
| POST | /api/documents/generate | Генерация документа |
| POST | /api/documents/preview | Предпросмотр значений |
| GET | /api/documents | История документов |
| GET | /api/setup/status | Статус настройки |
| POST | /api/setup/bind-placements | Привязка к Битрикс24 |

## Использование плейсхолдеров

В шаблоне используйте синтаксис `{ИМЯ}`:

- `{TITLE}` — Название сделки
- `{OPPORTUNITY}` — Сумма сделки
- `{CLIENT_NAME}` — Имя контакта
- `{COMPANY_NAME}` — Название компании
- `{DATE}` — Можно настроить вручную

Маппинг задаётся во вкладке «Поля» шаблона.
