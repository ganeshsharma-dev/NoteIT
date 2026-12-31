// The notes dashboard: notes, favourites and shared notes.
const API = "/api/notes";
const byId = (id) => document.getElementById(id);

const notesList = byId("notesList");
const searchInput = byId("searchInput");
const toggleViewBtn = byId("toggleViewBtn");
const noteModal = byId("noteModal");
const viewNoteModal = byId("viewNoteModal");
const shareModal = byId("shareModal");

const TABS = {
    notes: { title: "Your notes", subtitle: "Everything you have written", empty: "No notes yet. Press “New note” to write one." },
    favorites: { title: "Favourites", subtitle: "Notes you have starred", empty: "No favourite notes yet." },
    shared: { title: "Shared", subtitle: "Notes shared with you or by you", empty: "No shared notes yet." },
};

const account = () => JSON.parse(localStorage.getItem("data")) || {};

let currentNotes = [];
let currentTab = new URLSearchParams(location.search).get("tab");
if (!Object.hasOwn(TABS, currentTab)) currentTab = "notes";
let currentView = localStorage.getItem("notesView") || "grid";
let editingId = null;
let sharingId = null;

function toast(text) {
    const el = byId("toast");
    el.textContent = text;
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => (el.textContent = ""), 3500);
}

// ---- Page state

function showTab() {
    byId("pageTitle").textContent = TABS[currentTab].title;
    byId("pageSubtitle").textContent = TABS[currentTab].subtitle;
    document.querySelectorAll("#app-nav [data-nav]").forEach((link) => {
        if (link.dataset.nav === currentTab) link.setAttribute("aria-current", "page");
        else link.removeAttribute("aria-current");
    });
}

function applyView() {
    notesList.classList.toggle("list", currentView === "list");
    toggleViewBtn.textContent = currentView === "grid" ? "List view" : "Grid view";
}

// ---- Rendering

// Shared records carry shareId and noteId; own notes carry id.
const noteKey = (note) => String(note.shareId || note.id || note._id);
const noteIdOf = (note) => note.noteId || note.id || note._id;

function actionButton(action, label, symbol, extra = "") {
    return `<button type="button" class="icon-btn" data-action="${action}" aria-label="${label}" title="${label}" ${extra}>${icon(symbol)}</button>`;
}

function noteCard(note) {
    const shared = currentTab === "shared";
    const mine = !shared || note.sharedType === "shared_by_me";
    const actions = [
        mine ? actionButton("favorite", "Favourite", "star", `aria-pressed="${Boolean(note.isFavorite)}"`) : "",
        mine ? actionButton("share", "Share", "share") : "",
        mine || note.permission === "edit" ? actionButton("edit", "Edit", "edit") : "",
        !shared ? actionButton("delete", "Delete", "trash") : "",
        shared && mine ? actionButton("revoke", "Revoke access", "revoke") : "",
    ].join("");
    const who = !shared ? "" : mine
        ? ` · To ${escapeHtml(note.sharedTo?.name || "Unknown")}`
        : ` · From ${escapeHtml(note.sharedBy?.name || "Unknown")}`;

    return `
        <article class="card note" data-id="${escapeHtml(noteKey(note))}">
            <h3><button type="button" class="note-open">${escapeHtml(note.title || "Untitled")}</button>${shared ? '<span class="badge">Shared</span>' : ""}</h3>
            <p class="note-text">${escapeHtml(shared ? note.contentPreview : note.content)}</p>
            <div class="note-foot">
                <span>${new Date(shared ? note.sharedAt : note.date).toDateString()}${who}</span>
                <span class="note-actions">${actions}</span>
            </div>
        </article>`;
}

const emptyState = (text, extra = "") => `<div class="card empty ${extra}">${text}</div>`;

function draw() {
    const term = searchInput.value.trim().toLowerCase();
    const notes = currentNotes.filter((note) =>
        !term || `${note.title} ${note.content}`.toLowerCase().includes(term));

    if (!notes.length) {
        notesList.innerHTML = emptyState(term ? "No notes match your search." : TABS[currentTab].empty);
        return;
    }
    notesList.innerHTML = notes.map(noteCard).join("");
}

async function renderNotes() {
    const user = account();
    if (!user.id) return;

    const tab = currentTab;
    const url = {
        notes: `${API}/user/${user.id}`,
        favorites: `${API}/${user.id}/favorites`,
        shared: `${API}/user/shared-notes/${user.id}`,
    }[tab];

    try {
        const res = await apiFetch(url);
        // The server answers 404 when there is nothing to list.
        if (!res.ok && res.status !== 404) throw new Error("Failed to fetch notes");
        const body = res.status === 404 ? { data: [] } : await res.json();
        if (tab !== currentTab) return;
        currentNotes = body.data || [];
        draw();
    } catch (err) {
        console.error(err);
        notesList.innerHTML = emptyState("Failed to load notes. Please refresh the page.", "msg error");
    }
}

// ---- Requests

async function send(url, options, fallback) {
    const res = await apiFetch(url, options);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.message || fallback);
    return data;
}

