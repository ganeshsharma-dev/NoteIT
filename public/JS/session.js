// Shared by the pages that need a logged-in user. The session itself is an HttpOnly cookie.

// Use for every API call that needs a login: an expired session goes back to the login page.
async function apiFetch(url, options) {
    const res = await fetch(url, options);
    if (res.status === 401) {
        localStorage.removeItem("data");
        window.location.href = "login.html";
    }
    return res;
}

async function logout() {
    try {
        await fetch("/logout", { method: "POST" });
    } catch (err) {
        console.error("Logout request failed:", err);
    }
    localStorage.removeItem("data");
    window.location.href = "index.html";
}

// Makes user-supplied text safe to place inside HTML.
function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, (c) =>
        ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
