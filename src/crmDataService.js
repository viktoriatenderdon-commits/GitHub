const { fetchEntityById, fetchEntityList } = require("./vibecodeClient");

function flattenObject(input, prefix = "", target = {}) {
  if (input === null || input === undefined) {
    return target;
  }

  if (Array.isArray(input)) {
    target[prefix] = input.join(", ");
    return target;
  }

  if (typeof input !== "object") {
    target[prefix] = input;
    return target;
  }

  Object.entries(input).forEach(([key, value]) => {
    const path = prefix ? `${prefix}.${key}` : key;
    if (value && typeof value === "object" && !Array.isArray(value)) {
      flattenObject(value, path, target);
      return;
    }
    target[path] = Array.isArray(value) ? value.join(", ") : value;
  });

  return target;
}

function pick(...values) {
  return values.find((value) => value !== undefined && value !== null && value !== "");
}

function extractRelatedIds(deal = {}) {
  return {
    companyId: pick(deal.companyId, deal.COMPANY_ID),
    contactId: pick(deal.contactId, deal.CONTACT_ID),
  };
}

async function buildCrmContext({ sessionToken, dealId, companyId, contactId }) {
  const context = {};

  let deal = null;
  if (dealId) {
    deal = await fetchEntityById({ entityType: "deal", entityId: dealId, sessionToken });
    context.deal = deal;
  }

  const related = extractRelatedIds(deal || {});
  const finalCompanyId = pick(companyId, related.companyId);
  const finalContactId = pick(contactId, related.contactId);

  if (finalCompanyId) {
    context.company = await fetchEntityById({
      entityType: "company",
      entityId: finalCompanyId,
      sessionToken,
    });
  }

  if (finalContactId) {
    context.client = await fetchEntityById({
      entityType: "contact",
      entityId: finalContactId,
      sessionToken,
    });
  }

  const flattened = {};
  Object.entries(context).forEach(([entityType, payload]) => {
    const flat = flattenObject(payload);
    Object.entries(flat).forEach(([key, value]) => {
      flattened[`${entityType}.${key}`] = value;
    });
  });

  return {
    entities: context,
    flattened,
  };
}

function resolveTemplateValues({ templateMappings = [], crmContext = {}, manualValues = {} }) {
  const result = {};

  templateMappings.forEach((mapping) => {
    const fieldKey = mapping.templateField;
    if (!fieldKey) return;

    if (mapping.mode === "manual") {
      result[fieldKey] = manualValues[fieldKey] ?? mapping.defaultValue ?? "";
      return;
    }

    const sourcePath = mapping.sourcePath || "";
    const crmValue = crmContext[sourcePath];
    result[fieldKey] = crmValue ?? mapping.defaultValue ?? "";
  });

  return result;
}

async function loadEntityPreview({ sessionToken, entityType, limit }) {
  const data = await fetchEntityList({
    entityType,
    sessionToken,
    limit,
    select: ["id", "title", "name", "lastName", "companyTitle", "opportunity"],
  });

  return Array.isArray(data) ? data : [];
}

module.exports = {
  buildCrmContext,
  resolveTemplateValues,
  loadEntityPreview,
};
