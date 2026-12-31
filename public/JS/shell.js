// Navigation and icons shared by the signed-in pages.
(function () {
    const PATHS = {
        notes: '<path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5M9 13h7M9 17h5"/>',
        star: '<path d="m12 3 2.7 5.7 6.3.8-4.6 4.3 1.2 6.2-5.6-3.1-5.6 3.1 1.2-6.2L3 9.5l6.3-.8z"/>',
        shared: '<circle cx="9" cy="8" r="3.5"/><path d="M2.500 20c0-3.6 2.9-6 6.500-6s6.500 2.400 6.500 6M16 4.800a3.500 3.500 0 0 1 0 6.400M18 14.500c2.100.8 3.500 2.800 3.500 5.500"/>',
        assistant: '<rect x="4" y="8" width="16" height="12" rx="3"/><path d="M12 4v4M9 13v1M15 13v1M9 17h6"/>',
        profile: '<circle cx="12" cy="8" r="4"/><path d="M4.500 21c0-4 3.400-6.500 7.500-6.500s7.500 2.500 7.500 6.500"/>',
        share: '<circle cx="18" cy="5" r="2.500"/><circle cx="6" cy="12" r="2.500"/><circle cx="18" cy="19" r="2.500"/><path d="m8.200 10.800 7.600-4.400M8.200 13.200l7.600 4.400"/>',
        edit: '<path d="M4 20h4L19 9l-4-4L4 16zM13.500 6.500l4 4"/>',
        trash: '<path d="M4 7h16M9 7V4h6v3M6.500 7l1 13h9l1-13M10 11v5M14 11v5"/>',
        revoke: '<circle cx="12" cy="12" r="9"/><path d="m6 6 12 12"/>',
        close: '<path d="M6 6l12 12M18 6 6 18"/>',
    };

    window.icon = (name) =>
        `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${PATHS[name]}</svg>`;

    document.querySelectorAll("[data-icon]").forEach((el) => { el.innerHTML = window.icon(el.dataset.icon); });

    const nav = document.getElementById("app-nav");
    if (!nav) return;

    const user = JSON.parse(localStorage.getItem("data"));
    if (!user) {
        window.location.href = "login.html";
        return;
    }

    const links = [
        ["notes", "Notes", "dashboard.html", "notes"],
        ["favorites", "Favourites", "dashboard.html?tab=favorites", "star"],
        ["shared", "Shared", "dashboard.html?tab=shared", "shared"],
        ["assistant", "Assistant", "chat.html", "assistant"],
        ["profile", "Profile", "profile.html", "profile"],
    ];

    nav.innerHTML = `
        <a class="brand" href="dashboard.html"><span class="logo" aria-hidden="true">✎</span>NoteIT</a>
        ${links.map(([key, label, href, symbol]) => `
            <a class="nav-link" href="${href}" data-nav="${key}">${window.icon(symbol)}<span>${label}</span></a>`).join("")}
        <div class="side-user">
            <span></span>
            <button type="button" class="btn ghost">Log out</button>
        </div>`;

    nav.querySelector(".side-user span").textContent = user.name;
    nav.querySelector(".side-user button").addEventListener("click", () => logout());
    nav.querySelector(`[data-nav="${nav.dataset.active}"]`)?.setAttribute("aria-current", "page");
})();
