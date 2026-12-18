
let playerPageSeason = null;
let playerPagePlayers = [];
let playerRequestInProgress = false;


// =========================== STARTUP ===========================

async function startupPlayers() {

    console.log("players.js: startupPlayers Called");

    const loggedIn = await requireLogin();

    if (!loggedIn)
        return;

    setActiveNavigation("players");
    setupLogout();

    const addSection = document.getElementById("playerAddSection");
    const addButton = document.getElementById("showAddPlayerButton");

    addSection.hidden = true;
    addButton.disabled = true;
    addButton.textContent = "+ Add Player";

    document.getElementById("addPlayerButton")
        .addEventListener("click", addPlayer);

    addButton.addEventListener("click", toggleAddPlayerForm);

    try {

        const seasons = await getAllSeasons();

        const params = new URLSearchParams(window.location.search);
        const requestedSeason = params.get("season");

        if (requestedSeason !== null) {

            const requestedSeasonId = Number(requestedSeason);

            if (!Number.isSafeInteger(requestedSeasonId) ||
                requestedSeasonId < 1) {

                throw new Error("Invalid season ID.");
            }

            playerPageSeason = await getSeason(requestedSeasonId);
        }
        else {

            playerPageSeason = await getActiveSeason();
        }

        populateSeasonSelector(seasons, playerPageSeason.id);

        await loadPlayers();

        console.log("Players page started successfully.");

    }
    catch (error) {

        console.error("Players page startup failed:", error);

        showPlayerPageMessage(
            error.message || "Unable to load Player Management."
        );
    }
}


// ==================== GET ALL SEASON PLAYERS ===================

async function loadPlayers() {

    console.log("players.js: loadPlayers Called");

    const seasonId = playerPageSeason.id;

    const [season, players] = await Promise.all([
        getSeason(seasonId),
        getAllSeasonPlayers(seasonId)
    ]);

    playerPageSeason = season;
    playerPagePlayers = players;

    document.getElementById("playerSeasonName").textContent =
        playerPageSeason.name;

    renderPlayers(playerPagePlayers);

    updatePlayerCapacity();
}


// ======================= PLAYER CAPACITY =======================

function updatePlayerCapacity() {

    console.log("players.js: updatePlayerCapacity Called");

    const activeCount = playerPagePlayers.filter(
        player => player.active
    ).length;

    const inactiveCount = playerPagePlayers.length - activeCount;

    const maxPlayers = playerPageSeason.maxPlayers;

    const availablePlaces = Math.max(
        0,
        maxPlayers - activeCount
    );

    document.getElementById("activePlayerCount").textContent =
        activeCount;

    document.getElementById("inactivePlayerCount").textContent =
        inactiveCount;

    document.getElementById("maxPlayerCount").textContent =
        maxPlayers;

    document.getElementById("availablePlayerCount").textContent =
        availablePlaces;

    const addButton = document.getElementById("showAddPlayerButton");

    addButton.disabled =
        playerRequestInProgress || availablePlaces === 0;

    addButton.title = availablePlaces === 0
        ? "Season player capacity reached."
        : "";

    if (availablePlaces === 0) {

        closeAddPlayerForm();
    }
}


// ===================== RENDER PLAYERS TABLE ====================

