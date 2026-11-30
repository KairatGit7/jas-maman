"use strict";

const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];
const viewNames = ["login", "register", "recover", "reset"];
const statusNames = { submitted: "Қаралуда", approved: "Мақұлданды", rejected: "Қабылданбады" };
const notice = $("#notice");
let member;
let resetToken = new URLSearchParams(location.hash.slice(1)).get("reset");
if (resetToken) history.replaceState(null, "", location.pathname);

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function notify(message, error = false) {
  notice.textContent = message;
  notice.classList.toggle("error", error);
  notice.hidden = !message;
  if (message) notice.scrollIntoView({ block: "nearest" });
}

async function api(path, { method = "GET", payload } = {}) {
  const headers = { "X-Zhas-Request": "1" };
  let body = payload;
  if (payload && !(payload instanceof FormData)) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(payload);
  }
  const response = await fetch("/api" + path, { method, headers, body });
  if (response.status === 204) return;
  const data = await response.json();
  if (!response.ok) {
    const message = typeof data.detail === "string" ? data.detail : "Енгізілген деректерді тексеріңіз";
    throw Object.assign(new Error(message), { status: response.status });
  }
  return data;
}

async function perform(button, action) {
  if (button) button.disabled = true;
  notify("");
  try {
    await action();
  } catch (error) {
    notify(error.message || "Сұрауды орындау мүмкін болмады", true);
  } finally {
    if (button) button.disabled = false;
  }
}

function bind(form, action) {
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const values = new FormData(form);
    perform(event.submitter, () => action(Object.fromEntries(values), values));
  });
}

function validateNewPassword(password) {
  const length = [...password].length;
  if (!password.trim() || length < 6 || length > 128) {
    throw new Error("6–128 таңба енгізіңіз. Құпиясөз тек бос орындардан тұрмауы керек.");
  }
}

function guestView(view) {
  $("#guest").hidden = false;
  $("#account").hidden = true;
  $("#logout").hidden = true;
  $("#guest-nav").hidden = !["login", "register"].includes(view);
  for (const name of viewNames) $("#" + name + "-form").hidden = view !== name;
  for (const tab of $$("#guest-nav button")) tab.setAttribute("aria-pressed", tab.dataset.view === view);
}

async function account() {
  member = await api("/me");
  $("#guest").hidden = true;
  $("#account").hidden = false;
  try {
    if (localStorage.getItem("jas-maman:language") === "ru") {
      $("[data-portal-home] span").textContent = "Главная";
      $("[data-portal-home]").lang = "ru";
    }
  } catch { /* Use the cabinet's default language when storage is unavailable. */ }
  $("#logout").hidden = false;
  $("#identity").textContent = member.full_name + " · " + member.email;
  for (const tab of $$('[data-section="admin"], [data-section="audit"]')) tab.hidden = member.role !== "admin";
  $("#service-tab").hidden = location.pathname !== "/cabinet" || member.role !== "applicant";
  await section("applications");
}

async function section(name) {
  for (const tab of $$("[data-section]")) {
    const active = tab.dataset.section === name;
    tab.setAttribute("aria-pressed", active);
    $("#" + tab.dataset.section + "-section").hidden = !active;
  }
  if (name === "profile") {
    for (const input of $("#profile-form").elements) {
      if (input.name) input.value = member[input.name] ?? "";
    }
  } else if (name !== "services") {
    await refresh(name);
  }
}

function decisionForm(handler) {
  const form = element("form");
  const choiceLabel = element("label", "Шешім");
  const choice = element("select");
  choice.name = "decision";
  for (const value of ["approved", "rejected"]) {
    const option = element("option", value === "approved" ? "Мақұлдау" : "Қабылдамау");
    option.value = value;
    choice.append(option);
  }
  choiceLabel.append(choice);
  const noteLabel = element("label", "Шешімнің түсіндірмесі");
  const note = element("textarea");
  Object.assign(note, { name: "note", rows: 2, maxLength: 500, required: true });
  noteLabel.append(note);
  form.append(choiceLabel, noteLabel, element("button", "Шешімді сақтау"));
  bind(form, handler);
  return form;
}

function documentPanel(item, administrator) {
  const panel = element("details");
  panel.append(element("summary", "Құжаттар"));
  const list = element("div");
  panel.append(list);
  async function loadDocuments() {
    const rows = await api("/applications/" + item.id + "/documents");
    list.replaceChildren();
    if (!rows.length) list.append(element("p", "Құжат жүктелмеген.", "empty muted"));
    for (const doc of rows) {
      const row = element("div", undefined, "document");
      const link = element("a", doc.original_name);
      link.href = "/api/documents/" + doc.id + "/download";
      row.append(link, element("p", statusNames[doc.decision || "submitted"], "muted"));
      if (doc.note) row.append(element("p", doc.note));
      if (!doc.decision && administrator && item.status === "submitted") {
        row.append(decisionForm(async (payload) => {
          await api("/admin/documents/" + doc.id + "/review", { method: "POST", payload });
          await loadDocuments();
          notify("Құжат бойынша шешім сақталды.");
        }));
      }
      list.append(row);
    }
  }

  panel.addEventListener("toggle", () => {
    if (panel.open) perform(null, loadDocuments);
  });
  if (!administrator && item.status === "submitted") {
    const form = element("form");
    const label = element("label", "Құжат файлы");
    const hint = element("small", "PDF, PNG немесе JPEG · 10 МБ дейін");
    const input = element("input");
    Object.assign(input, { type: "file", name: "file", accept: ".pdf,.png,.jpg,.jpeg", required: true });
    label.append(hint, input);
    form.append(label, element("button", "Жүктеу"));
    bind(form, async (_, payload) => {
      await api("/applications/" + item.id + "/documents", { method: "POST", payload });
      form.reset();
      await loadDocuments();
      notify("Құжат жүктелді.");
    });
    panel.append(form);
  }
  return panel;
}

