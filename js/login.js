
const loginForm = document.getElementById("loginForm");
const loginError = document.getElementById("loginError");
const loginButton = loginForm.querySelector('button[type="submit"]');


// ================ CHECK EXISTING SESSION ================

async function checkExistingLogin() {

    console.log("login.js: checkExistingLogin Called");

    try {

        await apiGetSession();

        window.location.replace("scores.html");

    } catch (error) {

        if (error.status === 401) {

            return;

        }

        console.error("Session check failed:", error);

        loginError.textContent =
            "Unable to verify session. Please try again.";

    }

}


// ======================== LOGIN =========================

loginForm.addEventListener("submit", async event => {

    event.preventDefault();

    loginError.textContent = "";

    const username =
        document.getElementById("username").value.trim();

    const password =
        document.getElementById("password").value;

    loginButton.disabled = true;
    loginButton.textContent = "Signing In...";

    try {

        await apiLogin(username, password);

        // Confirm that the browser accepted the session cookie.

        await apiGetSession();

        window.location.replace("scores.html");

    } catch (error) {

        console.error("Login failed:", error.status || "Request error");

        loginError.textContent =
            error instanceof ApiError
                ? error.message
                : "Unable to connect to the server. Please try again.";

    } finally {

        document.getElementById("password").value = "";

        loginButton.disabled = false;
        loginButton.textContent = "Sign In";

    }

});


// ===================== PUBLIC SITE ======================

function setupPublicSiteLink() {

    const link = document.getElementById("publicSiteLink");

    if (!link) {

        return;

    }

    if (window.location.origin === "http://127.0.0.1:8010") {

        link.href = "/public/";

    }

}


// ======================== START =========================

setupPublicSiteLink();
checkExistingLogin();
