
// ====================== PAGE STATE ======================

let scorePageSeason = null;
let scorePagePlayers = [];

let selectedGameweek = null;

let gameweekScores = [];
let gameweekChips = [];

let scoreRequestId = 0;
let scoreLoading = false;
let scoreDataLoaded = false;
let scoreSaving = false;

const dirtyScoreRows = new Set();

// ====================== IMPORT JOB STATE ======================

let activeImportJob = null;

let resultsImportPreview = null;
let selectionsImportPreview = null;
let importEligibility = null;
let eligibilityLoading = false;
let initialImportSelection = true;
let seasonGameweeks = new Map();
let gameweekStatusRequest = 0;

const IMPORT_WORKFLOWS = Object.freeze({
    selections: {
        selector: "selectionsGameweekSelector",
        preview: "previewSelectionsButton",
        confirm: "confirmSelectionsButton",
        timestamp: "selectionsLastImported",
        timestampField: "selections_last_imported_at",
        reason: "selectionsEligibility",
        label: "captain and chip selections"
    },
    results: {
        selector: "resultsGameweekSelector",
        preview: "previewResultsButton",
        confirm: "confirmResultsButton",
        timestamp: "resultsLastImported",
        timestampField: "results_last_imported_at",
        reason: "resultsEligibility",
        label: "final gameweek results"
    }
});

let importSubmitting = false;
let importMonitoring = false;
let importStateReady = false;

const IMPORT_POLL_INTERVAL_MS = 1000;
const IMPORT_RETRY_INTERVAL_MS = 5000;

let importPollTimer = null;
let importMonitorGeneration = 0;

// ====================== IMPORT HISTORY STATE ======================

const IMPORT_HISTORY_LIMIT = 20;

let importHistoryLoading = false;
let importHistoryJobs = [];

let importResultLoading = false;
let scoreSessionExpired = false;

// ====================== INITIALISATION ======================

document.addEventListener("DOMContentLoaded", initialiseScoresPage);


async function initialiseScoresPage() {

    try {

        if (!await requireLogin()) {
            return;
        }

        setActiveNavigation("scores");

        setupLogout();

        await loadScoreSeason();
        if (scoreSessionExpired) return;

        setupScorePageEvents();

        setupImportEvents();
        setupImportHistoryEvents();

        updateImportControls();

        if (selectedGameweek !== null) {

            await loadGameweekScores(
                selectedGameweek
            );

        }

        await refreshImportEligibility();
        if (scoreSessionExpired) return;
        await recoverActiveImportJob();
        await loadImportHistory();

    } catch (error) {

        if (handleScoreSessionError(error)) {
            return;
        }

        console.error(
            "Score page initialisation failed:",
            error
        );

        importStateReady = false;

        updateImportControls();
        updateScoreEditingControls();

        setScoreMessage(
            "scorePageMessage",
            error.message,
            "error"
        );

    }

}


// ====================== MESSAGES ======================

function setScoreMessage(elementId, message = "", type = "") {

    const element = document.getElementById(elementId);

    element.textContent = message;

    element.className = type
        ? `score-message-${type}`
        : "";

}


// ====================== DATE FORMATTING ======================

function formatScoreTimestamp(value) {

    if (!value) {
        return "Never";
    }

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) {
        return "Unavailable";
    }

    return new Intl.DateTimeFormat("en-GB", {
        dateStyle: "medium",
        timeStyle: "short"
    }).format(date);

}


// ====================== SEASON DATA ======================

async function loadScoreSeason() {

    const season = await getActiveSeason();
    const players = await getAllSeasonPlayers(season.id);

    if (scorePageSeason && scorePageSeason.id !== season.id) {
        selectedGameweek = null;
        importEligibility = null;
        initialImportSelection = true;
        seasonGameweeks = new Map();
        invalidateImportPreviews();
    }

    scorePageSeason = season;
    scorePagePlayers = players;

    document.getElementById("scoreSeasonName").textContent = season.name;
    document.getElementById("scoreCurrentGameweek").textContent =
        season.currentGameweek;
    document.getElementById("scoreActivePlayerCount").textContent =
        players.filter(player => player.active).length;

    populateScoreGameweekSelectors();
    await refreshSeasonGameweeks();
}

async function refreshSeasonGameweeks() {
    const seasonId = scorePageSeason.id;
    const request = ++gameweekStatusRequest;

    try {
        const rows = await getSeasonGameweeks(seasonId);
        if (request !== gameweekStatusRequest || scorePageSeason.id !== seasonId) {
            return;
        }
        if (!Array.isArray(rows) || rows.some(row => row.season_id !== seasonId)) {
            throw new Error("Invalid gameweek status response.");
        }
        seasonGameweeks = new Map(rows.map(row => [row.gameweek, row]));
    } catch (error) {
        if (request !== gameweekStatusRequest) return;
        seasonGameweeks = new Map();
        if (handleScoreSessionError(error)) return;
        console.error("Gameweek status retrieval failed:", error);
    }

    if (scoreDataLoaded) renderGameweekStatus();
    updateImportControls();
}


// ====================== GAMEWEEK SELECTORS ======================

function populateScoreGameweekSelectors() {

    const total = scorePageSeason.totalGameweeks;
    const current = Math.min(total, Math.max(1, scorePageSeason.currentGameweek));
    const scoreSelector = document.getElementById("gameweekSelector");

    function populate(selector, previous) {
        selector.replaceChildren();
        for (let gameweek = 1; gameweek <= total; gameweek++) {
            selector.add(new Option(`Gameweek ${gameweek}`, String(gameweek)));
        }
        const value = Number.isInteger(previous) && previous >= 1 && previous <= total
            ? previous : current;
        selector.value = String(value);
        return value;
    }

    selectedGameweek = populate(scoreSelector, selectedGameweek);
    for (const workflow of Object.values(IMPORT_WORKFLOWS)) {
        const selector = document.getElementById(workflow.selector);
        populate(selector, initialImportSelection ? null : Number(selector.value));
    }

    updateScoreEditingControls();
}


// ====================== PAGE EVENTS ======================


function setupScorePageEvents() {

    document.getElementById("gameweekSelector")
        .addEventListener("change", async event => {

            if (!confirmDiscardScoreChanges()) {

                event.target.value =
                    String(selectedGameweek);

                return;

            }

            await loadGameweekScores(
                Number(event.target.value)
            );

        });

    document.getElementById("showInactivePlayers")
        .addEventListener("change", event => {

            if (scoreLoading || !scoreDataLoaded) {
                return;
            }

            if (!confirmDiscardScoreChanges()) {

                event.target.checked =
                    !event.target.checked;

                return;

            }

            renderScoreTable();

        });

    document.getElementById("refreshScoresButton")
        .addEventListener("click", async () => {

            if (!confirmDiscardScoreChanges()) {
                return;
            }

            if (selectedGameweek !== null) {

                await Promise.all([
                    loadGameweekScores(selectedGameweek),
                    refreshSeasonGameweeks()
                ]);

            }

        });

    window.addEventListener("beforeunload", event => {

        if (hasUnsavedScoreChanges() || scoreSaving) {

            event.preventDefault();
            event.returnValue = "";

        }

    });

}

// ====================== SCORE RETRIEVAL ======================

async function loadGameweekScores(gameweek) {

    if (
        !scorePageSeason ||
        !Number.isInteger(gameweek) ||
        gameweek < 1 ||
        gameweek > scorePageSeason.totalGameweeks
    ) {
        return;
    }

    const requestId = ++scoreRequestId;

    selectedGameweek = gameweek;
    scoreLoading = true;
    scoreDataLoaded = false;

    gameweekScores = [];
    gameweekChips = [];

    clearScoreTable();
    resetGameweekStatus();

    setScoreMessage(
        "scoreTableMessage",
        `Loading gameweek ${gameweek}...`
    );

    document.getElementById("refreshScoresButton")
        .disabled = true;

    try {

        const [scores, chips] = await Promise.all([

            getGameweekScores(
                scorePageSeason.id,
                gameweek
            ),

            getGameweekChips(
                scorePageSeason.id,
                gameweek
            )

        ]);

        if (requestId !== scoreRequestId) {
            return;
        }

        gameweekScores = scores;
        gameweekChips = chips;

        scoreLoading = false;
        scoreDataLoaded = true;

        renderScoreTable();
        renderGameweekStatus();

        if (gameweek > scorePageSeason.currentGameweek) {

            setScoreMessage(
                "scoreTableMessage",
                "This gameweek is beyond the current imported gameweek.",
                "warning"
            );

        } else {

            setScoreMessage("scoreTableMessage");

        }

    } catch (error) {

        if (requestId !== scoreRequestId) {
            return;
        }

        if (handleScoreSessionError(error)) {
            return;
        }

        console.error("Gameweek retrieval failed:", error);
        scoreDataLoaded = false;

        clearScoreTable();
        resetGameweekStatus();

        setScoreMessage(
            "scoreTableMessage",
            error.message,
            "error"
        );

    } finally {

        if (requestId === scoreRequestId) {

            scoreLoading = false;

            updateScoreEditingControls();

        }

    }

}