function applicationCard(item, administrator) {
  const card = element("article", undefined, "card");
  card.append(element("h3", item.title), element("span", statusNames[item.status], "status " + item.status));
  if (administrator) card.append(element("p", item.applicant, "muted"));
  card.append(element("p", item.statement));
  if (item.decision_note) card.append(element("p", item.decision_note));
  card.append(documentPanel(item, administrator));
  if (administrator && item.status === "submitted") {
    const details = element("details");
    details.append(element("summary", "Өтінім бойынша шешім"), decisionForm(async (payload) => {
      await api("/admin/applications/" + item.id + "/decision", { method: "POST", payload });
      await refresh("admin");
      notify("Өтінім бойынша шешім сақталды.");
    }));
    card.append(details);
  }
  return card;
}

function notificationCard(item) {
  const card = element("article", undefined, "card");
  card.append(element("p", item.message));
  if (!item.read_at) {
    const button = element("button", "Оқылды деп белгілеу", "secondary");
    button.addEventListener("click", () => perform(button, async () => {
      await api("/notifications/" + item.id + "/read", { method: "POST" });
      button.replaceWith(element("small", "Оқылды"));
    }));
    card.append(button);
  } else {
    card.append(element("small", "Оқылды"));
  }
  return card;
}

function auditCard(item) {
  const card = element("article", undefined, "card");
  card.append(
    element("p", item.action + " · " + item.subject_type + " #" + item.subject_id),
    element("small", "Пайдаланушы #" + item.actor_id + " · " + new Date(item.created_at + "Z").toLocaleString("kk-KZ")),
  );
  return card;
}

const lists = {
  applications: { target: "#my-applications", path: "/applications", card: (item) => applicationCard(item, false), empty: "Өтінімдер жоқ." },
  notifications: { target: "#notifications", path: "/notifications", card: notificationCard, empty: "Хабарламалар жоқ." },
  admin: { target: "#all-applications", path: "/admin/applications", card: (item) => applicationCard(item, true), empty: "Өтінімдер табылмады." },
  audit: { target: "#audit", path: "/admin/audit", card: auditCard, empty: "Журнал бос." },
};

async function refresh(name) {
  const list = lists[name];
  const target = $(list.target);
  const params = new URLSearchParams();
  if (name === "admin") params.set("pending", $("#pending-only").checked);
  const content = element("div");
  target.replaceChildren(content);
  async function page(before, previousButton) {
    if (before !== undefined) params.set("before", before);
    const data = await api(list.path + "?" + params);
    if (previousButton) previousButton.remove();
    if (!data.length && before === undefined) content.append(element("p", list.empty, "empty muted"));
    content.append(...data.map(list.card));
    if (data.length === 50) {
      const more = element("button", "Тағы көрсету", "secondary load-more");
      more.addEventListener("click", () => perform(more, () => page(data.at(-1).id, more)));
      content.append(more);
    }
  }
  await page();
}

for (const button of $$("[data-view]")) button.addEventListener("click", () => {
  notify("");
  guestView(button.dataset.view);
});
for (const button of $$("[data-section]")) button.addEventListener("click", () =>
  perform(button, () => section(button.dataset.section)));
$("#pending-only").addEventListener("change", () => perform(null, () => refresh("admin")));

for (const action of ["login", "register"]) {
  const form = $("#" + action + "-form");
  bind(form, async (payload) => {
    if (action === "register") validateNewPassword(payload.password);
    await api("/" + action, { method: "POST", payload });
    form.reset();
    await account();
  });
}
bind($("#recover-form"), async (payload) => {
  await api("/password/recover", { method: "POST", payload });
  notify("Бұл мекенжайға тіркелгі байланыстырылған болса, қалпына келтіру сілтемесі жіберіледі.");
});
bind($("#reset-form"), async (payload) => {
  validateNewPassword(payload.password);
  await api("/password/reset", { method: "POST", payload: { ...payload, token: resetToken } });
  $("#reset-form").reset();
  resetToken = null;
  guestView("login");
  notify("Құпиясөз өзгертілді. Жаңа құпиясөзбен кіріңіз.");
});
bind($("#submit-form"), async (payload) => {
  await api("/applications", { method: "POST", payload });
  $("#submit-form").reset();
  await refresh("applications");
  notify("Өтінім жіберілді.");
});
bind($("#profile-form"), async (payload) => {
  member = await api("/me", { method: "PUT", payload });
  $("#identity").textContent = member.full_name + " · " + member.email;
  notify("Профиль сақталды.");
});
bind($("#service-form"), async (payload) => {
  const session = await fetch("/api/auth/me", { cache: "no-store" });
  if (!session.ok) throw new Error("Жүйеге қайта кіріңіз");
  const response = await fetch("/api/service-requests", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-CSRF-Token": session.headers.get("X-CSRF-Token"),
    },
    body: JSON.stringify(payload),
  });
  if (!response.ok) throw new Error("Қызмет сұрауын жіберу мүмкін болмады");
  notify("Қызмет сұрауы жіберілді.");
});
$("#logout").addEventListener("click", (event) => perform(event.currentTarget, async () => {
  await api("/logout", { method: "POST" });
  member = null;
  guestView("login");
}));

if (resetToken) {
  guestView("reset");
} else {
  account().catch((error) => {
    guestView("login");
    if (error.status !== 401) notify(error.message, true);
  });
}
