const express = require('express');
const router = express.Router();
const { optionalAuth } = require('../middleware/auth');
const {
  getDealFields,
  getContactFields,
  getCompanyFields,
  searchDeals,
  searchContacts,
  searchCompanies,
  getEntityData
} = require('../services/vibeCodeApi');

// Field labels in Russian for common Bitrix24 fields
const FIELD_LABELS = {
  deal: {
    ID: 'ID сделки',
    TITLE: 'Название сделки',
    OPPORTUNITY: 'Сумма',
    CURRENCY_ID: 'Валюта',
    STAGE_ID: 'Стадия',
    STAGE_SEMANTIC_ID: 'Семантика стадии',
    IS_NEW: 'Новая сделка',
    PROBABILITY: 'Вероятность',
    COMMENTS: 'Комментарий',
    LEAD_ID: 'ID лида',
    TYPE_ID: 'Тип',
    ASSIGNED_BY_ID: 'ID ответственного',
    ASSIGNED_BY_NAME: 'Ответственный',
    BEGINDATE: 'Дата начала',
    CLOSEDATE: 'Дата завершения',
    CLOSED: 'Закрыта',
    COMPANY_ID: 'ID компании',
    CONTACT_ID: 'ID контакта',
    CREATED_BY_ID: 'Создал ID',
    DATE_CREATE: 'Дата создания',
    DATE_MODIFY: 'Дата изменения',
    MODIFY_BY_ID: 'Изменил ID',
    SOURCE_ID: 'Источник',
    SOURCE_DESCRIPTION: 'Описание источника',
    CATEGORY_ID: 'Воронка',
    IS_RETURN_CUSTOMER: 'Повторный клиент',
    CONTACT_IDS: 'Контакты'
  },
  contact: {
    ID: 'ID',
    NAME: 'Имя',
    LAST_NAME: 'Фамилия',
    SECOND_NAME: 'Отчество',
    FULL_NAME: 'Полное имя',
    POST: 'Должность',
    ADDRESS: 'Адрес',
    ADDRESS_CITY: 'Город',
    ADDRESS_REGION: 'Регион',
    ADDRESS_PROVINCE: 'Область',
    ADDRESS_POSTAL_CODE: 'Индекс',
    ADDRESS_COUNTRY: 'Страна',
    PHONE: 'Телефон',
    EMAIL: 'Email',
    WEB: 'Сайт',
    COMPANY_ID: 'Компания',
    COMPANY_TITLE: 'Название компании',
    ASSIGNED_BY_ID: 'Ответственный',
    BIRTHDATE: 'Дата рождения',
    DATE_CREATE: 'Дата создания',
    COMMENTS: 'Примечание',
    SOURCE_ID: 'Источник'
  },
  company: {
    ID: 'ID',
    TITLE: 'Название',
    COMPANY_TYPE: 'Тип компании',
    INDUSTRY: 'Отрасль',
    REVENUE: 'Выручка',
    CURRENCY_ID: 'Валюта',
    EMPLOYEES: 'Сотрудников',
    ADDRESS: 'Адрес',
    ADDRESS_CITY: 'Город',
    ADDRESS_REGION: 'Регион',
    ADDRESS_PROVINCE: 'Область',
    ADDRESS_POSTAL_CODE: 'Индекс',
    ADDRESS_COUNTRY: 'Страна',
    PHONE: 'Телефон',
    EMAIL: 'Email',
    WEB: 'Сайт',
    ASSIGNED_BY_ID: 'Ответственный',
    DATE_CREATE: 'Дата создания',
    COMMENTS: 'Примечание',
    INN: 'ИНН',
    KPP: 'КПП',
    OGRN: 'ОГРН',
    BANKING_DETAILS: 'Банковские реквизиты'
  }
};