// ====================== TABLE HELPERS ======================

function clearScoreTable() {

    dirtyScoreRows.clear();

    document.querySelector("#scoreManagementTable tbody")
        .replaceChildren();

}

function createScoreCell(row, value, className = "") {

    const cell = document.createElement("td");

    cell.textContent = value;

    if (className) {
        cell.className = className;
    }

    row.appendChild(cell);

    return cell;

}

function hasImportedScore(score) {
    return Boolean(score && score.fpl_imported === true);
}


// ====================== SCORE TABLE ======================

function renderScoreTable() {

    dirtyScoreRows.clear();

    const tbody =
        document.querySelector("#scoreManagementTable tbody");

    tbody.replaceChildren();

    const showInactive =
        document.getElementById("showInactivePlayers").checked;

    const scoresByPlayer = new Map(
        gameweekScores.map(score => [
            score.player_id,
            score
        ])
    );

    const players = scorePagePlayers
        .filter(player => showInactive || player.active)
        .sort((a, b) => {

            const scoreA = scoresByPlayer.get(a.player_id);
            const scoreB = scoresByPlayer.get(b.player_id);

            const pointsA = scoreA?.fpl_points ?? 0;
            const pointsB = scoreB?.fpl_points ?? 0;

            return (
                pointsB - pointsA ||
                a.players.name.localeCompare(b.players.name)
            );

        });

    if (players.length === 0) {

        const row = document.createElement("tr");

        const cell = createScoreCell(
            row,
            "No players to display."
        );

        cell.colSpan = 8;

        tbody.appendChild(row);

        return;

    }

    for (const player of players) {

        const score = scoresByPlayer.get(player.player_id);

        const imported = hasImportedScore(score);

        const points = score?.fpl_points ?? 0;
        const adjustment = score?.adjustment ?? 0;
        const transferCost = score?.transfer_cost ?? 0;

        const adjustedPoints = points + adjustment;
        const netPoints = adjustedPoints - transferCost;

        const row = document.createElement("tr");

        row.dataset.playerId = String(player.player_id);
        row.dataset.gameweek = String(selectedGameweek);

        row.dataset.originalAdjustment = String(adjustment);
        row.dataset.originalNote = (score?.note ?? "").trim();
        row.dataset.fplPoints = String(points);
        row.dataset.transferCost = String(transferCost);
        row.dataset.hasScore = String(Boolean(score));

        if (adjustment !== 0) {

            row.classList.add("score-adjusted-row");

        }

        if (!player.active) {

            row.classList.add("score-inactive-row");

        }

        // PLAYER

        const playerCell = createScoreCell(
            row,
            player.players.name
        );

        const details = [];

        if (!player.active) {
            details.push("Inactive");
        }

        if (!score) {
            details.push("No score record");
        } else if (!imported) {
            details.push("Not imported");
        }

        if (details.length > 0) {

            const detail = document.createElement("small");

            detail.className = "score-player-detail";
            detail.textContent = details.join(" | ");

            playerCell.appendChild(detail);

        }

        // FPL POINTS

        createScoreCell(
            row,
            imported ? points : "-",
            imported ? "" : "score-missing"
        );

        // ADJUSTMENT

        const adjustmentCell = createScoreCell(row, "");

        const adjustmentInput =
            document.createElement("input");

        adjustmentInput.type = "number";
        adjustmentInput.className = "score-adjustment";
        adjustmentInput.value = String(adjustment);

        adjustmentInput.min = "-2147483648";
        adjustmentInput.max = "2147483647";
        adjustmentInput.step = "1";

        adjustmentInput.disabled =
            !canEditSelectedGameweek() || scoreSaving;

        adjustmentInput.setAttribute(
            "aria-label",
            `Adjustment for ${player.players.name}`
        );

        adjustmentCell.appendChild(adjustmentInput);

        // ADJUSTED POINTS

        createScoreCell(
            row,
            score ? adjustedPoints : "-",
            "score-total"
        );

        // TRANSFER COST

        createScoreCell(
            row,
            imported ? transferCost : "-",
            imported ? "" : "score-missing"
        );

        // NET POINTS

        createScoreCell(
            row,
            score ? netPoints : "-",
            "score-net"
        );

        // NOTE

        const noteCell = createScoreCell(row, "");

        const noteInput = document.createElement("input");

        noteInput.type = "text";
        noteInput.className = "score-note";
        noteInput.value = score?.note ?? "";
        noteInput.maxLength = 1000;
        noteInput.disabled =
            !canEditSelectedGameweek() || scoreSaving;

        noteInput.setAttribute(
            "aria-label",
            `Note for ${player.players.name}`
        );

        noteCell.appendChild(noteInput);

        // SAVE BUTTON

        const actionCell = createScoreCell(row, "");

        const saveButton = document.createElement("button");

        saveButton.type = "button";
        saveButton.className = "save-score-button";
        saveButton.textContent = "Save";
        saveButton.disabled = true;

        saveButton.setAttribute(
            "aria-label",
            `Save score for ${player.players.name}`
        );

        actionCell.appendChild(saveButton);

        adjustmentInput.addEventListener("input", () => {

            updateScoreRowState(row);

        });

        noteInput.addEventListener("input", () => {

            updateScoreRowState(row);

        });

        saveButton.addEventListener("click", async () => {

            await saveScoreRow(row);

        });

        tbody.appendChild(row);

    }

}


// ====================== GAMEWEEK STATUS ======================

function resetGameweekStatus() {

    document.getElementById("gameweekPublicationStatus").textContent = "-";
    document.getElementById("gameweekSelectionsStatus").textContent = "-";

    document.getElementById("gameweekScoreStatus")
        .textContent = "-";

    document.getElementById("gameweekCaptainStatus")
        .textContent = "-";

    document.getElementById("gameweekCaptainMissing")
        .textContent = "";

    document.getElementById("gameweekChipStatus")
        .textContent = "-";

}

function renderGameweekStatus() {

    const activePlayers = scorePagePlayers.filter(
        player => player.active
    );

    const activePlayerIds = new Set(
        activePlayers.map(player => player.player_id)
    );

    const scoresByPlayer = new Map(
        gameweekScores.map(score => [
            score.player_id,
            score
        ])
    );

    const importedPlayers = activePlayers.filter(player =>

        hasImportedScore(
            scoresByPlayer.get(player.player_id)
        )

    );

    const missingCaptains = activePlayers.filter(player => {

        const score = scoresByPlayer.get(player.player_id);

        return !(
            hasImportedScore(score) &&
            score.captain_name &&
            score.captain_points != null &&
            score.captain_multiplier != null
        );

    });

    const activeChips = gameweekChips.filter(chip =>
        activePlayerIds.has(chip.player_id)
    );

    const totalPlayers = activePlayers.length;

    document.getElementById("gameweekScoreStatus")
        .textContent =
            `${importedPlayers.length} / ${totalPlayers} imported`;

    document.getElementById("gameweekCaptainStatus")
        .textContent =
            `${totalPlayers - missingCaptains.length} / ${totalPlayers} imported`;

    document.getElementById("gameweekCaptainMissing")
        .textContent = missingCaptains.length > 0
            ? `Missing: ${missingCaptains.map(
                player => player.players.name
            ).join(", ")}`
            : "";

    const state = seasonGameweeks.get(selectedGameweek);
    const publication = state?.results_status;
    const labels = {
        pending: "Pending",
        legacy: "Legacy results",
        published: "Published"
    };

    document.getElementById("gameweekPublicationStatus").textContent =
        labels[publication] ?? "Unavailable";
    document.getElementById("gameweekSelectionsStatus").textContent =
        !state ? "Unavailable" :
        state.selections_last_imported_at
            ? "Imported " + formatScoreTimestamp(state.selections_last_imported_at)
            : publication === "legacy"
                ? "Not recorded by new workflow"
                : "Not imported";

    const chipLabel = publication === "published" ? " confirmed" :
        publication === "legacy" ? " (legacy)" :
        publication === "pending" && state.selections_last_imported_at
            ? " provisional" : " recorded";

    document.getElementById("gameweekChipStatus").textContent =
        String(activeChips.length) + chipLabel;

}


