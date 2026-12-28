let chipPageSeason = null;
let chipPagePlayers = [];
let chipPageData = [];

const CHIPS_PER_PLAYER = 8;


// =========================== STARTUP ===========================

async function startupChips() {

    console.log("chips.js: startupChips Called");

    const loggedIn = await requireLogin();

    if (!loggedIn)
        return;

    setActiveNavigation("chips");
    setupLogout();

    const messageElement =
        document.getElementById("chipPageMessage");

    messageElement.textContent = "";

    try {

        chipPageSeason = await getActiveSeason();

        document.getElementById("chipSeasonName")
            .textContent = chipPageSeason.name;

        const [players, chips] = await Promise.all([
            getSeasonPlayers(chipPageSeason.id),
            getSeasonChips(chipPageSeason.id)
        ]);

        chipPagePlayers = players;

        // Only include chips belonging to active season players.

        const activePlayerIds = new Set(
            chipPagePlayers.map(player => player.player_id)
        );

        chipPageData = chips.filter(
            chip => activePlayerIds.has(chip.player_id)
        );

        renderChipSummary();
        renderChipOverview();

        console.log("Chips page started successfully.");

    }
    catch (error) {

        console.error("Chips page startup failed:", error);

        messageElement.textContent =
            `Unable to load chip data: ${error.message}`;
    }
}


// ==================== GET CHIP DISPLAY NAME ====================

function getChipDisplayName(chip) {

    switch (chip) {

        case "WC":
            return "Wildcard";

        case "FH":
            return "Free Hit";

        case "BB":
            return "Bench Boost";

        case "TC":
            return "Triple Captain";

        default:
            return chip ?? "Unknown";
    }
}


// ===================== RENDER CHIP SUMMARY =====================

function renderChipSummary() {

    console.log("chips.js: renderChipSummary Called");

    // TOTAL CHIPS USED

    const chipsUsed = chipPageData.length;

    const totalAvailableChips =
        chipPagePlayers.length * CHIPS_PER_PLAYER;

    document.getElementById("chipsUsedCount").textContent =
        `${chipsUsed} / ${totalAvailableChips}`;


    // PLAYERS WHO HAVE USED A CHIP

    const playerIds = new Set(
        chipPageData.map(chip => chip.player_id)
    );

    document.getElementById("chipPlayersCount").textContent =
        `${playerIds.size} / ${chipPagePlayers.length}`;


    // LATEST CHIP

    const latestChipPlayerElement =
        document.getElementById("latestChipPlayer");

    const latestChipDetailsElement =
        document.getElementById("latestChipDetails");

    if (chipPageData.length === 0) {

        latestChipPlayerElement.textContent = "\u2014";

        latestChipDetailsElement.textContent =
            "No chips used yet";

        return;
    }


    // FIND LATEST CHIP BY GAMEWEEK

    const latestGameweek = Math.max(
        ...chipPageData.map(chip => chip.gameweek)
    );

    const latestChips = chipPageData.filter(
        chip => chip.gameweek === latestGameweek
    );


    // GET PLAYER NAMES

    const latestNames = [...new Set(
        latestChips.map(
            chip => chip.name ?? `Player ${chip.player_id}`
        )
    )];

    latestChipPlayerElement.textContent =
        latestNames.join(" / ");


    // DETAILS

    const latestChipNames = [...new Set(
        latestChips.map(
            chip => getChipDisplayName(chip.chip)
        )
    )];

    latestChipDetailsElement.textContent =
        `${latestChipNames.join(" / ")} \u00B7 GW${latestGameweek}`;
}


// ===================== RENDER CHIP OVERVIEW ====================

function renderChipOverview() {

    console.log("chips.js: renderChipOverview Called");

    const tbody =
        document.querySelector("#chipOverviewTable tbody");

    if (!tbody)
        return;

    tbody.replaceChildren();

    chipPagePlayers.forEach(player => {

        const playerId = player.player_id;

        const playerName =
            player.players?.name ?? "Unknown";

        const chips = chipPageData.filter(
            chip => chip.player_id === playerId
        );

        const row = document.createElement("tr");


        // PLAYER NAME

        const playerCell = document.createElement("td");

        const playerNameElement =
            document.createElement("strong");

        playerNameElement.textContent = playerName;

        playerCell.appendChild(playerNameElement);

        row.appendChild(playerCell);


        // CHIP COLUMNS

        for (const chipCode of ["WC", "FH", "BB", "TC"]) {

            const chipCell = document.createElement("td");

            chipCell.appendChild(
                getChipGameweek(chips, chipCode)
            );

            row.appendChild(chipCell);
        }

        tbody.appendChild(row);
    });
}


// ====================== GET GAMEWEEK CHIP ======================

function getChipGameweek(chips, chipCode) {

    const matches = chips
        .filter(chip => chip.chip === chipCode)
        .sort((a, b) => a.gameweek - b.gameweek);

    const fragment = document.createDocumentFragment();

    for (let index = 0; index < 2; index++) {

        const chipSet = document.createElement("div");

        chipSet.className = "chip-set";

        const setLabel = document.createElement("span");

        setLabel.textContent = `Set ${index + 1}`;

        const gameweekElement =
            document.createElement("strong");

        gameweekElement.textContent = matches[index]
            ? `GW${matches[index].gameweek}`
            : "\u2014";

        chipSet.appendChild(setLabel);
        chipSet.appendChild(gameweekElement);

        fragment.appendChild(chipSet);
    }

    return fragment;
}


// ============================ START ============================

startupChips();