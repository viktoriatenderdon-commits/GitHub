const state = {
  templates: [],
  selectedTemplateId: null,
};

const authStatus = document.getElementById("auth-status");
const globalMessage = document.getElementById("global-message");
const templatesList = document.getElementById("templates-list");
const templateEditor = document.getElementById("template-editor");
const editorTemplateName = document.getElementById("editor-template-name");
const mappingTableBody = document.getElementById("mapping-table-body");
const generateTemplateSelect = document.getElementById("generate-template-id");
const crmPreview = document.getElementById("crm-preview");
const documentsList = document.getElementById("documents-list");

function notify(message, isError = false) {
  globalMessage.textContent = message;
  globalMessage.style.color = isError ? "#dc2626" : "#0f766e";
}

async function apiRequest(url, options = {}) {
  const response = await fetch(url, options);
  const data = await response.json();
  if (!response.ok || data.success === false) {
    throw new Error(data.message || data.error || `Ошибка запроса ${response.status}`);
  }
  return data;
}

function selectedTemplate() {
  return state.templates.find((template) => template.id === state.selectedTemplateId);
}

function renderTemplates() {
  templatesList.innerHTML = "";
  generateTemplateSelect.innerHTML = "";

  if (!state.templates.length) {
    templatesList.innerHTML = "<p>Пока нет шаблонов. Загрузите первый шаблон выше.</p>";
    return;
  }

  state.templates.forEach((template) => {
    const wrapper = document.createElement("article");
    wrapper.className = "item";
    wrapper.innerHTML = `
      <strong>${template.name}</strong>
      <div>Файл: ${template.filename}</div>
      <div>Тип: .${template.extension} | полей: ${template.placeholders?.length || 0}</div>
      <div class="row">
        <button data-template-id="${template.id}" data-action="edit">Настроить поля</button>
        <button data-template-id="${template.id}" data-action="download" class="secondary">Скачать шаблон</button>
      </div>
    `;
    templatesList.appendChild(wrapper);

    const option = document.createElement("option");
    option.value = template.id;
    option.textContent = template.name;
    generateTemplateSelect.appendChild(option);
  });
}

function renderMappingsEditor() {
  const template = selectedTemplate();
  if (!template) {
    templateEditor.classList.add("hidden");
    return;
  }

  templateEditor.classList.remove("hidden");
  editorTemplateName.textContent = `Шаблон: ${template.name}`;
  mappingTableBody.innerHTML = "";

  const mappings = template.mappings?.length
    ? template.mappings
    : (template.placeholders || []).map((field) => ({
        templateField: field,
        mode: "auto",
        sourcePath: `deal.${field}`,
        defaultValue: "",
      }));

  mappings.forEach((mapping, index) => {
    const row = document.createElement("tr");
    row.innerHTML = `
      <td>
        <input type="text" value="${mapping.templateField || ""}" data-index="${index}" data-prop="templateField" />
      </td>
      <td>
        <select data-index="${index}" data-prop="mode">
          <option value="auto" ${mapping.mode === "auto" ? "selected" : ""}>auto</option>
          <option value="manual" ${mapping.mode === "manual" ? "selected" : ""}>manual</option>
        </select>
      </td>
      <td>
        <input
          type="text"
          value="${mapping.sourcePath || ""}"
          placeholder="deal.title / company.title / client.name"
          data-index="${index}"
          data-prop="sourcePath"
        />
      </td>
      <td>
        <input type="text" value="${mapping.defaultValue || ""}" data-index="${index}" data-prop="defaultValue" />
      </td>
    `;
    mappingTableBody.appendChild(row);
  });
}

async function loadTemplates() {
  const payload = await apiRequest("/api/templates");
  state.templates = payload.data || [];

  if (state.templates.length && !state.selectedTemplateId) {
    state.selectedTemplateId = state.templates[0].id;
  }
  if (!state.templates.some((template) => template.id === state.selectedTemplateId)) {
    state.selectedTemplateId = state.templates[0]?.id || null;
  }

  renderTemplates();
  renderMappingsEditor();
}