// ====================== MANUAL SCORE ADJUSTMENTS ======================

function canEditSelectedGameweek() {

    return Boolean(
        scorePageSeason &&
        scoreDataLoaded &&
        !scoreLoading &&
        importStateReady &&
        !scoreSessionExpired &&
        !isImportBusy() &&
        selectedGameweek !== null &&
        selectedGameweek >= 1 &&
        selectedGameweek <= scorePageSeason.currentGameweek
    );

}

function readScoreAdjustment(input) {

    const value = input.value.trim();

    if (!/^-?\d+$/.test(value)) {
        return null;
    }

    const adjustment = Number(value);

    if (
        !Number.isInteger(adjustment) ||
        adjustment < -2147483648 ||
        adjustment > 2147483647
    ) {
        return null;
    }

    return adjustment;

}

function hasUnsavedScoreChanges() {

    return dirtyScoreRows.size > 0;

}

function confirmDiscardScoreChanges() {

    if (scoreSaving) {
        return false;
    }

    if (!hasUnsavedScoreChanges()) {
        return true;
    }

    return window.confirm(
        "You have unsaved score adjustments or notes. " +
        "Discard these changes?"
    );

}

function updateScoreRowState(row) {

    const adjustmentInput =
        row.querySelector(".score-adjustment");

    const noteInput =
        row.querySelector(".score-note");

    const saveButton =
        row.querySelector(".save-score-button");

    const adjustment =
        readScoreAdjustment(adjustmentInput);

    const note = noteInput.value.trim();

    const originalAdjustment =
        Number(row.dataset.originalAdjustment);

    const originalNote =
        row.dataset.originalNote;

    const points =
        Number(row.dataset.fplPoints);

    const transferCost =
        Number(row.dataset.transferCost);

    const valid = (
        adjustment !== null &&
        note.length <= 1000
    );

    const changed = (
        adjustment !== originalAdjustment ||
        note !== originalNote
    );

    if (changed) {

        dirtyScoreRows.add(row);

    } else {

        dirtyScoreRows.delete(row);

    }

    adjustmentInput.setCustomValidity(
        adjustment === null
            ? "Enter a valid whole number."
            : ""
    );

    noteInput.setCustomValidity(
        note.length > 1000
            ? "Notes must not exceed 1000 characters."
            : ""
    );

    const displayTotals = (
        row.dataset.hasScore === "true" ||
        changed
    );

    row.querySelector(".score-total").textContent =
        valid && displayTotals
            ? String(points + adjustment)
            : "-";

    row.querySelector(".score-net").textContent =
        valid && displayTotals
            ? String(points + adjustment - transferCost)
            : "-";

    row.classList.toggle(
        "score-adjusted-row",
        adjustment !== null && adjustment !== 0
    );

    saveButton.disabled = !(
        canEditSelectedGameweek() &&
        valid &&
        changed &&
        !scoreSaving
    );

}


function updateScoreEditingControls() {

    const editable =
        canEditSelectedGameweek() && !scoreSaving;

    document.querySelectorAll(
        "#scoreManagementTable tbody tr[data-player-id]"
    ).forEach(row => {

        row.querySelector(".score-adjustment")
            .disabled = !editable;

        row.querySelector(".score-note")
            .disabled = !editable;

        updateScoreRowState(row);

    });

    const controlsLocked =
        scoreSaving || !importStateReady;

    document.getElementById("gameweekSelector")
        .disabled = controlsLocked;

    document.getElementById("showInactivePlayers")
        .disabled = controlsLocked;

    document.getElementById("refreshScoresButton")
        .disabled = controlsLocked || scoreLoading;

}


async function saveScoreRow(row) {

    if (
        scoreSaving ||
        !canEditSelectedGameweek() ||
        !dirtyScoreRows.has(row) ||
        !row.isConnected
    ) {
        return;
    }

    const playerId = Number(row.dataset.playerId);
    const gameweek = Number(row.dataset.gameweek);
    const seasonId = scorePageSeason.id;

    if (gameweek !== selectedGameweek) {
        return;
    }

    const adjustmentInput =
        row.querySelector(".score-adjustment");

    const noteInput =
        row.querySelector(".score-note");

    const saveButton =
        row.querySelector(".save-score-button");

    const adjustment =
        readScoreAdjustment(adjustmentInput);

    const note = noteInput.value.trim();

    if (adjustment === null) {

        adjustmentInput.reportValidity();

        return;

    }

    if (note.length > 1000) {

        noteInput.reportValidity();

        return;

    }

    const player = scorePagePlayers.find(
        item => item.player_id === playerId
    );

    const playerName =
        player?.players.name ?? `Player ${playerId}`;

    scoreSaving = true;

    invalidateImportPreviews();
    updateScoreEditingControls();

    saveButton.textContent = "Saving...";

    setScoreMessage(
        "scoreTableMessage",
        `Saving adjustment for ${playerName}...`
    );

    try {

        const savedScore = await saveGameweekScore(
            seasonId,
            playerId,
            gameweek,
            adjustment,
            note || null
        );

        const existingIndex = gameweekScores.findIndex(
            score => score.player_id === playerId
        );

        if (existingIndex >= 0) {

            gameweekScores[existingIndex] = savedScore;

        } else {

            gameweekScores.push(savedScore);

        }

        row.dataset.originalAdjustment =
            String(savedScore.adjustment);

        row.dataset.originalNote =
            savedScore.note ?? "";

        row.dataset.fplPoints =
            String(savedScore.fpl_points);

        row.dataset.transferCost =
            String(savedScore.transfer_cost);

        row.dataset.hasScore = "true";

        adjustmentInput.value =
            String(savedScore.adjustment);

        noteInput.value =
            savedScore.note ?? "";

        const imported = hasImportedScore(savedScore);

        row.cells[1].textContent =
            imported ? savedScore.fpl_points : "-";

        row.cells[1].classList.toggle(
            "score-missing",
            !imported
        );

        row.cells[4].textContent =
            imported ? savedScore.transfer_cost : "-";

        row.cells[4].classList.toggle(
            "score-missing",
            !imported
        );

        const playerCell = row.cells[0];

        playerCell.textContent = playerName;

        const details = [];

        if (player && !player.active) {
            details.push("Inactive");
        }

        if (!imported) {
            details.push("Not imported");
        }

        if (details.length > 0) {

            const detail = document.createElement("small");

            detail.className = "score-player-detail";
            detail.textContent = details.join(" | ");

            playerCell.appendChild(detail);

        }

        dirtyScoreRows.delete(row);

        renderGameweekStatus();

        setScoreMessage(
            "scoreTableMessage",
            `Adjustment and note saved for ${playerName}.`,
            "success"
        );

    } catch (error) {

        if (handleScoreSessionError(error)) {
            return;
        }

        console.error("Score adjustment save failed:", error);

        setScoreMessage(
            "scoreTableMessage",
            `Unable to save ${playerName}: ${error.message}`,
            "error"
        );

    } finally {

        scoreSaving = false;

        saveButton.textContent = "Save";

        updateScoreEditingControls();
        updateImportControls();

    }

}

// ====================== IMPORT JOB SUBMISSION ======================

function isImportBusy() {

    return Boolean(
        importSubmitting ||
        importMonitoring ||
        (
            activeImportJob &&
            ["queued", "running"].includes(
                activeImportJob.status
            )
        )
    );

}

function getSelectedImportGameweek(jobType) {
    const workflow = IMPORT_WORKFLOWS[jobType];
    if (!Object.hasOwn(IMPORT_WORKFLOWS, jobType) || !scorePageSeason) return null;
    const value = Number(document.getElementById(workflow.selector).value);
    return Number.isInteger(value) && value >= 1 &&
        value <= scorePageSeason.totalGameweeks ? value : null;
}

