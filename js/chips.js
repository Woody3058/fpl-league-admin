
let chipPageSeason = null;
let chipPageSeasons = [];
let chipPagePlayers = [];
let chipPageData = [];

let chipSavedWindows = [];
let chipDraftWindows = [];

let chipPageLoading = false;
let chipPageSaving = false;
let chipPageLoggingOut = false;
let chipPageReady = false;

const CHIP_CODES = Object.freeze([
    "WC",
    "FH",
    "BB",
    "TC"
]);

// =========================== STARTUP ===========================

async function startupChips() {

    console.log("chips.js: startupChips Called");

    const loggedIn = await requireLogin();

    if (!loggedIn)
        return;

    setActiveNavigation("chips");
    setupChipPageLogout();
    setupChipAvailabilityEditor();

    const selector =
        document.getElementById("chipSeasonSelector");

    const messageElement =
        document.getElementById("chipPageMessage");

    messageElement.textContent = "";

    selector.disabled = true;

    try {

        chipPageSeasons = await getAllSeasons();

        if (chipPageSeasons.length === 0) {

            messageElement.textContent =
                "No seasons have been created.";

            document.getElementById(
                "chipAvailabilityStatus"
            ).textContent = "No seasons";

            return;
        }

        populateChipSeasonSelector();

        const initialSeason =
            chipPageSeasons.find(season => season.active)
            ?? chipPageSeasons[0];

        selector.value = String(initialSeason.id);

        selector.addEventListener(
            "change",
            handleChipSeasonChange
        );

        await loadChipSeason(initialSeason.id);

        console.log("Chips page started successfully.");

    } catch (error) {

        console.error(
            "Chips page startup failed:",
            error
        );

        messageElement.textContent =
            `Unable to load chip data: ${error.message}`;

        document.getElementById(
            "chipAvailabilityStatus"
        ).textContent = "Load failed";
    }
}

// ====================== SEASON SELECTION ======================

function populateChipSeasonSelector() {

    const selector =
        document.getElementById("chipSeasonSelector");

    selector.replaceChildren();

    chipPageSeasons.forEach(season => {

        const option = document.createElement("option");

        option.value = String(season.id);

        option.textContent = season.active
            ? `${season.name} (Active)`
            : season.name;

        selector.appendChild(option);
    });
}

async function handleChipSeasonChange() {

    const selector =
        document.getElementById("chipSeasonSelector");

    if (
        chipPageLoading ||
        chipPageSaving ||
        chipPageLoggingOut
    ) {

        if (chipPageSeason) {

            selector.value =
                String(chipPageSeason.id);
        }

        return;
    }

    const seasonId = Number(selector.value);

    if (chipPageSeason?.id === seasonId)
        return;

    if (hasUnsavedChipChanges()) {

        const confirmed = window.confirm(
            "You have unsaved chip availability changes. " +
            "Discard these changes and switch season?"
        );

        if (!confirmed) {

            selector.value =
                String(chipPageSeason.id);

            return;
        }
    }

    await loadChipSeason(seasonId);
}

