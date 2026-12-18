let seasonPageSeasons = [];

// =========================== STARTUP ============================
async function startupSeasons() {

    console.log("seasons.js: startupSeasons Called");

    const loggedIn = await requireLogin();

    if (!loggedIn)
        return;

    setActiveNavigation("seasons");
    setupLogout();

    document.getElementById("saveSeasonButton")
        .addEventListener("click", validateAndCreateSeason);

    document.getElementById("showCreateSeasonButton")
        .addEventListener("click", toggleAddSeasonForm);

    document.getElementById("saveSeasonSettingsButton")
        .addEventListener("click", saveSeasonSettings);

    document.getElementById("cancelSeasonSettingsButton")
        .addEventListener("click", closeSeasonSettings);

    document.getElementById("seasonCreateSection").hidden = true;
    document.getElementById("seasonEditSection").hidden = true;

    try {

        await loadSeasons();

        console.log("Seasons page started successfully.");

    }
    catch (error) {

        console.error("Seasons page startup failed:", error);

        document.getElementById("seasonCreateMessage")
            .textContent = "Unable to load seasons.";

    }

}

// ======================= LOAD ALL SEASONS =======================

async function loadSeasons() {

    console.log("seasons.js: loadSeasons Called");

    seasonPageSeasons = await getAllSeasons();
    renderSeasons(seasonPageSeasons);
}

// ======================== RENDER SEASONS ========================

function renderSeasons(seasons) {

    console.log("seasons.js: renderSeasons Called");

    const tbody = document.querySelector(
        "#seasonManagementTable tbody"
    );

    tbody.replaceChildren();

    const activeSeason = seasons.find(season => season.active);

    seasons.forEach(season => {

        const isFutureSeason =
            activeSeason && season.id > activeSeason.id;

        const row = document.createElement("tr");

        if (season.active) {
            row.classList.add("active-season-row");
        }

        // ==========================================
        // SEASON DETAILS
        // ==========================================

        const values = [
            season.name,
            season.seasonCode,
            season.totalGameweeks,
            season.currentGameweek,
            `${season.activePlayerCount} / ${season.maxPlayers}`,
            season.active ? "ACTIVE" : "—"
        ];

        values.forEach(value => {

            const cell = document.createElement("td");

            cell.textContent = value;

            row.appendChild(cell);

        });

        // ==========================================
        // ACTION BUTTONS
        // ==========================================

        const actions = document.createElement("td");

        function addAction(label, handler) {

            const button = document.createElement("button");

            button.type = "button";
            button.className = "season-action-button";
            button.textContent = label;

            button.addEventListener("click", handler);

            actions.appendChild(button);

        }

        addAction("Edit Settings", () => {
            openSeasonSettings(season.id);
        });

        if (!season.active) {

            addAction("Copy Players", () => {
                copyPlayers(season.id);
            });

            addAction("Manage Players", () => {
                window.location.href =
                    `players.html?season=${season.id}`;
            });

            if (isFutureSeason) {

                addAction("Setup Periods", () => {
                    setupPeriods(season.id, season.name);
                });

                addAction("Make Active", () => {
                    validateAndActivateSeason(season.id);
                });

            }

        }

        row.appendChild(actions);

        tbody.appendChild(row);

    });

}

// ===================== COPY PLAYERS BUTTON ======================

async function copyPlayers(seasonId) {

    console.log("seasons.js: copyPlayers Called");

    const season = seasonPageSeasons.find(season => season.id === seasonId);

    if (!season)
        return;

    try {
        // ==========================================
        // CHECK TARGET SEASON FIRST
        // ==========================================

        const targetPlayers = await getAllSeasonPlayers(seasonId);

        if (targetPlayers.length > 0) {
            alert(`${season.name} already contains players.`);
            return;
        }

        // ==========================================
        // CONFIRM
        // ==========================================

        const confirmed = confirm(
                `Copy players to ${season.name}?\n\n` +
                `Active players from the current season will be copied.`
            );

        if (!confirmed)
            return;

        // ==========================================
        // COPY
        // ==========================================

        const count = await copySeasonPlayers(seasonId);
        alert(`${count} players copied to ${season.name}.`);

        await loadSeasons();
    }
    catch(error) {
        console.error("Unable to copy players:", error);
        alert(error.message ?? "Unable to copy players.");
    }
}

function getExpectedCompetitionPeriods(totalGameweeks) {

    const periodCount = Math.ceil(totalGameweeks / 4);

    return Array.from({ length: periodCount }, (_, index) => ({
        period: index + 1,
        start: (index * 4) + 1,
        end: Math.min((index + 1) * 4, totalGameweeks)
    }));
}

// ===================== SETUP PERIODS BUTTON =====================