const json = (method, body) => ({ method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

// ---- Create and edit

function openNoteDialog(note) {
    editingId = note ? noteIdOf(note) : null;
    byId("modalTitle").textContent = note ? "Edit note" : "New note";
    byId("noteTitle").value = note ? note.title : "";
    byId("noteBody").value = note ? note.content : "";
    byId("noteMsg").textContent = "";
    noteModal.showModal();
}

byId("noteForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    const title = byId("noteTitle").value;
    const content = byId("noteBody").value;
    const msg = byId("noteMsg");
    if (!title.trim() || !content.trim()) {
        msg.textContent = "Please fill out title and content.";
        return;
    }

    const button = byId("modalSaveBtn");
    button.disabled = true;
    try {
        const request = editingId
            ? [`${API}/${account().id}/${editingId}`, json("PUT", { title, content })]
            : [API, json("POST", { title, content })];
        await send(...request, "Error saving note");
        noteModal.close();
        toast("Note saved");
        renderNotes();
    } catch (err) {
        console.error("Error saving note:", err);
        msg.textContent = err.message;
    } finally {
        button.disabled = false;
    }
});

// ---- Delete, favourite, revoke

async function deleteNote(note) {
    if (!confirm(`Delete “${note.title}”? This cannot be undone.`)) return;
    try {
        const data = await send(`${API}/${account().id}/${noteIdOf(note)}`, { method: "DELETE" }, "Failed to delete note.");
        toast(data.message);
        renderNotes();
    } catch (err) {
        alert(err.message);
    }
}

async function toggleFavorite(note) {
    try {
        await send(`${API}/${account().id}/${noteIdOf(note)}/favorite`, { method: "PATCH" }, "Failed to toggle favourite");
        renderNotes();
    } catch (err) {
        alert(err.message);
    }
}

async function revokeAccess(share) {
    if (!confirm("Are you sure you want to revoke access? This will remove the share for all parties.")) return;
    try {
        await send(`${API}/revoke-share/${share.shareId}/${account().id}`, { method: "DELETE" }, "Failed to revoke access");
        viewNoteModal.close();
        toast("Access revoked");
        renderNotes();
    } catch (err) {
        alert(err.message);
    }
}

// ---- Share

function openShareDialog(note) {
    sharingId = noteIdOf(note);
    byId("shareToInput").value = "";
    byId("sharePermission").value = "read";
    showShareStatus("");
    shareModal.showModal();
}

function showShareStatus(text, kind = "error") {
    const el = byId("shareStatus");
    el.textContent = text;
    el.className = "msg " + kind;
}

byId("shareForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    const identifier = byId("shareToInput").value.trim();
    if (!identifier) return showShareStatus("Please enter an email or mobile number.");

    const permission = byId("sharePermission").value;
    try {
        await send(`${API}/share-note`, json("POST", { noteId: sharingId, identifier, permission }), "Failed to share note");
        shareModal.close();
        toast("Note shared successfully!");
        renderNotes();
    } catch (err) {
        showShareStatus(err.message);
    }
});

// ---- View

function openViewDialog(note) {
    byId("viewNoteTitle").textContent = note.title || "Untitled";
    byId("viewNoteContent").textContent = note.content || "";

    const shared = currentTab === "shared";
    const revokeBtn = byId("viewModalRevokeBtn");
    byId("viewNoteDetails").hidden = !shared;
    revokeBtn.hidden = !(shared && note.sharedType === "shared_by_me");
    revokeBtn.onclick = () => revokeAccess(note);

    if (shared) {
        const when = (value) => (value ? new Date(value).toLocaleString() : "N/A");
        const person = (p) => (p ? [p.name, p.mobile].filter(Boolean).join(" · ") : "Unknown");
        byId("viewDetailCreated").textContent = when(note.noteCreatedAt);
        byId("viewDetailSharedDate").textContent = when(note.sharedAt);
        byId("viewDetailSharedBy").textContent = person(note.sharedBy);
        byId("viewDetailSharedTo").textContent = person(note.sharedTo);
        byId("viewDetailPermission").textContent = note.permission === "edit" ? "Can edit" : "Can view";
    }
    viewNoteModal.showModal();
}

// ---- Events

const ACTIONS = {
    favorite: toggleFavorite,
    share: openShareDialog,
    edit: openNoteDialog,
    delete: deleteNote,
    revoke: revokeAccess,
};

notesList.addEventListener("click", (event) => {
    const card = event.target.closest(".note");
    if (!card) return;
    const note = currentNotes.find((n) => noteKey(n) === card.dataset.id);
    if (!note) return;

    const action = event.target.closest("[data-action]")?.dataset.action;
    (ACTIONS[action] || openViewDialog)(note);
});

document.querySelectorAll("dialog [data-close]").forEach((button) => {
    button.addEventListener("click", () => button.closest("dialog").close());
});

// On this page the navigation switches lists without reloading.
document.querySelectorAll("#app-nav [data-nav]").forEach((link) => {
    if (!Object.hasOwn(TABS, link.dataset.nav)) return;
    link.addEventListener("click", (event) => {
        event.preventDefault();
        currentTab = link.dataset.nav;
        history.replaceState(null, "", currentTab === "notes" ? "dashboard.html" : `dashboard.html?tab=${currentTab}`);
        currentNotes = [];
        notesList.innerHTML = "";
        showTab();
        renderNotes();
    });
});

byId("newNoteBtn").addEventListener("click", () => openNoteDialog());
searchInput.addEventListener("input", draw);
toggleViewBtn.addEventListener("click", () => {
    currentView = currentView === "grid" ? "list" : "grid";
    localStorage.setItem("notesView", currentView);
    applyView();
});

applyView();
showTab();
renderNotes();