async function loadChipSeason(seasonId) {

    const selector =
        document.getElementById("chipSeasonSelector");

    const messageElement =
        document.getElementById("chipPageMessage");

    const statusElement =
        document.getElementById("chipAvailabilityStatus");

    chipPageLoading = true;
    chipPageReady = false;

    selector.disabled = true;

    messageElement.textContent = "";
    statusElement.textContent = "Loading...";

    clearChipSeasonData();

    try {

        const [season, players, chips, windows] =
            await Promise.all([
                getSeason(seasonId),
                getSeasonPlayers(seasonId),
                getSeasonChips(seasonId),
                getSeasonChipAvailability(seasonId)
            ]);

        chipPageSeason = season;
        chipPagePlayers = players;

        const activePlayerIds = new Set(
            players.map(player => player.player_id)
        );

        chipPageData = chips.filter(
            chip => activePlayerIds.has(chip.player_id)
        );

        chipSavedWindows = copyChipWindows(windows);

        chipDraftWindows =
            copyChipWindows(chipSavedWindows);

        selector.value = String(season.id);

        document.getElementById(
            "chipSeasonName"
        ).textContent = season.name;

        document.getElementById(
            "chipSeasonGameweeks"
        ).textContent = season.totalGameweeks;

        document.getElementById(
            "chipWindowCount"
        ).textContent = chipSavedWindows.length;

        document.getElementById(
            "chipAllocationCount"
        ).textContent = chipSavedWindows.length;

        statusElement.textContent =
            chipSavedWindows.length > 0
                ? "Configured"
                : "Not configured";

        chipPageReady = true;

        // Temporary: existing overview implementation.
        // Updated during section 08.4.

        renderChipSummary();
        renderChipOverview();

    } catch (error) {

        console.error(
            "Unable to load selected season:",
            error
        );

        clearChipSeasonData();

        messageElement.textContent =
            `Unable to load season: ${error.message}`;

        statusElement.textContent = "Load failed";

    } finally {

        chipPageLoading = false;

        selector.disabled = false;

        renderChipAvailability();

        updateChipAvailabilityControls();
    }
}

// ====================== AVAILABILITY STATE ======================

function copyChipWindows(windows) {

    return windows.map(window => ({
        chip: window.chip,
        chip_set: window.chip_set,
        start_gameweek: window.start_gameweek,
        end_gameweek: window.end_gameweek
    }));
}


function hasUnsavedChipChanges() {

    return JSON.stringify(chipDraftWindows)
        !== JSON.stringify(chipSavedWindows);
}

function clearChipSeasonData() {

    chipPageReady = false;

    chipPageSeason = null;
    chipPagePlayers = [];
    chipPageData = [];

    chipSavedWindows = [];
    chipDraftWindows = [];

    for (const id of [
        "chipSeasonName",
        "chipSeasonGameweeks",
        "chipWindowCount",
        "chipAllocationCount",
        "chipsUsedCount",
        "chipPlayersCount",
        "latestChipPlayer",
        "latestChipDetails"
    ]) {

        document.getElementById(id).textContent =
            "\u2014";
    }

    document.querySelector(
        "#chipAvailabilityTable tbody"
    ).replaceChildren();

    document.querySelector(
        "#chipOverviewTable tbody"
    ).replaceChildren();

    document.getElementById(
        "chipAvailabilityEmpty"
    ).hidden = true;

    document.getElementById(
        "chipAvailabilityTableContainer"
    ).hidden = true;

    document.getElementById(
        "chipUnsavedChanges"
    ).hidden = true;

    for (const id of [
        "addChipWindowButton",
        "resetChipAvailabilityButton",
        "saveChipAvailabilityButton"
    ]) {

        document.getElementById(id).disabled = true;
    }

    document.getElementById(
        "chipAvailabilityMessage"
    ).textContent = "";

    const overviewMessage =
        document.getElementById("chipOverviewMessage");

    overviewMessage.replaceChildren();

    overviewMessage.classList.remove(
        "chip-overview-warning",
        "chip-overview-info"
    );

    overviewMessage.hidden = true;
}


// ====================== AVAILABILITY TABLE ======================