function validateEligibilityResponse(response) {
    if (!scorePageSeason || response?.season_id !== scorePageSeason.id ||
        response.database_gameweek !== scorePageSeason.currentGameweek ||
        response.total_gameweeks !== scorePageSeason.totalGameweeks ||
        !Array.isArray(response.gameweeks)) {
        throw new Error("The active season or database gameweek changed. Refresh the page.");
    }
    return response;
}

function getEligibilityRow(jobType, gameweek = getSelectedImportGameweek(jobType)) {
    if (!Object.hasOwn(IMPORT_WORKFLOWS, jobType) || !scorePageSeason ||
        importEligibility?.season_id !== scorePageSeason.id ||
        importEligibility.database_gameweek !== scorePageSeason.currentGameweek) {
        return null;
    }
    return importEligibility.gameweeks.find(row => row.gameweek === gameweek) ?? null;
}

function isGameweekEligible(jobType, gameweek) {
    return getEligibilityRow(jobType, gameweek)?.[jobType + "_eligible"] === true;
}

function selectInitialImportGameweeks() {
    if (!initialImportSelection || !importEligibility) return;
    const rows = importEligibility.gameweeks;
    const current = rows.find(row => row.is_current === true);
    const completed = rows.filter(row => row.results_eligible === true)
        .sort((a, b) => b.gameweek - a.gameweek)[0];
    const early = rows.find(row => row.selections_eligible === true) ?? current;

    for (const [type, row] of [["selections", early], ["results", completed ?? current]]) {
        if (row && Number.isInteger(row.gameweek) && row.gameweek >= 1 &&
            row.gameweek <= scorePageSeason.totalGameweeks) {
            document.getElementById(IMPORT_WORKFLOWS[type].selector).value =
                String(row.gameweek);
        }
    }
    initialImportSelection = false;
}

async function refreshImportEligibility() {
    if (eligibilityLoading || scoreSessionExpired || !scorePageSeason) return;

    eligibilityLoading = true;
    importEligibility = null;
    invalidateImportPreviews();

    setScoreMessage("eligibilityMessage", "Checking official FPL eligibility...");

    try {
        importEligibility = validateEligibilityResponse(await getImportEligibility());
        selectInitialImportGameweeks();
        setScoreMessage("eligibilityMessage",
            "Official FPL eligibility checked: " +
            formatScoreTimestamp(importEligibility.checked_at));
    } catch (error) {
        importEligibility = null;
        if (handleScoreSessionError(error)) return;
        console.error("Import eligibility retrieval failed:", error);
        setScoreMessage("eligibilityMessage",
            "Import eligibility unavailable: " + error.message, "warning");
    } finally {
        eligibilityLoading = false;
        updateImportControls();
    }
}

function isValidImportPreview(job, jobType, gameweek = null) {
    const preview = job?.result?.preview;
    return Boolean(
        Object.hasOwn(IMPORT_WORKFLOWS, jobType) &&
        scorePageSeason &&
        gameweek !== null &&
        job?.status === "succeeded" &&
        job.mode === "preview" &&
        job.job_type === jobType &&
        job.season_id === scorePageSeason.id &&
        job.gameweek === gameweek &&
        preview?.ready_to_import === true &&
        preview.database_gameweek === scorePageSeason.currentGameweek &&
        preview.gameweek === gameweek &&
        (preview.season_id == null || preview.season_id === scorePageSeason.id) &&
        preview.chip_removal_count === 0 &&
        isGameweekEligible(jobType, gameweek)
    );
}

function invalidateImportPreviews() {
    resultsImportPreview = null;
    selectionsImportPreview = null;
    updateImportControls();
}

function updateImportControls() {
    const available = Boolean(
        scorePageSeason &&
        importStateReady &&
        !isImportBusy() &&
        !scoreSaving &&
        !importResultLoading &&
        !scoreSessionExpired
    );

    for (const [type, workflow] of Object.entries(IMPORT_WORKFLOWS)) {
        const gameweek = getSelectedImportGameweek(type);
        const row = getEligibilityRow(type, gameweek);
        const eligible = row?.[type + "_eligible"] === true;
        const preview = type === "results" ? resultsImportPreview : selectionsImportPreview;
        const ready = available && !eligibilityLoading && eligible;

        document.getElementById(workflow.selector).disabled =
            !available || eligibilityLoading;
        document.getElementById(workflow.preview).disabled = !ready;
        document.getElementById(workflow.confirm).disabled =
            !(ready && isValidImportPreview(preview, type, gameweek));

        const state = seasonGameweeks.get(gameweek);
        document.getElementById(workflow.timestamp).textContent =
            !state ? "Unavailable" :
            state.results_status === "legacy" && !state[workflow.timestampField]
                ? "Not recorded (legacy)" : formatScoreTimestamp(state[workflow.timestampField]);
        const reason = document.getElementById(workflow.reason);
        reason.textContent = eligible ? "Eligible for import." :
            row?.[type + "_reason"] ??
            (eligibilityLoading ? "Checking eligibility..." : "Eligibility unavailable.");
    }

    document.getElementById("refreshEligibilityButton").disabled =
        !available || eligibilityLoading;

    updateImportHistoryControls();
    document.getElementById("dismissImportResultButton").disabled =
        isImportBusy() || importResultLoading || !importStateReady || scoreSessionExpired;
}

function setupImportEvents() {
    for (const [type, workflow] of Object.entries(IMPORT_WORKFLOWS)) {
        document.getElementById(workflow.preview).addEventListener("click", () =>
            startImportOperation(type, "preview"));
        document.getElementById(workflow.confirm).addEventListener("click", () =>
            startImportOperation(type, "import"));
        document.getElementById(workflow.selector).addEventListener("change", () => {
            initialImportSelection = false;
            const hadPreview = Boolean(resultsImportPreview || selectionsImportPreview);
            invalidateImportPreviews();
            if (hadPreview) {
                dismissImportResults();
                setScoreMessage("scorePageMessage",
                    "Gameweek changed. Run a new preview before confirming an import.",
                    "warning");
            }
        });
    }

    document.getElementById("refreshEligibilityButton").addEventListener("click", async () => {
        if (isImportBusy() || !importStateReady || eligibilityLoading ||
            scoreSaving || importResultLoading || scoreSessionExpired) return;
        await Promise.all([refreshImportEligibility(), refreshSeasonGameweeks()]);
    });
}