async function loadDocuments() {
  const payload = await apiRequest("/api/documents");
  const docs = payload.data || [];
  documentsList.innerHTML = "";
  if (!docs.length) {
    documentsList.innerHTML = "<p>Документы еще не генерировались.</p>";
    return;
  }

  docs.forEach((doc) => {
    const item = document.createElement("article");
    item.className = "item";
    item.innerHTML = `
      <strong>${doc.templateName}</strong>
      <div>Создан: ${new Date(doc.createdAt).toLocaleString("ru-RU")}</div>
      <a href="/api/documents/${doc.id}/download" target="_blank" rel="noopener noreferrer">Скачать результат</a>
    `;
    documentsList.appendChild(item);
  });
}

async function refreshAuthState() {
  try {
    const me = await apiRequest("/api/me");
    const userId = me.data.currentUser?.bitrixUserId || "неизвестно";
    authStatus.textContent = `Авторизован пользователь Bitrix24: ${userId}, портал: ${me.data.portal}`;
    await Promise.all([loadTemplates(), loadDocuments()]);
  } catch {
    authStatus.textContent = "Сессия не найдена. Нажмите кнопку авторизации.";
    templatesList.innerHTML = "<p>После авторизации здесь появятся шаблоны.</p>";
    documentsList.innerHTML = "<p>После авторизации здесь появится история генераций.</p>";
  }
}

templatesList.addEventListener("click", (event) => {
  const button = event.target.closest("button[data-template-id]");
  if (!button) return;
  const templateId = button.dataset.templateId;
  const action = button.dataset.action;

  if (action === "edit") {
    state.selectedTemplateId = templateId;
    renderMappingsEditor();
    return;
  }

  if (action === "download") {
    window.open(`/api/templates/${templateId}/download`, "_blank");
  }
});

document.getElementById("oauth-login-btn").addEventListener("click", async () => {
  try {
    const payload = await apiRequest("/api/auth/url");
    window.location.href = payload.data.authorizeUrl;
  } catch (error) {
    notify(error.message, true);
  }
});

document.getElementById("logout-btn").addEventListener("click", async () => {
  await apiRequest("/api/logout", { method: "POST" });
  notify("Сессия очищена.");
  await refreshAuthState();
});

document.getElementById("upload-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const formData = new FormData(event.target);

  try {
    await apiRequest("/api/templates/upload", {
      method: "POST",
      body: formData,
    });
    notify("Шаблон загружен.");
    event.target.reset();
    await loadTemplates();
  } catch (error) {
    notify(error.message, true);
  }
});

document.getElementById("save-mappings-btn").addEventListener("click", async () => {
  const template = selectedTemplate();
  if (!template) {
    notify("Сначала выберите шаблон.", true);
    return;
  }

  const rows = [...mappingTableBody.querySelectorAll("tr")];
  const mappings = rows.map((row) => {
    const controls = [...row.querySelectorAll("input, select")];
    const item = {};
    controls.forEach((control) => {
      item[control.dataset.prop] = control.value.trim();
    });
    return item;
  });

  try {
    await apiRequest(`/api/templates/${template.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mappings }),
    });
    notify("Настройки полей сохранены.");
    await loadTemplates();
  } catch (error) {
    notify(error.message, true);
  }
});

document.getElementById("context-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const formData = new FormData(event.target);
  const body = Object.fromEntries(formData.entries());

  try {
    const payload = await apiRequest("/api/crm/context", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    crmPreview.textContent = JSON.stringify(payload.data.flattened, null, 2);
  } catch (error) {
    notify(error.message, true);
  }
});

document.getElementById("generate-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const formData = new FormData(event.target);
  const body = Object.fromEntries(formData.entries());

  try {
    await apiRequest("/api/documents/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    notify("Документ создан.");
    await loadDocuments();
  } catch (error) {
    notify(error.message, true);
  }
});

refreshAuthState().catch((error) => notify(error.message, true));