function renderChipAvailability() {

    const tbody = document.querySelector(
        "#chipAvailabilityTable tbody"
    );

    const tableContainer = document.getElementById(
        "chipAvailabilityTableContainer"
    );

    const emptyElement = document.getElementById(
        "chipAvailabilityEmpty"
    );

    tbody.replaceChildren();

    const hasWindows = chipDraftWindows.length > 0;

    tableContainer.hidden =
        !chipPageReady || !hasWindows;

    emptyElement.hidden =
        !chipPageReady || hasWindows;

    if (!chipPageReady)
        return;

    chipDraftWindows.forEach((window, index) => {

        const row = document.createElement("tr");

        row.dataset.windowIndex = String(index);


        // CHIP SELECTOR

        const chipCell = document.createElement("td");

        const chipSelect =
            document.createElement("select");

        chipSelect.className = "chip-window-code";

        chipSelect.dataset.field = "chip";

        chipSelect.setAttribute(
            "aria-label",
            `Chip for window ${index + 1}`
        );

        CHIP_CODES.forEach(chipCode => {

            const option =
                document.createElement("option");

            option.value = chipCode;

            option.textContent =
                getChipDisplayName(chipCode);

            chipSelect.appendChild(option);
        });

        chipSelect.value = window.chip;

        chipSelect.disabled =
            !canEditChipAvailability();

        chipCell.appendChild(chipSelect);

        row.appendChild(chipCell);


        // SET NUMBER

        row.appendChild(
            createChipWindowNumberCell(
                "chip_set",
                window.chip_set,
                1,
                2147483647,
                `Set number for window ${index + 1}`
            )
        );


        // START GAMEWEEK

        row.appendChild(
            createChipWindowNumberCell(
                "start_gameweek",
                window.start_gameweek,
                1,
                chipPageSeason.totalGameweeks,
                `Start gameweek for window ${index + 1}`
            )
        );


        // END GAMEWEEK

        row.appendChild(
            createChipWindowNumberCell(
                "end_gameweek",
                window.end_gameweek,
                1,
                chipPageSeason.totalGameweeks,
                `End gameweek for window ${index + 1}`
            )
        );


        // REMOVE BUTTON

        const actionCell =
            document.createElement("td");

        const removeButton =
            document.createElement("button");

        removeButton.type = "button";

        removeButton.className =
            "chip-remove-window-button";

        removeButton.textContent = "Remove";

        removeButton.dataset.action = "remove";

        removeButton.setAttribute(
            "aria-label",
            `Remove window ${index + 1}`
        );

        removeButton.disabled =
            !canEditChipAvailability();

        actionCell.appendChild(removeButton);

        row.appendChild(actionCell);

        tbody.appendChild(row);
    });
}


function createChipWindowNumberCell(
    field,
    value,
    minimum,
    maximum,
    label
) {

    const cell = document.createElement("td");

    const input = document.createElement("input");

    input.type = "number";

    input.className = "chip-window-number";

    input.dataset.field = field;

    input.min = String(minimum);

    input.max = String(maximum);

    input.step = "1";

    input.required = true;

    input.value = value ?? "";

    input.setAttribute("aria-label", label);

    input.disabled =
        !canEditChipAvailability();

    cell.appendChild(input);

    return cell;
}


// ====================== AVAILABILITY EDITOR ======================

function setupChipAvailabilityEditor() {

    const tbody = document.querySelector(
        "#chipAvailabilityTable tbody"
    );

    tbody.addEventListener(
        "input",
        handleChipWindowInput
    );

    tbody.addEventListener(
        "change",
        handleChipWindowInput
    );

    tbody.addEventListener(
        "click",
        handleChipWindowAction
    );

    document.getElementById(
        "addChipWindowButton"
    ).addEventListener(
        "click",
        addChipAvailabilityWindow
    );

    document.getElementById(
        "resetChipAvailabilityButton"
    ).addEventListener(
        "click",
        resetChipAvailability
    );

    document.getElementById(
        "saveChipAvailabilityButton"
    ).addEventListener(
        "click",
        saveChipAvailability
    );

    window.addEventListener(
        "beforeunload",
        handleChipPageBeforeUnload
    );
}


function canEditChipAvailability() {

    return chipPageReady
        && !chipPageLoading
        && !chipPageSaving
        && !chipPageLoggingOut;
}


function handleChipWindowInput(event) {

    if (!canEditChipAvailability())
        return;

    const control = event.target;

    const field = control.dataset.field;

    if (![
        "chip",
        "chip_set",
        "start_gameweek",
        "end_gameweek"
    ].includes(field))
        return;

    const row = control.closest(
        "tr[data-window-index]"
    );

    if (!row)
        return;

    const index = Number(
        row.dataset.windowIndex
    );

    const draftWindow = chipDraftWindows[index];

    if (!draftWindow)
        return;

    if (field === "chip") {

        draftWindow.chip = control.value;

    } else {

        draftWindow[field] =
            Number.isFinite(control.valueAsNumber)
                ? control.valueAsNumber
                : null;
    }

    document.getElementById(
        "chipAvailabilityMessage"
    ).textContent = "";

    updateChipAvailabilityControls();
}