function renderPlayers(seasonPlayers) {

    console.log("players.js: renderPlayers Called");

    const tbody = document.querySelector(
        "#playerManagementTable tbody"
    );

    tbody.replaceChildren();

    seasonPlayers.forEach(player => {

        const row = document.createElement("tr");

        if (!player.active) {

            row.classList.add("inactive-player-row");
        }

        // Player name

        const nameCell = document.createElement("td");
        const name = document.createElement("strong");

        name.textContent = player.players?.name ?? "Unknown";

        nameCell.appendChild(name);
        row.appendChild(nameCell);


        // FPL Entry ID

        const fplIdCell = document.createElement("td");
        const fplIdInput = document.createElement("input");

        fplIdInput.type = "number";
        fplIdInput.className = "player-fpl-id";
        fplIdInput.dataset.seasonPlayerId = player.id;
        fplIdInput.min = "1";
        fplIdInput.max = String(Number.MAX_SAFE_INTEGER);
        fplIdInput.step = "1";
        fplIdInput.value = player.fpl_entry_id ?? "";

        fplIdCell.appendChild(fplIdInput);
        row.appendChild(fplIdCell);


        // FPL Team Name

        const teamCell = document.createElement("td");
        const teamInput = document.createElement("input");

        teamInput.type = "text";
        teamInput.className = "player-team-name";
        teamInput.dataset.seasonPlayerId = player.id;
        teamInput.maxLength = 100;
        teamInput.value = player.fpl_team_name ?? "";

        teamCell.appendChild(teamInput);
        row.appendChild(teamCell);


        // Active status

        const statusCell = document.createElement("td");
        const statusLabel = document.createElement("label");
        const activeInput = document.createElement("input");
        const statusText = document.createElement("span");

        activeInput.type = "checkbox";
        activeInput.className = "player-active";
        activeInput.dataset.seasonPlayerId = player.id;
        activeInput.checked = player.active;

        statusText.textContent = player.active
            ? "Active"
            : "Inactive";

        activeInput.addEventListener("change", () => {

            statusText.textContent = activeInput.checked
                ? "Active"
                : "Inactive";
        });

        statusLabel.append(activeInput, statusText);
        statusCell.appendChild(statusLabel);
        row.appendChild(statusCell);


        // Save button

        const actionCell = document.createElement("td");
        const saveButton = document.createElement("button");

        saveButton.type = "button";
        saveButton.className = "save-player-button";
        saveButton.dataset.seasonPlayerId = player.id;
        saveButton.textContent = "Save";

        saveButton.addEventListener("click", () => {

            savePlayer(player.id);
        });

        actionCell.appendChild(saveButton);
        row.appendChild(actionCell);

        tbody.appendChild(row);
    });
}


// ======================= INPUT VALIDATION ======================

function readFplEntryId(input) {

    if (input.validity.badInput) {

        throw new Error("Please enter a valid FPL Entry ID.");
    }

    if (input.value.trim() === "") {

        return null;
    }

    const value = input.valueAsNumber;

    if (!Number.isSafeInteger(value) || value < 1) {

        throw new Error(
            "FPL Entry ID must be a positive whole number."
        );
    }

    return value;
}


function readFplTeamName(input) {

    const value = input.value.trim();

    if (value.length > 100) {

        throw new Error(
            "FPL Team Name must not exceed 100 characters."
        );
    }

    return value || null;
}


// ======================= REQUEST CONTROLS =====================

function setPlayerRequestInProgress(inProgress) {

    playerRequestInProgress = inProgress;

    const controls = document.querySelectorAll(
        "#playerManagementTable input, " +
        "#playerManagementTable button, " +
        "#playerAddSection input, " +
        "#addPlayerButton, " +
        "#showAddPlayerButton, " +
        "#seasonSelector"
    );

    controls.forEach(control => {

        control.disabled = inProgress;
    });

    if (!inProgress && playerPageSeason) {

        updatePlayerCapacity();
    }
}


function showPlayerPageMessage(message) {

    document.getElementById("playerPageMessage").textContent =
        message;
}


// ===================== SAVE PLAYER BUTTON ======================

async function savePlayer(seasonPlayerId) {

    console.log("players.js: savePlayer Called");

    if (playerRequestInProgress)
        return;

    showPlayerPageMessage("");

    const player = playerPagePlayers.find(
        item => item.id === seasonPlayerId
    );

    if (!player) {

        showPlayerPageMessage("Season player not found.");
        return;
    }

    const fplIdInput = document.querySelector(
        `.player-fpl-id[data-season-player-id="${seasonPlayerId}"]`
    );

    const teamNameInput = document.querySelector(
        `.player-team-name[data-season-player-id="${seasonPlayerId}"]`
    );

    const activeInput = document.querySelector(
        `.player-active[data-season-player-id="${seasonPlayerId}"]`
    );

    if (!fplIdInput || !teamNameInput || !activeInput) {

        showPlayerPageMessage("Player inputs not found.");
        return;
    }

    let saved = false;

    try {

        const fplEntryId = readFplEntryId(fplIdInput);
        const fplTeamName = readFplTeamName(teamNameInput);
        const active = activeInput.checked;

        const activeCount = playerPagePlayers.filter(
            item => item.active
        ).length;

        if (!player.active &&
            active &&
            activeCount >= playerPageSeason.maxPlayers) {

            throw new Error(
                "Cannot reactivate player. Season capacity reached."
            );
        }

        setPlayerRequestInProgress(true);

        await saveSeasonPlayer(
            playerPageSeason.id,
            seasonPlayerId,
            fplEntryId,
            fplTeamName,
            active
        );

        saved = true;

        await loadPlayers();

        showPlayerPageMessage(
            `${player.players.name} saved successfully.`
        );

    }
    catch (error) {

        console.error("Unable to save player:", error);

        showPlayerPageMessage(
            saved
                ? "Player saved, but refresh failed. Reload the page."
                : error.message || "Unable to save player."
        );

    }
    finally {

        setPlayerRequestInProgress(false);
    }
}