async function startImportOperation(jobType, mode) {

    if (
        !scorePageSeason ||
        !importStateReady ||
        isImportBusy() ||
        importResultLoading ||
        scoreSessionExpired ||
        scoreSaving ||
        eligibilityLoading ||
        !Object.hasOwn(IMPORT_WORKFLOWS, jobType) ||
        !["preview", "import"].includes(mode)
    ) {
        return;
    }

    const seasonId = scorePageSeason.id;

    const gameweek = getSelectedImportGameweek(jobType);

    if (gameweek === null || !isGameweekEligible(jobType, gameweek)) {
        return;
    }

    if (hasUnsavedScoreChanges()) {

        setScoreMessage(
            "scorePageMessage",
            "Save or discard your outstanding score " +
            "adjustments before starting an import operation.",
            "warning"
        );

        return;

    }

    if (mode === "import") {

        const preview = jobType === "results"
            ? resultsImportPreview
            : selectionsImportPreview;

        if (!isValidImportPreview(
            preview,
            jobType,
            gameweek
        )) {

            setScoreMessage(
                "scorePageMessage",
                "A new successful preview is required.",
                "warning"
            );

            return;

        }

        const operation = IMPORT_WORKFLOWS[jobType].label +
            ` for gameweek ${gameweek}`;

        const confirmed = window.confirm(
            `Import ${operation} for ` +
            `${scorePageSeason.name}?\n\n` +
            "The backend will retrieve and validate " +
            "the latest FPL data again before saving.\n\n" +
            "Do you want to continue?"
        );

        if (!confirmed) {
            return;
        }

    }

    importSubmitting = true;
    let submissionUncertain = false;
    let submissionAttempted = false;

    invalidateImportPreviews();
    updateScoreEditingControls();

    setScoreMessage(
        "scorePageMessage",
        "Submitting background job..."
    );

    try {

        const currentSeason = await getActiveSeason();

        if (
            currentSeason.id !== seasonId ||
            currentSeason.currentGameweek !==
                scorePageSeason.currentGameweek
        ) {

            throw new Error(
                "The active season or current gameweek " +
                "has changed. Refresh the page and " +
                "run a new preview."
            );

        }

        // Refresh advisory eligibility immediately before job submission.
        importEligibility = validateEligibilityResponse(await getImportEligibility());
        setScoreMessage("eligibilityMessage",
            "Official FPL eligibility checked: " +
            formatScoreTimestamp(importEligibility.checked_at));

        if (!isGameweekEligible(jobType, gameweek)) {
            throw new Error(getEligibilityRow(jobType, gameweek)?.[jobType + "_reason"] ||
                "The selected gameweek is no longer eligible.");
        }

        submissionAttempted = true;
        const job = await submitImportJob(
            jobType,
            mode,
            seasonId,
            gameweek,
            mode === "import"
        );

        activeImportJob = job;

        setScoreMessage(
            "scorePageMessage",
            "Background job submitted successfully.",
            "success"
        );

        startImportJobMonitoring(job);
        void loadImportHistory();

    } catch (error) {

        if (handleScoreSessionError(error)) {
            return;
        }

        console.error(
            "Import job submission failed:",
            error
        );

        if (!submissionAttempted) {
            importEligibility = null;
            setScoreMessage("eligibilityMessage",
                "Eligibility must be refreshed before another import.", "warning");
            setScoreMessage("scorePageMessage", error.message, "warning");
            return;
        }

        // A failed HTTP response does not necessarily
        // mean the server failed to create the job.
        // Require recovery before allowing another job.

        importStateReady = false;
        submissionUncertain = true;

        setScoreMessage(
            "scorePageMessage",
            `Unable to confirm job submission: ${error.message}. ` +
            "Checking for an active background job...",
            "warning"
        );

    } finally {

        importSubmitting = false;

        if (submissionUncertain) {

            await recoverActiveImportJob();
            await loadImportHistory();

            if (importStateReady && !isImportBusy()) {

                setScoreMessage(
                    "scorePageMessage",
                    "No active background job was found. " +
                    "Check import history before trying again. " +
                    "A new preview is required.",
                    "warning"
                );

            }

        }

        updateImportControls();
        updateScoreEditingControls();

    }

}

// ====================== IMPORT JOB MONITORING ======================

function isTerminalImportJob(job) {

    return Boolean(
        job &&
        ["succeeded", "failed", "interrupted"]
            .includes(job.status)
    );

}

function formatImportJobOperation(job) {
    const operations = {
        scores: "Season scores (legacy)",
        captains: `Captains and chips (legacy) - GW ${job.gameweek}`,
        selections: `Captain and chip selections - GW ${job.gameweek}`,
        results: `Final gameweek results - GW ${job.gameweek}`
    };
    const operation = operations[job.job_type] ?? job.job_type;
    const mode = job.mode === "preview" ? "Preview" : "Import";
    return `${operation} - ${mode}`;
}

function formatImportJobStage(stage) {

    if (!stage) {
        return "-";
    }

    return stage
        .split("_")
        .map(word =>
            word.charAt(0).toUpperCase() +
            word.slice(1)
        )
        .join(" ");

}

function renderImportJobStatus(job) {

    const panel =
        document.getElementById("fplImportStatus");

    panel.hidden = false;

    document.getElementById("fplImportStatusTitle")
        .textContent = formatImportJobOperation(job);

    const status =
        document.getElementById("importJobStatus");

    status.textContent =
        formatImportJobStage(job.status);

    status.className =
        `import-job-status import-job-status-${job.status}`;

    document.getElementById("importJobOperation")
        .textContent = formatImportJobOperation(job);

    document.getElementById("importJobStage")
        .textContent = formatImportJobStage(job.stage);

    const total = job.total_players ?? 0;
    const processed = job.processed_players ?? 0;

    document.getElementById("importJobProgressText")
        .textContent = `${processed} / ${total} players`;

    const progress =
        document.getElementById("importJobProgress");

    if (total > 0) {

        progress.value = Math.min(
            100,
            Math.max(0, processed / total * 100)
        );

    } else if (isTerminalImportJob(job)) {

        progress.value = 0;

    } else {

        progress.removeAttribute("value");

    }

    document.getElementById("importJobMessage")
        .textContent = job.message ?? "";

    const errorElement =
        document.getElementById("importJobError");

    const errorMessage = job.error_message ||
        (
            job.status === "interrupted"
                ? "The background job was interrupted."
                : job.status === "failed"
                    ? "The background job failed."
                    : ""
        );

    errorElement.textContent = errorMessage;
    errorElement.hidden = !errorMessage;

    document.getElementById("dismissImportResultButton")
        .disabled = (
            !isTerminalImportJob(job) ||
            importMonitoring
        );

}

function stopImportJobMonitoring() {

    importMonitorGeneration++;

    if (importPollTimer !== null) {

        window.clearTimeout(importPollTimer);

        importPollTimer = null;

    }

    importMonitoring = false;

}

function startImportJobMonitoring(job) {

    stopImportJobMonitoring();

    activeImportJob = job;
    importMonitoring = true;

    document.getElementById("fplImportSummary")
        .replaceChildren();

    document.getElementById("fplImportPlayers")
        .replaceChildren();

    renderImportJobStatus(job);

    updateImportControls();
    updateScoreEditingControls();

    const generation = importMonitorGeneration;

    void pollImportJob(job.id, generation);

}

async function pollImportJob(jobId, generation) {

    if (generation !== importMonitorGeneration) {
        return;
    }

    importPollTimer = null;

    try {

        const job = await getImportJob(jobId);

        if (generation !== importMonitorGeneration) {
            return;
        }

        activeImportJob = job;

        renderImportJobStatus(job);

        if (isTerminalImportJob(job)) {

            stopImportJobMonitoring();

            renderImportJobStatus(job);

            await handleCompletedImportJob(job);

            return;

        }

        importPollTimer = window.setTimeout(
            () => pollImportJob(jobId, generation),
            IMPORT_POLL_INTERVAL_MS
        );

    } catch (error) {

        if (generation !== importMonitorGeneration) {
            return;
        }

        if (handleScoreSessionError(error)) {
            return;
        }

        console.error(
            "Import job monitoring failed:",
            error
        );

        document.getElementById("importJobMessage")
            .textContent =
                "Unable to retrieve job progress. " +
                "The background job may still be running. " +
                "Retrying in 5 seconds...";

        importPollTimer = window.setTimeout(
            () => pollImportJob(jobId, generation),
            IMPORT_RETRY_INTERVAL_MS
        );

    }

}