function handleChipWindowAction(event) {

    if (!canEditChipAvailability())
        return;

    const button = event.target.closest(
        'button[data-action="remove"]'
    );

    if (!button)
        return;

    const row = button.closest(
        "tr[data-window-index]"
    );

    if (!row)
        return;

    const index = Number(
        row.dataset.windowIndex
    );

    if (!Number.isInteger(index)
        || index < 0
        || index >= chipDraftWindows.length)
        return;

    chipDraftWindows.splice(index, 1);

    document.getElementById(
        "chipAvailabilityMessage"
    ).textContent = "";

    renderChipAvailability();

    updateChipAvailabilityControls();
}


function addChipAvailabilityWindow() {

    if (!canEditChipAvailability())
        return;

    const chipCode = CHIP_CODES.find(
        code => !chipDraftWindows.some(
            window => window.chip === code
        )
    ) ?? CHIP_CODES[0];

    const usedSets = new Set(
        chipDraftWindows
            .filter(window => window.chip === chipCode)
            .map(window => window.chip_set)
    );

    let nextSet = 1;

    while (usedSets.has(nextSet)) {

        nextSet++;
    }

    chipDraftWindows.push({
        chip: chipCode,
        chip_set: nextSet,
        start_gameweek: null,
        end_gameweek: null
    });

    document.getElementById(
        "chipAvailabilityMessage"
    ).textContent = "";

    renderChipAvailability();

    updateChipAvailabilityControls();

    const newRow = document.querySelector(
        "#chipAvailabilityTable tbody tr:last-child"
    );

    newRow?.querySelector(
        '[data-field="start_gameweek"]'
    )?.focus();
}


// ====================== AVAILABILITY VALIDATION ======================

function validateChipAvailability() {

    if (!chipPageReady || !chipPageSeason) {

        return {
            valid: false,
            errors: [],
            invalidRows: new Set()
        };
    }

    const errors = [];

    const invalidRows = new Set();

    const allocationKeys = new Map();

    const windowsByChip = new Map();

    const totalGameweeks =
        chipPageSeason.totalGameweeks;


    function addError(message, ...indices) {

        errors.push(message);

        indices.forEach(index => {

            invalidRows.add(index);
        });
    }


    // INDIVIDUAL WINDOW VALIDATION

    chipDraftWindows.forEach((window, index) => {

        const rowLabel = `Window ${index + 1}`;

        const validChip =
            CHIP_CODES.includes(window.chip);

        const validSet =
            Number.isInteger(window.chip_set)
            && window.chip_set >= 1
            && window.chip_set <= 2147483647;

        const validStart =
            Number.isInteger(window.start_gameweek)
            && window.start_gameweek >= 1
            && window.start_gameweek <= totalGameweeks;

        const validEnd =
            Number.isInteger(window.end_gameweek)
            && window.end_gameweek >= 1
            && window.end_gameweek <= totalGameweeks;


        if (!validChip) {

            addError(
                `${rowLabel}: Invalid chip type.`,
                index
            );
        }


        if (!validSet) {

            addError(
                `${rowLabel}: Set must be a positive integer ` +
                "between 1 and 2147483647.",
                index
            );
        }


        if (!validStart) {

            addError(
                `${rowLabel}: Start GW must be a whole number ` +
                `between 1 and ${totalGameweeks}.`,
                index
            );
        }


        if (!validEnd) {

            addError(
                `${rowLabel}: End GW must be a whole number ` +
                `between 1 and ${totalGameweeks}.`,
                index
            );
        }


        const validRange =
            validStart
            && validEnd
            && window.start_gameweek <= window.end_gameweek;


        if (validStart && validEnd && !validRange) {

            addError(
                `${rowLabel}: Start GW must not exceed End GW.`,
                index
            );
        }


        // DUPLICATE CHIP / SET VALIDATION

        if (validChip && validSet) {

            const key =
                `${window.chip}:${window.chip_set}`;

            if (allocationKeys.has(key)) {

                const previousIndex =
                    allocationKeys.get(key);

                addError(
                    `${getChipDisplayName(window.chip)} ` +
                    `Set ${window.chip_set} is duplicated ` +
                    `(windows ${previousIndex + 1} ` +
                    `and ${index + 1}).`,
                    previousIndex,
                    index
                );

            } else {

                allocationKeys.set(key, index);
            }
        }


        // COLLECT VALID RANGES FOR OVERLAP VALIDATION

        if (validChip && validRange) {

            if (!windowsByChip.has(window.chip)) {

                windowsByChip.set(window.chip, []);
            }

            windowsByChip.get(window.chip).push({
                ...window,
                index
            });
        }
    });


    // OVERLAPPING WINDOW VALIDATION

    for (const [chipCode, windows] of windowsByChip) {

        const sortedWindows = [...windows].sort(
            (a, b) =>
                a.start_gameweek - b.start_gameweek
        );

        for (let i = 0; i < sortedWindows.length; i++) {

            const first = sortedWindows[i];

            for (
                let j = i + 1;
                j < sortedWindows.length;
                j++
            ) {

                const second = sortedWindows[j];

                if (
                    second.start_gameweek
                    > first.end_gameweek
                ) {

                    break;
                }

                addError(
                    `${getChipDisplayName(chipCode)}: ` +
                    `Windows ${first.index + 1} and ` +
                    `${second.index + 1} overlap.`,
                    first.index,
                    second.index
                );
            }
        }
    }


    return {
        valid: errors.length === 0,
        errors,
        invalidRows
    };
}