async function setupPeriods(seasonId, seasonName) {

    console.log("seasons.js: setupPeriods Called");

    try {

        const season = await getSeasonById(seasonId);

        const existingPeriods =
            await checkCompetitionPeriods(seasonId);

        if (existingPeriods.length > 0) {

            alert(
                `${seasonName} already has ` +
                `${existingPeriods.length} competition periods.`
            );

            return;
        }

        const expectedPeriods =
            getExpectedCompetitionPeriods(season.total_gameweeks);

        const periodSummary = expectedPeriods
            .map(period =>
                `P${period.period}: GW${period.start}-${period.end}`
            )
            .join("\n");

        const confirmed = confirm(
            `Setup competition periods for ${seasonName}?\n\n` +
            `${expectedPeriods.length} competition periods:\n\n` +
            periodSummary
        );

        if (!confirmed)
            return;

        const count = await setupCompetitionPeriods(seasonId);

        alert(
            `${count} competition periods created for ${seasonName}.`
        );

    }
    catch (error) {

        console.error("Unable to setup periods:", error);

        alert(error.message ?? "Unable to setup competition periods.");

    }
}

// ========================== VALIDATION ==========================

async function validateAndCreateSeason() {

    console.log("seasons.js: validateAndCreateSeason Called");

    const seasonCodeInput =
        document.getElementById("seasonCode");

    const seasonNameInput =
        document.getElementById("seasonName");

    const totalGameweeksInput =
        document.getElementById("totalGameweeks");

    const currentGameweekInput =
        document.getElementById("currentGameweek");

    const maxPlayersInput =
        document.getElementById("maxPlayers");

    const message =
        document.getElementById("seasonCreateMessage");

    const button =
        document.getElementById("saveSeasonButton");

    // ==========================================
    // READ VALUES
    // ==========================================

    const seasonCode = seasonCodeInput.value.trim();
    const seasonName = seasonNameInput.value.trim();
    const totalGameweeks = totalGameweeksInput.valueAsNumber;
    const currentGameweek = currentGameweekInput.valueAsNumber;
    const maxPlayers = maxPlayersInput.valueAsNumber;

    message.textContent = "";

    // ==========================================
    // VALIDATION
    // ==========================================

    if (!seasonCode || seasonCode.length > 32) {

        message.textContent = "Please enter a valid season code.";
        return;

    }

    if (!seasonName || seasonName.length > 100) {

        message.textContent = "Please enter a valid season name.";
        return;

    }

    if (
        !Number.isInteger(totalGameweeks) ||
        totalGameweeks < 1 ||
        totalGameweeks > 50
    ) {

        message.textContent = "Please enter a valid number of gameweeks.";
        return;

    }

    if (
        !Number.isInteger(currentGameweek) ||
        currentGameweek < 0 ||
        currentGameweek > totalGameweeks
    ) {

        message.textContent = "Starting gameweek is invalid.";
        return;

    }

    if (
        !Number.isInteger(maxPlayers) ||
        maxPlayers < 1 ||
        maxPlayers > 2147483647
    ) {

        message.textContent = "Please enter a valid maximum player capacity.";
        return;

    }

    // ==========================================
    // CREATE SEASON
    // ==========================================

    button.disabled = true;

    try {

        await createSeason(
            seasonCode,
            seasonName,
            totalGameweeks,
            currentGameweek,
            maxPlayers
        );

        message.textContent =
            `${seasonName} created successfully.`;

        seasonCodeInput.value = "";
        seasonNameInput.value = "";
        totalGameweeksInput.value = "38";
        currentGameweekInput.value = "1";
        maxPlayersInput.value = "30";

        await loadSeasons();

    }
    catch (error) {

        console.error("Unable to create season:", error);

        message.textContent =
            error.message ?? "Unable to create season.";

    }
    finally {

        button.disabled = false;

    }

}

async function validateAndActivateSeason(seasonId) {

    console.log("seasons.js: validateAndActivateSeason Called");

    try {

        const season = await getSeasonById(seasonId);

        if (season.active) {

            alert(`${season.name} is already active.`);
            return;

        }

        // ==========================================
        // CHECK ACTIVE PLAYERS
        // ==========================================

        const playerCount = season.active_player_count;

        if (playerCount < 1) {

            alert(
                `${season.name} cannot be activated.\n\n` +
                `No active players have been assigned to this season.`
            );

            return;
        }

        if (playerCount > season.max_players) {

            alert(
                `${season.name} cannot be activated.\n\n` +
                `The maximum player capacity has been exceeded.`
            );

            return;
        }

        // ==========================================
        // LOAD COMPETITION PERIODS
        // ==========================================

        const periods = await getCompetitionPeriods(seasonId);

        const expectedPeriods =
            getExpectedCompetitionPeriods(season.total_gameweeks);

        // ==========================================
        // VALIDATE PERIOD COUNT
        // ==========================================

        if (periods.length !== expectedPeriods.length) {

            alert(
                `${season.name} cannot be activated.\n\n` +
                `Expected ${expectedPeriods.length} competition ` +
                `periods, but found ${periods.length}.`
            );

            return;
        }

        // ==========================================
        // VALIDATE PERIOD RANGES
        // ==========================================

        const periodsValid = expectedPeriods.every(expected => {

            const actual = periods.find(
                period => period.period_number === expected.period
            );

            return (
                actual &&
                actual.start_gameweek === expected.start &&
                actual.end_gameweek === expected.end
            );

        });

        if (!periodsValid) {

            alert(
                `${season.name} cannot be activated.\n\n` +
                `The competition periods are not configured correctly.`
            );

            return;
        }

        // ==========================================
        // CONFIRM ACTIVATION
        // ==========================================

        const confirmed = confirm(
            `Activate ${season.name}?\n\n` +
            `✓ Active players: ${playerCount}\n` +
            `✓ Competition periods: ${periods.length}\n` +
            `✓ Gameweeks: ${season.total_gameweeks}\n\n` +
            `The current season will be deactivated.`
        );

        if (!confirmed)
            return;

        // ==========================================
        // ACTIVATE
        // ==========================================

        await activateSeason(seasonId);

        alert(`${season.name} is now the active season.`);

        await loadSeasons();

    }
    catch (error) {

        console.error("Activate season error:", error);

        alert(error.message ?? "Unable to activate season.");

    }
}