// ====================== ADD PLAYER BUTTON ======================

async function addPlayer() {

    console.log("players.js: addPlayer Called");

    if (playerRequestInProgress || !playerPageSeason)
        return;

    const nameInput = document.getElementById("newPlayerName");
    const fplIdInput = document.getElementById("newPlayerFplId");
    const teamNameInput = document.getElementById("newPlayerTeamName");
    const message = document.getElementById("playerMessage");

    message.textContent = "";

    showPlayerPageMessage("");

    let saved = false;

    try {

        const name = nameInput.value.trim();

        if (!name || name.length > 100) {

            throw new Error(
                "Please enter a player name of 1–100 characters."
            );
        }

        const fplEntryId = readFplEntryId(fplIdInput);
        const fplTeamName = readFplTeamName(teamNameInput);

        const activeCount = playerPagePlayers.filter(
            player => player.active
        ).length;

        if (activeCount >= playerPageSeason.maxPlayers) {

            throw new Error("Season player capacity reached.");
        }

        setPlayerRequestInProgress(true);

        await addPlayerToSeason(
            playerPageSeason.id,
            name,
            fplEntryId,
            fplTeamName
        );

        saved = true;

        nameInput.value = "";
        fplIdInput.value = "";
        teamNameInput.value = "";

        closeAddPlayerForm();

        await loadPlayers();

        showPlayerPageMessage(
            `${name} added successfully.`
        );

    }
    catch (error) {

        console.error("Unable to add player:", error);

        if (saved) {

            showPlayerPageMessage(
                "Player added, but refresh failed. Reload the page."
            );
        }
        else {

            message.textContent =
                error.message || "Unable to add player.";
        }

    }
    finally {

        setPlayerRequestInProgress(false);
    }
}


// ======================== ADD PLAYER FORM ======================

function closeAddPlayerForm() {

    document.getElementById("playerAddSection").hidden = true;

    document.getElementById("showAddPlayerButton").textContent =
        "+ Add Player";

    document.getElementById("playerMessage").textContent = "";
}


function toggleAddPlayerForm() {

    console.log("players.js: toggleAddPlayerForm Called");

    if (playerRequestInProgress || !playerPageSeason)
        return;

    const section = document.getElementById("playerAddSection");
    const button = document.getElementById("showAddPlayerButton");

    if (!section.hidden) {

        closeAddPlayerForm();
        return;
    }

    const activeCount = playerPagePlayers.filter(
        player => player.active
    ).length;

    if (activeCount >= playerPageSeason.maxPlayers) {

        showPlayerPageMessage("Season player capacity reached.");
        return;
    }

    showPlayerPageMessage("");

    section.hidden = false;
    button.textContent = "Cancel";

    document.getElementById("newPlayerName").focus();
}


// ======================= SEASON SELECTOR =======================

function populateSeasonSelector(seasons, selectedSeasonId) {

    const selector = document.getElementById("seasonSelector");

    selector.replaceChildren();

    seasons.forEach(season => {

        const option = document.createElement("option");

        option.value = season.id;
        option.textContent = season.name;
        option.selected = season.id === selectedSeasonId;

        selector.appendChild(option);
    });

    selector.addEventListener("change", () => {

        const seasonId = Number(selector.value);

        window.location.href =
            `players.html?season=${seasonId}`;
    });
}


// ============================ START ============================

startupPlayers();