function renderChipAvailabilityValidation(validation) {

    const messageElement = document.getElementById(
        "chipAvailabilityMessage"
    );

    const rows = document.querySelectorAll(
        "#chipAvailabilityTable tbody tr"
    );

    rows.forEach(row => {

        const index = Number(
            row.dataset.windowIndex
        );

        row.classList.toggle(
            "chip-window-invalid",
            validation.invalidRows.has(index)
        );
    });

    messageElement.replaceChildren();

    messageElement.classList.remove(
        "chip-message-error",
        "chip-message-success"
    );

    if (validation.valid
        || validation.errors.length === 0)
        return;

    messageElement.classList.add(
        "chip-message-error"
    );

    const heading = document.createElement("strong");

    heading.textContent =
        "Please correct the following configuration errors:";

    messageElement.appendChild(heading);

    const errorList = document.createElement("ul");

    validation.errors.forEach(error => {

        const item = document.createElement("li");

        item.textContent = error;

        errorList.appendChild(item);
    });

    messageElement.appendChild(errorList);
}

// ====================== EDITOR CONTROLS ======================

function updateChipAvailabilityControls() {

    const canEdit = canEditChipAvailability();

    const dirty = chipPageReady
        && hasUnsavedChipChanges();

    const validation = validateChipAvailability();

    renderChipAvailabilityValidation(validation);

    document.getElementById(
        "addChipWindowButton"
    ).disabled = !canEdit;

    document.getElementById(
        "chipUnsavedChanges"
    ).hidden = !dirty;

    document.getElementById(
        "resetChipAvailabilityButton"
    ).disabled = !canEdit || !dirty;

    document.getElementById(
        "saveChipAvailabilityButton"
    ).disabled =
        !canEdit || !dirty || !validation.valid;

    document.getElementById(
        "saveChipAvailabilityButton"
    ).textContent =
        chipPageSaving
            ? "Saving..."
            : "Save Changes";

    const emptyElement = document.getElementById(
        "chipAvailabilityEmpty"
    );

    if (chipPageReady
        && chipDraftWindows.length === 0) {

        emptyElement.textContent =
            chipSavedWindows.length > 0
                ? "All windows have been removed from the draft. "
                    + "The saved configuration is unchanged."
                : "No chip availability windows have been "
                    + "configured for this season. "
                    + "Select Add Window to begin.";
    }
}