async function handleCompletedImportJob(job) {

    activeImportJob = null;
    importStateReady = false;

    invalidateImportPreviews();

    updateScoreEditingControls();

    try {

        renderImportJobResults(job);

        setScoreMessage(
            "scorePageMessage",
            "Refreshing dashboard information..."
        );

        // Retrieve the latest season and player data.

        await loadScoreSeason();

        if (job.status === "succeeded" && job.mode === "import" &&
            Object.hasOwn(IMPORT_WORKFLOWS, job.job_type) &&
            job.season_id === scorePageSeason.id &&
            Number.isInteger(job.gameweek) && job.gameweek >= 1 &&
            job.gameweek <= scorePageSeason.totalGameweeks) {
            selectedGameweek = job.gameweek;
            document.getElementById("gameweekSelector").value = String(selectedGameweek);
        }

        // Reload the selected gameweek.

        if (selectedGameweek !== null) {

            await loadGameweekScores(
                selectedGameweek
            );

        }

        await refreshImportEligibility();
        if (scoreSessionExpired) return;

        // Check whether another administrator has
        // started a background job.

        const currentJob = await getActiveImportJob();

        if (currentJob) {

            activeImportJob = currentJob;

            importStateReady = true;

            setScoreMessage(
                "scorePageMessage",
                "Another background job is active. " +
                "Monitoring its progress."
            );

            startImportJobMonitoring(currentJob);

            return;

        }

        // Only a successful, matching preview can authorise confirmation.
        if (job.job_type === "results" &&
            isValidImportPreview(job, "results", getSelectedImportGameweek("results"))) {
            resultsImportPreview = job;
        } else if (job.job_type === "selections" &&
            isValidImportPreview(job, "selections", getSelectedImportGameweek("selections"))) {
            selectionsImportPreview = job;
        }

        importStateReady = true;

        if (job.status === "succeeded") {

            if (job.mode === "preview") {

                const ready = Boolean(
                    resultsImportPreview ||
                    selectionsImportPreview
                );

                setScoreMessage(
                    "scorePageMessage",
                    ready
                        ? "Preview completed. Ready for confirmation."
                        : "Preview completed. Import is not currently permitted.",
                    ready ? "success" : "warning"
                );

            } else {

                setScoreMessage(
                    "scorePageMessage",
                    "Import completed successfully.",
                    "success"
                );

            }

        } else {

            setScoreMessage(
                "scorePageMessage",
                `Background job ${job.status}. ` +
                "Review the job results before trying again.",
                job.status === "failed"
                    ? "error"
                    : "warning"
            );

        }

        if (!scoreDataLoaded) {

            setScoreMessage(
                "scorePageMessage",
                "Job completed, but the score table " +
                "could not be refreshed. Use Refresh Scores.",
                "warning"
            );

        }

    } catch (error) {

        if (handleScoreSessionError(error)) {
            return;
        }

        console.error(
            "Import completion handling failed:",
            error
        );

        importStateReady = false;

        setScoreMessage(
            "scorePageMessage",
            "Unable to refresh the dashboard: " +
            error.message +
            ". Refresh the page before continuing.",
            "error"
        );

    } finally {

        updateImportControls();
        updateScoreEditingControls();

        await loadImportHistory();

    }

}

// ====================== IMPORT JOB RESULTS ======================

function createImportSummaryCard(container, label, value) {

    const card = document.createElement("div");

    card.className = "import-summary-card";

    const labelElement = document.createElement("span");

    labelElement.textContent = label;

    const valueElement = document.createElement("strong");

    valueElement.textContent = String(value ?? "-");

    card.append(labelElement, valueElement);

    container.appendChild(card);

}

function createImportResultMessage(
    container,
    message,
    ready
) {

    const element = document.createElement("p");

    element.className = ready
        ? "import-result-message import-result-ready"
        : "import-result-message import-result-blocked";

    element.textContent = message;

    container.appendChild(element);

}

function renderImportJobResults(job, historical = false) {

    const summary =
        document.getElementById("fplImportSummary");

    const players =
        document.getElementById("fplImportPlayers");

    summary.replaceChildren();
    players.replaceChildren();

    if (job.status !== "succeeded") {

        createImportResultMessage(
            summary,
            "The background job did not complete successfully.",
            false
        );

        return;

    }

    const preview = job.result?.preview;
    const imported = job.result?.import;

    if (!preview) {

        createImportResultMessage(
            summary,
            "Detailed job results are unavailable.",
            false
        );

        return;

    }

    if (Object.hasOwn(IMPORT_WORKFLOWS, job.job_type)) {
        renderGameweekImportResults(summary, players, job, preview, imported, historical);
        return;
    }

    const heading = document.createElement("h3");

    heading.textContent = job.mode === "preview"
        ? "Preview Summary"
        : "Import Summary";

    summary.appendChild(heading);

    const grid = document.createElement("div");

    grid.className = "import-summary-grid";

    summary.appendChild(grid);

    const addCard = (label, value) => {

        createImportSummaryCard(
            grid,
            label,
            value
        );

    };

    addCard(
        "Season",
        preview.season_code
    );

    addCard(
        "Players validated",
        `${preview.players_validated} / ${preview.total_players}`
    );

    addCard(
        "Database gameweek",
        preview.database_gameweek
    );

    addCard(
        "FPL gameweek",
        preview.fpl_gameweek
    );

    if (job.job_type === "scores") {

        addCard(
            "Score records",
            imported?.score_records_processed ??
                preview.score_records
        );

        addCard(
            "New records",
            imported?.new_count ??
                preview.new_count
        );

        addCard(
            "Changed records",
            imported?.changed_count ??
                preview.changed_count
        );

        addCard(
            "Unchanged records",
            imported?.unchanged_count ??
                preview.unchanged_count
        );

    } else if (job.job_type === "captains") {

        addCard(
            "Selected gameweek",
            preview.gameweek
        );

        addCard(
            "Captain changes",
            imported?.changed_captains_count ??
                preview.changed_captains_count
        );

        addCard(
            "Chip additions",
            imported?.chip_insert_count ??
                preview.chip_insert_count
        );

        addCard(
            "Chip updates",
            imported?.chip_update_count ??
                preview.chip_update_count
        );

        addCard(
            "Chip removals",
            imported?.chip_removal_count ??
                preview.chip_removal_count
        );

    }

    if (job.mode === "preview") {

        renderImportEligibility(
            summary,
            job,
            preview,
            historical
        );

    } else if (imported) {

        const timestamp = job.job_type === "scores"
            ? imported.scores_last_imported_at
            : imported.captains_last_imported_at;

        addCard(
            "Players imported",
            imported.players_imported
        );

        addCard(
            "Import completed",
            formatScoreTimestamp(timestamp)
        );

        if (job.job_type === "scores") {

            addCard(
                "Updated gameweek",
                imported.current_gameweek
            );

            addCard(
                "Gameweek records processed",
                imported.gameweek_records_processed
            );

        }

        createImportResultMessage(
            summary,
            "Import completed successfully. " +
            "The database changes have been committed.",
            true
        );

    } else {

        createImportResultMessage(
            summary,
            "The job completed but the import result " +
            "is unavailable. Refresh the dashboard " +
            "to verify the current database state.",
            false
        );

    }

    renderImportPlayerResults(
        players,
        job,
        preview.players ?? []
    );

}


function renderGameweekImportResults(summary, container, job, preview, imported, historical) {
    const isResults = job.job_type === "results";
    const heading = document.createElement("h3");
    heading.textContent = job.mode === "preview" ? "Preview Summary" : "Import Summary";
    summary.appendChild(heading);

    const grid = document.createElement("div");
    grid.className = "import-summary-grid";
    summary.appendChild(grid);
    const card = (label, value) => createImportSummaryCard(grid, label, value);
    const hasPlayers = Array.isArray(preview.players);
    const players = hasPlayers ? preview.players : [];
    card("Season", preview.season_code ?? job.season_code);
    card("Gameweek", job.gameweek);
    card("Players validated", `${preview.players_validated ?? (hasPlayers ? players.filter(p => p.status === "ready").length : "-")} / ${preview.total_players ?? job.total_players}`);
    card("Database gameweek", preview.database_gameweek);
    card("FPL gameweek", preview.fpl_gameweek);

    for (const [label, field] of [
        ["Selections added", "selection_insert_count"],
        ["Selections updated", "selection_update_count"],
        ["Selections unchanged", "selection_unchanged_count"],
        ...(isResults ? [
            ["Scores added", "score_insert_count"],
            ["Scores updated", "score_update_count"],
            ["Scores unchanged", "score_unchanged_count"]
        ] : []),
        ["Chips added", "chip_insert_count"],
        ["Chips updated", "chip_update_count"],
        ["Chip removals", "chip_removal_count"]
    ]) {
        card(label, imported?.[field] ?? preview[field]);
    }

    if (job.mode === "preview") {
        const ready = preview.ready_to_import === true && preview.chip_removal_count === 0;
        createImportResultMessage(summary,
            ready ? (historical
                ? "Historical preview. Read-only; run a new preview before importing."
                : "Player data validated. Confirmation requires matching preview and current eligibility.")
                : "Import blocked. Review validation errors and player details.", ready);

        if (preview.chip_removal_count > 0) {
            createImportResultMessage(summary,
                "Import blocked: automatic removal of previously recorded chips is not permitted.", false);
        }
        for (const error of Array.isArray(preview.validation_errors)
            ? preview.validation_errors : []) {
            createImportResultMessage(summary, String(error), false);
        }
    } else if (imported) {
        card("Players imported", imported.players_imported);
        card("Import completed", formatScoreTimestamp(isResults
            ? imported.results_last_imported_at : imported.selections_last_imported_at));
        if (isResults) {
            card("Publication status", imported.results_status);
            card("Database gameweek", imported.current_gameweek);
        }
        createImportResultMessage(summary, isResults
            ? "Final results import completed. Verify publication in Gameweek Scores."
            : "Selections import completed. No final scores have been published by this operation.", true);
    } else {
        createImportResultMessage(summary,
            "Import result unavailable. Refresh the dashboard to verify database state.", false);
    }

    renderGameweekImportPlayers(container, players, isResults);
}

