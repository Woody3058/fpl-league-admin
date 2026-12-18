
/*
 * FPL League - Admin Common Functions
 */

// ==================== AUTHENTICATION ====================

async function requireLogin() {

    console.log("admin-common.js: requireLogin Called");

    try {

        await apiGetSession();

        return true;

    } catch (error) {

        console.error("Session check failed:", error);

        window.location.replace("index.html");

        return false;

    }

}


// ======================== LOGOUT ========================

async function logout() {

    console.log("admin-common.js: logout Called");

    const button = document.getElementById("logoutButton");

    if (button) {

        button.disabled = true;

    }

    try {

        await apiLogout();

        window.location.replace("index.html");

    } catch (error) {

        console.error("Logout failed:", error);

        alert("Unable to sign out. Please try again.");

    } finally {

        if (button) {

            button.disabled = false;

        }

    }

}


function setupLogout() {

    console.log("admin-common.js: setupLogout Called");

    const button = document.getElementById("logoutButton");

    if (!button)
        return;

    button.addEventListener("click", logout);

}


// ====================== NAVIGATION ======================

function setActiveNavigation(page) {

    console.log("admin-common.js: setActiveNavigation Called");

    const links = {
        scores:
            document.getElementById("scoresNavLink"),
        chips:
            document.getElementById("chipsNavLink"),
        players:
            document.getElementById("playersNavLink"),
        seasons:
            document.getElementById("seasonsNavLink"),
        prizes:
            document.getElementById("prizesNavLink")
    };

    Object.values(links)
        .forEach(link => {

            if (link) {

                link.classList.remove("admin-nav-active");

            }

        });

    if (links[page]) {

        links[page].classList.add("admin-nav-active");

    }

}