// ====================== SAVE AND RESET ======================

function showChipAvailabilityMessage(
    message,
    type = ""
) {

    const element = document.getElementById(
        "chipAvailabilityMessage"
    );

    element.classList.remove(
        "chip-message-error",
        "chip-message-success"
    );

    element.textContent = message;

    if (type === "error") {

        element.classList.add(
            "chip-message-error"
        );

    } else if (type === "success") {

        element.classList.add(
            "chip-message-success"
        );
    }
}


function refreshSavedChipAvailabilitySummary() {

    document.getElementById(
        "chipWindowCount"
    ).textContent = chipSavedWindows.length;

    document.getElementById(
        "chipAllocationCount"
    ).textContent = chipSavedWindows.length;

    document.getElementById(
        "chipAvailabilityStatus"
    ).textContent =
        chipSavedWindows.length > 0
            ? "Configured"
            : "Not configured";
}


function resetChipAvailability() {

    if (!canEditChipAvailability()
        || !hasUnsavedChipChanges())
        return;

    const confirmed = window.confirm(
        "Discard all unsaved chip availability changes?"
    );

    if (!confirmed)
        return;

    chipDraftWindows =
        copyChipWindows(chipSavedWindows);

    renderChipAvailability();

    updateChipAvailabilityControls();

    showChipAvailabilityMessage(
        "Unsaved changes have been discarded."
    );
}


async function saveChipAvailability() {

    if (!canEditChipAvailability()
        || !hasUnsavedChipChanges())
        return;

    const validation =
        validateChipAvailability();

    if (!validation.valid) {

        renderChipAvailabilityValidation(
            validation
        );

        return;
    }

    const seasonId = chipPageSeason.id;

    const seasonName = chipPageSeason.name;

    const windowsToSave =
        copyChipWindows(chipDraftWindows);

    const confirmationMessage =
        windowsToSave.length === 0
            ? `Remove all chip availability windows ` +
                `for ${seasonName}?`
            : `Save ${windowsToSave.length} chip ` +
                `availability windows for ${seasonName}?`;

    if (!window.confirm(confirmationMessage))
        return;

    const selector = document.getElementById(
        "chipSeasonSelector"
    );

    const logoutButton = document.getElementById(
        "logoutButton"
    );

    let saveError = null;

    chipPageSaving = true;

    selector.disabled = true;

    logoutButton.disabled = true;

    renderChipAvailability();

    updateChipAvailabilityControls();

    showChipAvailabilityMessage(
        "Saving chip availability..."
    );

    try {

        const savedWindows =
            await saveSeasonChipAvailability(
                seasonId,
                windowsToSave
            );

        chipSavedWindows =
            copyChipWindows(savedWindows);

        chipDraftWindows =
            copyChipWindows(chipSavedWindows);

        refreshSavedChipAvailabilitySummary();

    } catch (error) {

        console.error(
            "Unable to save chip availability:",
            error
        );

        saveError = error;

    } finally {

        chipPageSaving = false;

        selector.disabled = false;

        logoutButton.disabled = false;

        renderChipAvailability();

        updateChipAvailabilityControls();
    }

    if (saveError) {

        showChipAvailabilityMessage(
            `Unable to save chip availability: ` +
            saveError.message,
            "error"
        );

        return;
    }

    // Existing overview functions.
    // Window-based logic is implemented in section 08.4.

    renderChipSummary();

    renderChipOverview();

    showChipAvailabilityMessage(
        `Chip availability saved successfully ` +
        `for ${seasonName}.`,
        "success"
    );
}


// ====================== NAVIGATION PROTECTION ======================

function handleChipPageBeforeUnload(event) {

    if (!chipPageSaving
        && !hasUnsavedChipChanges())
        return;

    event.preventDefault();

    event.returnValue = "";
}


function setupChipPageLogout() {

    const logoutButton = document.getElementById(
        "logoutButton"
    );

    logoutButton.addEventListener(
        "click",
        handleChipPageLogout
    );
}



