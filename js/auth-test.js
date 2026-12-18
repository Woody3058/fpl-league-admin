
/*
 * Temporary admin authentication test.
 * Remove after authentication migration.
 */

async function startupAuthTest() {

    console.log("auth-test.js: startupAuthTest Called");

    const loggedIn = await requireLogin();

    if (!loggedIn)
        return;

    setActiveNavigation("scores");
    setupLogout();

    const seasonName = document.getElementById("scoreSeasonName");

    if (seasonName) {

        seasonName.textContent = "Authentication successful";

    }

    document.querySelectorAll(
        "button, input, select, textarea"
    ).forEach(element => {

        if (element.id !== "logoutButton") {

            element.disabled = true;

        }

    });

    document.querySelectorAll("a").forEach(link => {

        link.removeAttribute("href");

    });

    console.log("Admin authentication test passed.");

}

startupAuthTest();