// GET /api/crm/fields/:entityType - get CRM field list
router.get('/fields/:entityType', optionalAuth, async (req, res) => {
  const { entityType } = req.params;

  if (!['deal', 'contact', 'company'].includes(entityType)) {
    return res.status(400).json({ error: 'entityType must be deal, contact, or company' });
  }

  try {
    let rawFields = {};
    if (req.sessionToken) {
      if (entityType === 'deal') rawFields = await getDealFields(req.sessionToken);
      else if (entityType === 'contact') rawFields = await getContactFields(req.sessionToken);
      else if (entityType === 'company') rawFields = await getCompanyFields(req.sessionToken);
    }

    // Build field list with labels
    const standardLabels = FIELD_LABELS[entityType] || {};
    const fields = [];

    // Add standard fields first
    for (const [key, label] of Object.entries(standardLabels)) {
      fields.push({ id: key, label, isCustom: false, type: rawFields[key]?.type || 'string' });
    }

    // Add custom fields from API (UF_ prefix)
    for (const [key, fieldDef] of Object.entries(rawFields)) {
      if (key.startsWith('UF_') || (!standardLabels[key] && !key.startsWith('~'))) {
        if (!standardLabels[key]) {
          fields.push({
            id: key,
            label: fieldDef.title || fieldDef.formLabel || key,
            isCustom: key.startsWith('UF_'),
            type: fieldDef.type || 'string'
          });
        }
      }
    }

    res.json({ success: true, data: fields });
  } catch (err) {
    // If API call fails, return standard fields only
    const standardLabels = FIELD_LABELS[entityType] || {};
    const fields = Object.entries(standardLabels).map(([key, label]) => ({
      id: key,
      label,
      isCustom: false,
      type: 'string'
    }));
    res.json({ success: true, data: fields, warning: 'Не удалось получить поля из Битрикс24, показаны стандартные поля' });
  }
});

// GET /api/crm/search/:entityType - search entities
router.get('/search/:entityType', optionalAuth, async (req, res) => {
  const { entityType } = req.params;
  const { q = '' } = req.query;

  if (!['deal', 'contact', 'company'].includes(entityType)) {
    return res.status(400).json({ error: 'entityType must be deal, contact, or company' });
  }

  if (!req.sessionToken) {
    return res.json({ success: true, data: [], warning: 'Нет авторизации Битрикс24' });
  }

  try {
    let results = [];
    if (entityType === 'deal') {
      const deals = await searchDeals(q, req.sessionToken);
      results = deals.map(d => ({
        id: d.ID,
        title: d.TITLE || `Сделка #${d.ID}`,
        subtitle: d.OPPORTUNITY ? `${d.OPPORTUNITY} ${d.CURRENCY_ID || ''}` : ''
      }));
    } else if (entityType === 'contact') {
      const contacts = await searchContacts(q, req.sessionToken);
      results = contacts.map(c => ({
        id: c.ID,
        title: [c.LAST_NAME, c.NAME, c.SECOND_NAME].filter(Boolean).join(' ') || `Контакт #${c.ID}`,
        subtitle: (c.PHONE && c.PHONE[0]?.VALUE) || (c.EMAIL && c.EMAIL[0]?.VALUE) || ''
      }));
    } else if (entityType === 'company') {
      const companies = await searchCompanies(q, req.sessionToken);
      results = companies.map(c => ({
        id: c.ID,
        title: c.TITLE || `Компания #${c.ID}`,
        subtitle: (c.PHONE && c.PHONE[0]?.VALUE) || ''
      }));
    }

    res.json({ success: true, data: results });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/crm/entity/:entityType/:id - get entity details
router.get('/entity/:entityType/:id', optionalAuth, async (req, res) => {
  const { entityType, id } = req.params;

  if (!['deal', 'contact', 'company'].includes(entityType)) {
    return res.status(400).json({ error: 'entityType must be deal, contact, or company' });
  }

  if (!req.sessionToken) {
    return res.status(401).json({ error: 'Нет авторизации Битрикс24' });
  }

  try {
    const data = await getEntityData(entityType, id, req.sessionToken);
    res.json({ success: true, data });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