async function handleChipPageLogout() {

    if (
        chipPageLoading ||
        chipPageSaving ||
        chipPageLoggingOut
    ) {
        return;
    }

    if (hasUnsavedChipChanges()) {

        const confirmed = window.confirm(
            "You have unsaved chip availability changes. " +
            "Discard these changes and log out?"
        );

        if (!confirmed)
            return;
    }

    const logoutButton = document.getElementById(
        "logoutButton"
    );

    const selector = document.getElementById(
        "chipSeasonSelector"
    );

    const selectorWasDisabled = selector.disabled;

    chipPageLoggingOut = true;

    logoutButton.disabled = true;
    selector.disabled = true;

    renderChipAvailability();
    updateChipAvailabilityControls();

    try {

        await apiLogout();

    } catch (error) {

        console.error(
            "Chips page logout failed:",
            error
        );

        chipPageLoggingOut = false;

        logoutButton.disabled = false;
        selector.disabled = selectorWasDisabled;

        renderChipAvailability();
        updateChipAvailabilityControls();

        window.alert(
            `Unable to log out: ${error.message}`
        );

        return;
    }

    // Only discard the draft after successful logout.

    chipDraftWindows =
        copyChipWindows(chipSavedWindows);

    window.location.replace("index.html");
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
        chipPagePlayers.length * chipSavedWindows.length;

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


// ===================== CHIP OVERVIEW MESSAGES ==================

function renderChipOverviewMessage() {

    const messageElement =
        document.getElementById("chipOverviewMessage");

    if (!messageElement)
        return;


    // RESET PREVIOUS MESSAGE

    messageElement.replaceChildren();

    messageElement.classList.remove(
        "chip-overview-warning",
        "chip-overview-info"
    );

    messageElement.hidden = true;


    const messages = [];

    const warnings = [];


    // CONFIGURATION STATUS

    if (chipSavedWindows.length === 0) {

        messages.push(
            "Chip availability has not been configured " +
            "for this season."
        );
    }


    // PLAYER STATUS

    if (chipPagePlayers.length === 0) {

        messages.push(
            "No active players are configured " +
            "for this season."
        );
    }


    // CHECK EACH ACTIVE PLAYER

    for (const player of chipPagePlayers) {

        const playerName =
            player.players?.name ?? "Unknown";

        const chips = chipPageData.filter(
            chip => chip.player_id === player.player_id
        );


        for (const chipCode of CHIP_CODES) {

            const allocation =
                allocatePlayerChipUsage(chips, chipCode);

            const chipName =
                getChipDisplayName(chipCode);


            // USAGE OUTSIDE CONFIGURED WINDOWS

            for (const usage of allocation.unassignedUsages) {

                warnings.push(
                    `${playerName}: ${chipName} ` +
                    `GW${usage.gameweek} does not match ` +
                    "a unique availability window."
                );
            }


            // MULTIPLE USES WITHIN ONE WINDOW

            for (const slot of allocation.slots) {

                if (slot.gameweeks.length <= 1)
                    continue;

                const gameweeks = slot.gameweeks
                    .map(gameweek => `GW${gameweek}`)
                    .join(", ");

                warnings.push(
                    `${playerName}: ${chipName} ` +
                    `Set ${slot.chip_set} contains ` +
                    `multiple uses (${gameweeks}).`
                );
            }
        }


        // UNRECOGNISED CHIP TYPES

        for (const usage of chips) {

            if (CHIP_CODES.includes(usage.chip))
                continue;

            warnings.push(
                `${playerName}: Unrecognised chip ` +
                `${usage.chip ?? "Unknown"} ` +
                `in GW${usage.gameweek}.`
            );
        }
    }


    // NO MESSAGE REQUIRED

    if (messages.length === 0 && warnings.length === 0)
        return;


    messageElement.hidden = false;

    messageElement.classList.add(
        warnings.length > 0
            ? "chip-overview-warning"
            : "chip-overview-info"
    );


    const messageLines = [...messages];

    if (warnings.length > 0) {

        messageLines.push(
            `Chip usage discrepancies detected: ${warnings.length}`
        );

        messageLines.push(...warnings);
    }

    messageElement.textContent =
        messageLines.join("\n");
}


// ===================== RENDER CHIP OVERVIEW ====================

function renderChipOverview() {

    console.log("chips.js: renderChipOverview Called");

    renderChipOverviewMessage();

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

        for (const chipCode of CHIP_CODES) {

            const chipCell = document.createElement("td");

            chipCell.appendChild(
                getChipGameweek(chips, chipCode)
            );

            row.appendChild(chipCell);
        }

        tbody.appendChild(row);
    });
}