function renderGameweekImportPlayers(container, players, isResults) {
    const heading = document.createElement("h3");
    heading.textContent = "Player Validation Results";
    container.appendChild(heading);
    if (!players.length) {
        const message = document.createElement("p");
        message.textContent = "No individual player results are available.";
        container.appendChild(message);
        return;
    }

    const wrapper = document.createElement("div");
    wrapper.className = "table-container";
    const table = document.createElement("table");
    table.className = "import-player-results-table";
    const thead = document.createElement("thead");
    const tr = document.createElement("tr");
    const columns = [
        "Player", "Status", "Original captain", "Vice-captain", "Selection change",
        ...(isResults ? [
            "FPL points", "Transfer cost", "Effective captain",
            "Captain points", "Multiplier", "Score change"
        ] : []),
        "Chip", "Details"
    ];
    const numeric = new Set(["FPL points", "Transfer cost", "Captain points", "Multiplier"]);
    for (const column of columns) {
        const th = document.createElement("th");
        th.textContent = column;
        th.scope = "col";
        if (numeric.has(column)) th.classList.add("import-player-number");
        tr.appendChild(th);
    }
    thead.appendChild(tr);

    const tbody = document.createElement("tbody");
    for (const player of players) {
        const row = document.createElement("tr");
        const cell = (value, css = "") => createScoreCell(row, value ?? "-", css);
        const ready = player.status === "ready";
        const blocked = player.chip_action === "remove";
        const selection = player.selection;
        const captain = player.captain;
        const score = player.score;
        cell(player.name, "import-player-name");
        cell(blocked ? "Blocked" : formatImportJobStage(player.status),
            blocked || player.status === "skipped" ? "import-player-warning" :
            ready ? "import-player-ready" : "import-player-failed");
        if (blocked || player.status === "skipped") row.classList.add("import-player-warning-row");
        else if (!ready) row.classList.add("import-player-failed-row");
        cell(selection?.selected_captain_name);
        cell(selection?.selected_vice_captain_name);
        cell(formatImportJobStage(player.selection_action));
        if (isResults) {
            cell(score?.fpl_points, "import-player-number");
            cell(score?.transfer_cost, "import-player-number");
            cell(captain?.captain_name);
            cell(captain?.captain_points, "import-player-number");
            cell(captain?.captain_multiplier, "import-player-number");
            cell(formatImportJobStage(player.score_action));
        }
        const chip = selection?.chip ?? "-";
        const previous = player.previous_chip ?? "-";
        const chipDescriptions = {
            none: "-",
            unchanged: `${chip} (Unchanged)`,
            insert: `${chip} (New)`,
            update: `${previous} -> ${chip}`,
            remove: `${previous} (Removal blocked)`
        };
        cell(chipDescriptions[player.chip_action] ?? "-", blocked ? "import-player-warning" : "");
        cell(player.message || "-", "import-player-details");
        tbody.appendChild(row);
    }
    table.append(thead, tbody);
    wrapper.appendChild(table);
    container.appendChild(wrapper);
}


function renderImportEligibility(
    container,
    job,
    preview,
    historical = false
) {

    if (preview.ready_to_import === true) {

        if (historical) {

            createImportResultMessage(
                container,
                "Historical preview completed successfully. " +
                "This result is read-only. " +
                "Run a new preview before confirming an import.",
                true
            );

        } else {

            createImportResultMessage(
                container,
                "Preview completed successfully. " +
                "All required player data has been validated. " +
                "The preview is eligible for import.",
                true
            );

        }

        return;

    }

    if (
        job.job_type === "captains" &&
        preview.chip_removal_count > 0
    ) {

        createImportResultMessage(
            container,
            "Import blocked: one or more existing chips " +
            "would be removed. Automatic chip removal " +
            "is not permitted.",
            false
        );

        return;

    }

    createImportResultMessage(
        container,
        "Import blocked. Review the individual player " +
        "validation results and resolve the reported " +
        "issues before running another preview.",
        false
    );

}

function renderImportPlayerResults(container, job, players) {

    const heading = document.createElement("h3");

    heading.textContent = "Player Validation Results";

    container.appendChild(heading);

    if (players.length === 0) {

        const message = document.createElement("p");

        message.textContent =
            "No individual player results are available.";

        container.appendChild(message);

        return;

    }

    const isScores = job.job_type === "scores";

    const headers = isScores
        ? [
            "Player",
            "Status",
            "New",
            "Changed",
            "Unchanged",
            "Details"
        ]
        : [
            "Player",
            "Status",
            "Captain",
            "Points",
            "Multiplier",
            "Captain Change",
            "Chip",
            "Details"
        ];

    const table = document.createElement("table");

    table.className = "import-player-results-table";

    const thead = document.createElement("thead");
    const headerRow = document.createElement("tr");

    for (const header of headers) {

        const th = document.createElement("th");

        th.textContent = header;
        th.scope = "col";

        if (["New", "Changed", "Unchanged", "Points", "Multiplier"].includes(header)) {
            th.classList.add("import-player-number");
        }

        headerRow.appendChild(th);

    }

    thead.appendChild(headerRow);

    const tbody = document.createElement("tbody");

    for (const player of players) {

        const row = document.createElement("tr");

        const ready = player.status === "ready";
        const removalBlocked = player.chip_action === "remove";

        function addCell(value, className = "") {

            const cell = document.createElement("td");

            cell.textContent = value ?? "—";

            if (className) {
                cell.className = className;
            }

            row.appendChild(cell);

            return cell;

        }

        addCell(player.name, "import-player-name");

        if (removalBlocked) {

            addCell("Blocked", "import-player-warning");

            row.classList.add("import-player-warning-row");

        } else if (ready) {

            addCell("Ready", "import-player-ready");

        } else if (player.status === "skipped") {

            addCell("Skipped", "import-player-warning");

            row.classList.add("import-player-warning-row");

        } else {

            addCell(
                formatImportJobStage(player.status),
                "import-player-failed"
            );

            row.classList.add("import-player-failed-row");

        }

        if (isScores) {

            addCell(
                ready ? player.new_count : "—",
                "import-player-number"
            );

            addCell(
                ready ? player.changed_count : "—",
                "import-player-number"
            );

            addCell(
                ready ? player.unchanged_count : "—",
                "import-player-number"
            );

        } else {

            const captain = player.captain;

            addCell(
                ready ? captain?.captain_name : "—"
            );

            addCell(
                ready ? captain?.captain_points : "—",
                "import-player-number"
            );

            addCell(
                ready ? captain?.captain_multiplier : "—",
                "import-player-number"
            );

            addCell(
                ready
                    ? (player.captain_changed
                        ? "Changed"
                        : "Unchanged")
                    : "—"
            );

            const action = player.chip_action ?? "none";
            const currentChip = captain?.chip ?? "—";
            const previousChip = player.previous_chip ?? "—";

            const chipDescriptions = {

                none: "—",

                unchanged: `${currentChip} (Unchanged)`,

                insert: `${currentChip} (New)`,

                update: `${previousChip} → ${currentChip}`,

                remove: `${previousChip} (Removal blocked)`

            };

            let chipClass = "";

            if (action === "insert" || action === "update") {
                chipClass = "import-player-ready";
            }

            if (action === "remove") {
                chipClass = "import-player-warning";
            }

            addCell(
                ready
                    ? (chipDescriptions[action] ?? action)
                    : "—",
                chipClass
            );

        }

        addCell(
            player.message || "—",
            "import-player-details"
        );

        tbody.appendChild(row);

    }

    table.append(thead, tbody);

    container.appendChild(table);

}


// ====================== IMPORT JOB RECOVERY ======================