// ====================== EDIT SEASON SETTINGS ======================

function openSeasonSettings(seasonId) {

    console.log("seasons.js: openSeasonSettings Called");

    const season = seasonPageSeasons.find(
        season => season.id === seasonId
    );

    if (!season)
        return;

    document.getElementById("seasonCreateSection").hidden = true;

    document.getElementById("showCreateSeasonButton")
        .textContent = "+ Create Season";

    document.getElementById("editSeasonId")
        .value = season.id;

    document.getElementById("editSeasonName")
        .value = season.name;
    
    const editCurrentGameweek =
        document.getElementById("editCurrentGameweek");

    editCurrentGameweek.value = season.currentGameweek;

    editCurrentGameweek.max = season.totalGameweeks;

    document.getElementById("editMaxPlayers")
        .value = season.maxPlayers;

    document.getElementById("editSeasonCapacity")
        .textContent =
            `Active players: ${season.activePlayerCount} | ` +
            `Available places: ${season.maxPlayers - season.activePlayerCount}`;

    document.getElementById("seasonEditMessage")
        .textContent = "";

    const section = document.getElementById("seasonEditSection");

    section.hidden = false;

    section.scrollIntoView({
        behavior: "smooth",
        block: "nearest"
    });

    document.getElementById("editSeasonName").focus();

}


function closeSeasonSettings() {

    console.log("seasons.js: closeSeasonSettings Called");

    document.getElementById("seasonEditSection").hidden = true;

    document.getElementById("editSeasonId").value = "";

    document.getElementById("seasonEditMessage").textContent = "";

}


async function saveSeasonSettings() {

    console.log("seasons.js: saveSeasonSettings Called");

    const seasonId = Number(
        document.getElementById("editSeasonId").value
    );

    const seasonName = document
        .getElementById("editSeasonName").value.trim();

    const maxPlayers = document
        .getElementById("editMaxPlayers").valueAsNumber;

    const message =
        document.getElementById("seasonEditMessage");

    const button =
        document.getElementById("saveSeasonSettingsButton");

    const season = seasonPageSeasons.find(
        season => season.id === seasonId
    );

    const currentGameweek = document
        .getElementById("editCurrentGameweek")
        .valueAsNumber;

    message.textContent = "";

    if (!season)
        return;

    // ==========================================
    // VALIDATION
    // ==========================================

    if (!seasonName || seasonName.length > 100) {

        message.textContent = "Please enter a valid season name.";
        return;

    }

    if (
        !Number.isInteger(currentGameweek) ||
        currentGameweek < 0 ||
        currentGameweek > season.totalGameweeks
    ) {

        document.getElementById(
            "seasonEditMessage"
        ).textContent =
            `Current gameweek must be between 0 and ${season.totalGameweeks}.`;

        return;
    }

    if (
        !Number.isInteger(maxPlayers) ||
        maxPlayers < 1 ||
        maxPlayers > 2147483647
    ) {

        message.textContent = "Please enter a valid maximum player capacity.";
        return;

    }

    if (maxPlayers < season.activePlayerCount) {

        message.textContent =
            `Maximum players cannot be less than the ` +
            `${season.activePlayerCount} currently active players.`;

        return;

    }

    // ==========================================
    // SAVE SETTINGS
    // ==========================================

    button.disabled = true;

    try {

        await updateSeason(
            seasonId,
            seasonName,
            maxPlayers,
            currentGameweek
        );

        await loadSeasons();

        openSeasonSettings(seasonId);

        message.textContent =
            "Season settings saved successfully.";

    }
    catch (error) {

        console.error("Unable to update season:", error);

        message.textContent =
            error.message ?? "Unable to update season settings.";

    }
    finally {

        button.disabled = false;

    }

}

// =================== SHOW / HIDE CREATE SEASON ==================

function toggleAddSeasonForm() {

    console.log("seasons.js: toggleAddSeasonForm Called");

    const section =
        document.getElementById("seasonCreateSection");

    const button =
        document.getElementById("showCreateSeasonButton");

    const opening = section.hidden;

    if (opening) {
        closeSeasonSettings();
    }

    section.hidden = !opening;

    button.textContent =
        opening ? "Cancel" : "+ Create Season";

    if (opening) {

        const firstInput = section.querySelector("input");

        firstInput?.focus();

    }

}

// ============================ START =============================
startupSeasons();