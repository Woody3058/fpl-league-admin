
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

let scoreImportPreview = null;
let captainImportPreview = null;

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

        setupScorePageEvents();

        setupImportEvents();
        setupImportHistoryEvents();

        updateImportControls();

        if (selectedGameweek !== null) {

            await loadGameweekScores(
                selectedGameweek
            );

        }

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

    scorePageSeason = season;
    scorePagePlayers = players;

    document.getElementById("scoreSeasonName")
        .textContent = season.name;

    document.getElementById("scoreCurrentGameweek")
        .textContent = season.currentGameweek;

    document.getElementById("scoreActivePlayerCount")
        .textContent = players.filter(player => player.active).length;

    document.getElementById("scoresLastImported")
        .textContent = formatScoreTimestamp(
            season.scores_last_imported_at
        );

    document.getElementById("captainsLastImported")
        .textContent = formatScoreTimestamp(
            season.captains_last_imported_at
        );

    populateScoreGameweekSelectors();

}


// ====================== GAMEWEEK SELECTORS ======================

function populateScoreGameweekSelectors() {

    const scoreSelector =
        document.getElementById("gameweekSelector");

    const captainSelector =
        document.getElementById("captainGameweekSelector");

    const previousGameweek = selectedGameweek;

    const previousCaptainGameweek =
        Number(captainSelector.value);

    scoreSelector.replaceChildren();
    captainSelector.replaceChildren();

    for (
        let gameweek = 1;
        gameweek <= scorePageSeason.totalGameweeks;
        gameweek++
    ) {

        const option = new Option(
            `Gameweek ${gameweek}`,
            String(gameweek)
        );

        scoreSelector.add(option);

    }

    for (
        let gameweek = 1;
        gameweek <= scorePageSeason.currentGameweek;
        gameweek++
    ) {

        const option = new Option(
            `Gameweek ${gameweek}`,
            String(gameweek)
        );

        captainSelector.add(option);

    }

    selectedGameweek = (
        previousGameweek !== null &&
        previousGameweek >= 1 &&
        previousGameweek <= scorePageSeason.totalGameweeks
    )
        ? previousGameweek
        : Math.max(1, scorePageSeason.currentGameweek);

    scoreSelector.value = String(selectedGameweek);

    if (scorePageSeason.currentGameweek > 0) {

        const captainGameweek = (
            Number.isInteger(previousCaptainGameweek) &&
            previousCaptainGameweek >= 1 &&
            previousCaptainGameweek <=
                scorePageSeason.currentGameweek
        )
            ? previousCaptainGameweek
            : scorePageSeason.currentGameweek;

        captainSelector.value =
            String(captainGameweek);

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

                await loadGameweekScores(
                    selectedGameweek
                );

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

    document.getElementById("gameweekChipStatus")
        .textContent = String(activeChips.length);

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

function getSelectedCaptainGameweek() {

    const value = Number(
        document.getElementById(
            "captainGameweekSelector"
        ).value
    );

    if (
        !scorePageSeason ||
        !Number.isInteger(value) ||
        value < 1 ||
        value > scorePageSeason.currentGameweek
    ) {
        return null;
    }

    return value;

}

function isValidImportPreview(
    job,
    jobType,
    gameweek = null
) {

    if (
        !job ||
        !scorePageSeason ||
        job.status !== "succeeded" ||
        job.mode !== "preview" ||
        job.job_type !== jobType ||
        job.season_id !== scorePageSeason.id ||
        job.result?.preview?.ready_to_import !== true
    ) {
        return false;
    }

    if (
        job.result.preview.database_gameweek !==
        scorePageSeason.currentGameweek
    ) {
        return false;
    }

    if (
        jobType === "captains" &&
        (
            job.gameweek !== gameweek ||
            gameweek === null ||
            job.result.preview.chip_removal_count !== 0
        )
    ) {
        return false;
    }

    return true;

}

function invalidateImportPreviews() {

    scoreImportPreview = null;
    captainImportPreview = null;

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

    const captainGameweek =
        getSelectedCaptainGameweek();

    document.getElementById("previewScoresButton")
        .disabled = !available;

    document.getElementById("importFplButton")
        .disabled = !(
            available &&
            isValidImportPreview(
                scoreImportPreview,
                "scores"
            )
        );

    document.getElementById("captainGameweekSelector")
        .disabled = !(
            available &&
            scorePageSeason.currentGameweek > 0
        );

    document.getElementById("previewCaptainsButton")
        .disabled = !(
            available &&
            captainGameweek !== null
        );

    document.getElementById("importCaptainDataButton")
        .disabled = !(
            available &&
            isValidImportPreview(
                captainImportPreview,
                "captains",
                captainGameweek
            )
        );

    updateImportHistoryControls();

    document.getElementById(
        "dismissImportResultButton"
    ).disabled =
        isImportBusy() ||
        importResultLoading ||
        !importStateReady ||
        scoreSessionExpired;

}

function setupImportEvents() {

    document.getElementById("previewScoresButton")
        .addEventListener("click", async () => {

            await startImportOperation(
                "scores",
                "preview"
            );

        });

    document.getElementById("importFplButton")
        .addEventListener("click", async () => {

            await startImportOperation(
                "scores",
                "import"
            );

        });

    document.getElementById("previewCaptainsButton")
        .addEventListener("click", async () => {

            await startImportOperation(
                "captains",
                "preview"
            );

        });

    document.getElementById("importCaptainDataButton")
        .addEventListener("click", async () => {

            await startImportOperation(
                "captains",
                "import"
            );

        });

    document.getElementById("captainGameweekSelector")
        .addEventListener("change", () => {

            const hadPreview = Boolean(captainImportPreview);

            captainImportPreview = null;

            if (hadPreview) {

                dismissImportResults();

                setScoreMessage(
                    "scorePageMessage",
                    "Captain gameweek changed. " +
                    "Run a new preview before confirming an import.",
                    "warning"
                );

            }

            updateImportControls();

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
        !["scores", "captains"].includes(jobType) ||
        !["preview", "import"].includes(mode)
    ) {
        return;
    }

    const seasonId = scorePageSeason.id;

    const gameweek = jobType === "captains"
        ? getSelectedCaptainGameweek()
        : null;

    if (
        jobType === "captains" &&
        gameweek === null
    ) {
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

        const preview = jobType === "scores"
            ? scoreImportPreview
            : captainImportPreview;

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

        const operation = jobType === "scores"
            ? "season scores"
            : `captains and chips for gameweek ${gameweek}`;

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

    const operation = job.job_type === "scores"
        ? "Season scores"
        : `Captains and chips - GW ${job.gameweek}`;

    const mode = job.mode === "preview"
        ? "Preview"
        : "Import";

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

        // Following a successful score import,
        // display the latest imported gameweek.

        if (
            job.status === "succeeded" &&
            job.mode === "import" &&
            job.job_type === "scores" &&
            job.season_id === scorePageSeason.id
        ) {

            selectedGameweek = Math.max(
                1,
                scorePageSeason.currentGameweek
            );

            document.getElementById("gameweekSelector")
                .value = String(selectedGameweek);

        }

        // Reload the selected gameweek.

        if (selectedGameweek !== null) {

            await loadGameweekScores(
                selectedGameweek
            );

        }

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

        // Only a successful preview for the current
        // season can enable an import operation.

        if (
            job.status === "succeeded" &&
            job.mode === "preview"
        ) {

            if (
                job.job_type === "scores" &&
                isValidImportPreview(job, "scores")
            ) {

                scoreImportPreview = job;

            } else if (
                job.job_type === "captains" &&
                isValidImportPreview(
                    job,
                    "captains",
                    getSelectedCaptainGameweek()
                )
            ) {

                captainImportPreview = job;

            }

        }

        importStateReady = true;

        if (job.status === "succeeded") {

            if (job.mode === "preview") {

                const ready = Boolean(
                    scoreImportPreview ||
                    captainImportPreview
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