// ===================== CHIP WINDOW ALLOCATION ==================

function allocatePlayerChipUsage(chips, chipCode) {

    // Use saved configuration only.

    const windows = chipSavedWindows
        .filter(window => window.chip === chipCode)
        .sort((a, b) => a.chip_set - b.chip_set);


    // Create one slot for each configured allocation.

    const slots = windows.map(window => ({

        ...window,

        gameweeks: []
    }));


    const unassignedUsages = [];


    // Match usage to the configured availability window.

    const usages = chips
        .filter(chip => chip.chip === chipCode)
        .sort((a, b) => a.gameweek - b.gameweek);


    for (const usage of usages) {

        const matchingSlots = slots.filter(slot =>

            usage.gameweek >= slot.start_gameweek
            && usage.gameweek <= slot.end_gameweek
        );


        if (matchingSlots.length !== 1) {

            unassignedUsages.push(usage);

            continue;
        }


        matchingSlots[0].gameweeks.push(
            usage.gameweek
        );
    }


    return {
        slots,
        unassignedUsages
    };
}

// ====================== GET GAMEWEEK CHIP ======================

function getChipGameweek(chips, chipCode) {

    const allocation =
        allocatePlayerChipUsage(chips, chipCode);


    const fragment =
        document.createDocumentFragment();


    // NO CONFIGURED ALLOCATIONS

    if (allocation.slots.length === 0) {

        const emptyElement =
            document.createElement("span");

        emptyElement.className =
            "chip-not-allocated";

        emptyElement.textContent =
            chipSavedWindows.length === 0
                ? "Not configured"
                : "Not allocated";

        fragment.appendChild(emptyElement);
    }


    // RENDER CONFIGURED ALLOCATIONS

    for (const slot of allocation.slots) {

        const chipSet =
            document.createElement("div");

        chipSet.className = "chip-set";


        chipSet.title =
            `Available GW${slot.start_gameweek}` +
            `\u2013${slot.end_gameweek}`;


        const setLabel =
            document.createElement("span");

        setLabel.textContent =
            `Set ${slot.chip_set}`;


        const gameweekElement =
            document.createElement("strong");

        gameweekElement.textContent =
            slot.gameweeks.length > 0
                ? slot.gameweeks.map(
                    gameweek => `GW${gameweek}`
                ).join(" / ")
                : "\u2014";


        // Identify multiple uses within one allocation.

        if (slot.gameweeks.length > 1) {

            chipSet.classList.add(
                "chip-usage-warning"
            );

            chipSet.title +=
                " | Multiple uses within this allocation";
        }


        chipSet.appendChild(setLabel);

        chipSet.appendChild(gameweekElement);

        fragment.appendChild(chipSet);
    }


    // RETAIN USAGE OUTSIDE CONFIGURED WINDOWS

    for (const usage of allocation.unassignedUsages) {

        const warningElement =
            document.createElement("div");

        warningElement.className =
            "chip-set chip-usage-warning";


        const warningLabel =
            document.createElement("span");

        warningLabel.textContent =
            "Unassigned";


        const gameweekElement =
            document.createElement("strong");

        gameweekElement.textContent =
            `GW${usage.gameweek}`;


        warningElement.title =
            "Chip usage does not match exactly one " +
            "configured availability window";


        warningElement.appendChild(warningLabel);

        warningElement.appendChild(gameweekElement);

        fragment.appendChild(warningElement);
    }


    return fragment;
}

// ============================ START ============================

startupChips();