async function recoverActiveImportJob() {

    if (scoreSessionExpired) {
        return;
    }

    importStateReady = false;

    updateImportControls();
    updateScoreEditingControls();

    setScoreMessage(
        "scorePageMessage",
        "Checking for active background jobs..."
    );

    try {

        const job = await getActiveImportJob();

        if (job) {

            activeImportJob = job;

            if (Object.hasOwn(IMPORT_WORKFLOWS, job.job_type) &&
                job.season_id === scorePageSeason.id &&
                Number.isInteger(job.gameweek) && job.gameweek >= 1 &&
                job.gameweek <= scorePageSeason.totalGameweeks) {
                document.getElementById(IMPORT_WORKFLOWS[job.job_type].selector)
                    .value = String(job.gameweek);
            }

            invalidateImportPreviews();

            importStateReady = true;

            setScoreMessage(
                "scorePageMessage",
                "An existing background job was found. " +
                "Monitoring its progress."
            );

            startImportJobMonitoring(job);

            return;

        }

        activeImportJob = null;

        importStateReady = true;

        setScoreMessage(
            "scorePageMessage"
        );

    } catch (error) {

        if (handleScoreSessionError(error)) {
            return;
        }

        console.error(
            "Active import job recovery failed:",
            error
        );

        importStateReady = false;

        setScoreMessage(
            "scorePageMessage",
            "Unable to check background job status: " +
            error.message +
            ". Refresh the page before continuing.",
            "error"
        );

    } finally {

        updateImportControls();
        updateScoreEditingControls();

    }

}


// ====================== IMPORT HISTORY ======================

async function loadImportHistory() {

    if (importHistoryLoading || scoreSessionExpired) {
        return;
    }

    importHistoryLoading = true;

    const refreshButton =
        document.getElementById(
            "refreshImportHistoryButton"
        );

    refreshButton.disabled = true;

    setScoreMessage(
        "importHistoryMessage",
        "Loading import history..."
    );

    try {

        const jobs = await getImportJobs(
            IMPORT_HISTORY_LIMIT
        );

        importHistoryJobs = jobs;

        renderImportHistory();

        setScoreMessage(
            "importHistoryMessage",
            jobs.length > 0
                ? `Showing ${jobs.length} most recent background jobs.`
                : "No background jobs have been recorded."
        );

    } catch (error) {

        if (handleScoreSessionError(error)) {
            return;
        }

        console.error(
            "Import history retrieval failed:",
            error
        );

        setScoreMessage(
            "importHistoryMessage",
            "Unable to retrieve import history: " +
            error.message,
            "error"
        );

    } finally {

        importHistoryLoading = false;

        refreshButton.disabled = scoreSessionExpired;

    }

}


function renderImportHistory() {

    const tbody = document.querySelector(
        "#importHistoryTable tbody"
    );

    tbody.replaceChildren();

    if (importHistoryJobs.length === 0) {

        const row = document.createElement("tr");

        const cell = document.createElement("td");

        cell.colSpan = 8;

        cell.textContent =
            "No import history is available.";

        row.appendChild(cell);

        tbody.appendChild(row);

        return;

    }

    for (const job of importHistoryJobs) {

        const row = document.createElement("tr");

        row.dataset.jobId = job.id;

        createScoreCell(
            row,
            formatScoreTimestamp(job.created_at)
        );

        createScoreCell(
            row,
            job.season_code
        );

        createScoreCell(
            row,
            formatImportJobOperation(job)
        );

        createScoreCell(
            row,
            job.job_type === "scores"
                ? "All"
                : job.gameweek ?? "-"
        );

        const statusCell =
            document.createElement("td");

        const status =
            document.createElement("span");

        status.className =
            `import-job-status import-job-status-${job.status}`;

        status.textContent =
            formatImportJobStage(job.status);

        statusCell.appendChild(status);

        row.appendChild(statusCell);

        createScoreCell(
            row,
            `${job.processed_players ?? 0} / ` +
            `${job.total_players ?? 0}`
        );

        createScoreCell(
            row,
            job.requested_by_username ?? "-"
        );

        const actionCell =
            document.createElement("td");

        const viewButton =
            document.createElement("button");

        viewButton.type = "button";

        viewButton.textContent = "View";

        viewButton.className =
            "view-import-job-button";

        viewButton.dataset.jobId = job.id;

        viewButton.disabled =
            isImportBusy() ||
            importResultLoading ||
            !importStateReady ||
            scoreSessionExpired;

        viewButton.addEventListener("click", async () => {

            await viewHistoricalImportJob(job.id);

        });

        actionCell.appendChild(viewButton);

        row.appendChild(actionCell);

        tbody.appendChild(row);

    }

}

function setupImportHistoryEvents() {

    document.getElementById(
        "refreshImportHistoryButton"
    ).addEventListener("click", async () => {

        await loadImportHistory();

    });

    document.getElementById(
        "dismissImportResultButton"
    ).addEventListener("click", () => {

        dismissImportResults();

    });

}


// ====================== HISTORICAL JOB RESULTS ======================

function updateImportHistoryControls() {

    const locked =
        isImportBusy() ||
        importResultLoading ||
        !importStateReady ||
        scoreSessionExpired;

    document.querySelectorAll(
        ".view-import-job-button"
    ).forEach(button => {

        button.disabled = locked;

    });

}


async function viewHistoricalImportJob(jobId) {

    if (
        isImportBusy() ||
        importResultLoading ||
        !importStateReady ||
        scoreSessionExpired
    ) {
        return;
    }

    importResultLoading = true;

    updateImportHistoryControls();
    updateImportControls();

    setScoreMessage(
        "importHistoryMessage",
        "Retrieving background job results..."
    );

    try {

        const job = await getImportJob(jobId);

        if (isImportBusy() || !importStateReady) {
            return;
        }

        if (!isTerminalImportJob(job)) {

            await recoverActiveImportJob();

            setScoreMessage(
                "importHistoryMessage",
                "This job has not completed. " +
                "Check the live progress panel or refresh history.",
                "warning"
            );

            return;

        }

        // Historical previews must never authorise
        // a new import operation.

        invalidateImportPreviews();

        renderImportJobStatus(job);
        renderImportJobResults(job, true);

        document.getElementById(
            "fplImportStatusTitle"
        ).textContent =
            "Historical Result - " +
            formatImportJobOperation(job);

        document.getElementById(
            "fplImportStatus"
        ).scrollIntoView({
            behavior: "smooth",
            block: "start"
        });

        setScoreMessage(
            "importHistoryMessage",
            "Historical job results displayed."
        );

    } catch (error) {

        if (handleScoreSessionError(error)) {
            return;
        }

        console.error(
            "Historical job retrieval failed:",
            error
        );

        setScoreMessage(
            "importHistoryMessage",
            "Unable to retrieve job results: " +
            error.message,
            "error"
        );

    } finally {

        importResultLoading = false;

        updateImportHistoryControls();
        updateImportControls();

    }

}

function dismissImportResults() {

    if (
        isImportBusy() ||
        importResultLoading ||
        !importStateReady
    ) {
        return;
    }

    invalidateImportPreviews();

    document.getElementById(
        "fplImportStatus"
    ).hidden = true;

    document.getElementById(
        "fplImportSummary"
    ).replaceChildren();

    document.getElementById(
        "fplImportPlayers"
    ).replaceChildren();

    document.getElementById(
        "importJobError"
    ).textContent = "";

    document.getElementById(
        "importJobError"
    ).hidden = true;

    setScoreMessage("scorePageMessage");

}


// ====================== SESSION EXPIRY ======================

function handleScoreSessionError(error) {

    if (error?.status !== 401) {
        return false;
    }

    if (scoreSessionExpired) {
        return true;
    }

    scoreSessionExpired = true;

    importStateReady = false;

    stopImportJobMonitoring();

    activeImportJob = null;

    invalidateImportPreviews();

    updateScoreEditingControls();

    setScoreMessage(
        "scorePageMessage",
        "Your administrator session has expired. " +
        "Please log in again.",
        "warning"
    );

    let message =
        "Your administrator session has expired.\n\n" +
        "Any running background import will continue " +
        "whilst the backend remains operational.\n\n";

    if (hasUnsavedScoreChanges()) {

        message +=
            "Unsaved score adjustments will be lost.\n\n";

    }

    message += "Please log in again.";

    window.alert(message);

    // The user has been warned about unsaved changes.
    // Avoid a second beforeunload confirmation.

    dirtyScoreRows.clear();

    scoreSaving = false;

    window.location.replace("index.html");

    return true;

}
