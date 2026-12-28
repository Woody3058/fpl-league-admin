
let historicalImportSeasons = [];
let historicalImportData = null;
let historicalPageReady = false;
let historicalBusy = false;

const HISTORICAL_MAX_RECORDS = 5000;


// =========================== HELPERS ===========================

function historicalElement(id) {

    return document.getElementById(id);

}


function setHistoricalMessage(message) {

    historicalElement(
        "historicalImportMessage"
    ).textContent = message;

}


function getHistoricalSeasonYear(seasonCode) {

    const match = /^([0-9]{4})-([0-9]{2})$/.exec(
        seasonCode
    );

    if (!match)
        return null;

    const startYear = Number(match[1]);
    const endYear = Number(match[2]);

    if (
        startYear < 1 ||
        endYear !== (startYear + 1) % 100
    ) {
        return null;
    }

    return startYear;

}


function updateHistoricalControls() {

    const disabled = (
        !historicalPageReady ||
        historicalBusy
    );

    const previewDisabled = (
        disabled ||
        !historicalImportData
    );

    historicalElement(
        "historicalSeasonSelector"
    ).disabled = disabled;

    historicalElement(
        "historicalScoreFile"
    ).disabled = disabled;

    historicalElement(
        "previewHistoricalButton"
    ).disabled = disabled;

    historicalElement(
        "historicalOverwriteExisting"
    ).disabled = previewDisabled;

    historicalElement(
        "importHistoricalButton"
    ).disabled = previewDisabled;

    document.querySelectorAll(
        ".historical-player-map"
    ).forEach(selector => {

        selector.disabled = previewDisabled;

    });

}


function resetHistoricalPreview() {

    historicalImportData = null;

    historicalElement(
        "historicalPlayerMappingSection"
    ).style.display = "none";

    historicalElement(
        "historicalScorePreviewSection"
    ).style.display = "none";

    historicalElement(
        "historicalOverwriteExisting"
    ).checked = false;

    document.querySelector(
        "#historicalPlayerMappingTable tbody"
    ).replaceChildren();

    document.querySelector(
        "#historicalScorePreviewTable thead"
    ).replaceChildren();

    document.querySelector(
        "#historicalScorePreviewTable tbody"
    ).replaceChildren();

    updateHistoricalControls();

}


// =========================== STARTUP ===========================

async function startupHistoricalImport() {

    console.log(
        "historical-import.js: startupHistoricalImport Called"
    );

    updateHistoricalControls();

    try {

        const loggedIn = await requireLogin();

        if (!loggedIn)
            return;

        setActiveNavigation("seasons");
        setupLogout();

        if (typeof XLSX === "undefined") {

            throw new Error(
                "The Excel processing library could not be loaded."
            );

        }

        historicalImportSeasons = await getAllSeasons();

        populateHistoricalSeasonSelector();

        historicalElement(
            "historicalSeasonSelector"
        ).addEventListener("change", () => {

            resetHistoricalPreview();
            setHistoricalMessage("");

        });

        historicalElement(
            "historicalScoreFile"
        ).addEventListener("change", () => {

            resetHistoricalPreview();
            setHistoricalMessage("");

        });

        historicalElement(
            "previewHistoricalButton"
        ).addEventListener(
            "click",
            previewHistoricalScores
        );

        historicalElement(
            "importHistoricalButton"
        ).addEventListener(
            "click",
            importHistoricalScores
        );

        historicalPageReady = true;

        updateHistoricalControls();

        console.log(
            "Historical import page started successfully."
        );

    }
    catch (error) {

        console.error(
            "Historical import startup failed:",
            error
        );

        historicalPageReady = false;

        updateHistoricalControls();

        setHistoricalMessage(
            error.message ||
            "Unable to load historical score import."
        );

    }

}


// ======================= SEASON SELECTOR =======================

function populateHistoricalSeasonSelector() {

    const selector = historicalElement(
        "historicalSeasonSelector"
    );

    selector.replaceChildren();

    const activeSeason = historicalImportSeasons.find(
        season => season.active
    );

    if (!activeSeason) {

        throw new Error(
            "No active season exists."
        );

    }

    const activeYear = getHistoricalSeasonYear(
        activeSeason.seasonCode
    );

    if (activeYear === null) {

        throw new Error(
            "The active season has an invalid season code."
        );

    }

    const historicalSeasons = historicalImportSeasons
        .filter(season => {

            const year = getHistoricalSeasonYear(
                season.seasonCode
            );

            return (
                !season.active &&
                year !== null &&
                year < activeYear
            );

        })
        .sort((a, b) => {

            return (
                getHistoricalSeasonYear(b.seasonCode) -
                getHistoricalSeasonYear(a.seasonCode)
            );

        });

    if (historicalSeasons.length === 0) {

        throw new Error(
            "No eligible historical seasons are available."
        );

    }

    historicalSeasons.forEach(season => {

        const option = document.createElement("option");

        option.value = season.id;
        option.textContent = season.name;

        selector.appendChild(option);

    });

}


// ====================== COMPETITION PERIODS ====================

function getHistoricalPeriodDefinitions(
    season,
    configuredPeriods
) {

    if (configuredPeriods.length > 0) {

        return configuredPeriods.map(period => ({

            period: period.period_number,
            startGameweek: period.start_gameweek,
            endGameweek: period.end_gameweek

        }));

    }

    // Legacy historical season fallback.
    // No database records are created.

    const periods = [];

    for (
        let start = 1, period = 1;
        start <= season.totalGameweeks;
        start += 4, period++
    ) {

        periods.push({

            period: period,
            startGameweek: start,
            endGameweek: Math.min(
                start + 3,
                season.totalGameweeks
            )

        });

    }

    return periods;

}


// ======================== SCORE VALIDATION =====================

function isHistoricalBlank(value) {

    return (
        value === null ||
        value === undefined ||
        (
            typeof value === "string" &&
            value.trim() === ""
        )
    );

}


function parseHistoricalScore(value, location) {

    if (isHistoricalBlank(value))
        return null;

    if (
        typeof value !== "number" &&
        typeof value !== "string"
    ) {

        throw new Error(
            `Invalid score at ${location}.`
        );

    }

    const text = String(value).trim();

    if (!/^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/.test(text)) {

        throw new Error(
            `Invalid score at ${location}: ${text}.`
        );

    }

    const unsigned = text.replace(/^[+-]/, "");

    const parts = unsigned.split(".");

    const integerPart = (
        parts[0].replace(/^0+/, "") || "0"
    );

    const decimalPart = (
        parts[1] || ""
    ).replace(/0+$/, "");

    if (decimalPart.length > 6) {

        throw new Error(
            `Score at ${location} exceeds six decimal places.`
        );

    }

    if (integerPart.length > 12) {

        throw new Error(
            `Score at ${location} exceeds the permitted magnitude.`
        );

    }

    // Preserve decimal values as strings when
    // submitting them to the Python API.

    const sign = text.startsWith("-") ? "-" : "";

    return (
        sign +
        integerPart +
        (
            decimalPart
                ? `.${decimalPart}`
                : ""
        )
    );

}


// ========================= EXCEL PARSING =======================

function parseHistoricalWorkbook(
    workbook,
    periodDefinitions
) {

    if (!workbook.SheetNames.length) {

        throw new Error(
            "The Excel workbook contains no worksheets."
        );

    }

    const worksheet = workbook.Sheets[
        workbook.SheetNames[0]
    ];

    const rows = XLSX.utils.sheet_to_json(
        worksheet,
        {
            header: 1,
            defval: null,
            raw: true,
            blankrows: true
        }
    );

    if (!rows || rows.length < 3) {

        throw new Error(
            "Excel file does not contain enough data."
        );

    }

    // Player names remain on Excel row 2.

    const playerColumns = [];

    const playerNames = new Set();

    const header = rows[1] || [];

    const maximumColumns = rows.reduce(
        (maximum, row) => Math.max(
            maximum,
            row.length
        ),
        header.length
    );

    for (
        let column = 1;
        column < maximumColumns;
        column++
    ) {

        const name = isHistoricalBlank(header[column])
            ? ""
            : String(header[column]).trim();

        if (!name) {

            const containsScores = rows
                .slice(2)
                .some(row => {

                    return !isHistoricalBlank(
                        row[column]
                    );

                });

            if (containsScores) {

                throw new Error(
                    `Excel column ${column + 1} contains ` +
                    "scores but has no player name."
                );

            }

            continue;

        }

        const normalisedName = name.toLowerCase();

        if (playerNames.has(normalisedName)) {

            throw new Error(
                `Duplicate Excel player name: ${name}.`
            );

        }

        playerNames.add(normalisedName);

        playerColumns.push({

            name: name,
            column: column

        });

    }

    if (playerColumns.length === 0) {

        throw new Error(
            "No player names were found on Excel row 2."
        );

    }

    const periodsByEndGameweek = new Map();

    const periodNumbers = new Set();

    periodDefinitions.forEach(period => {

        if (
            periodsByEndGameweek.has(period.endGameweek) ||
            periodNumbers.has(period.period)
        ) {

            throw new Error(
                "The season contains ambiguous competition periods."
            );

        }

        periodsByEndGameweek.set(
            period.endGameweek,
            period
        );

        periodNumbers.add(period.period);

    });

    const periods = [];

    const importedPeriods = new Set();

    let scoreCount = 0;

    for (
        let rowIndex = 2;
        rowIndex < rows.length;
        rowIndex++
    ) {

        const row = rows[rowIndex];

        const gameweekValue = row[0];

        // Ignore completely empty rows.

        if (row.every(isHistoricalBlank))
            continue;

        const hasScores = playerColumns.some(
            player => !isHistoricalBlank(
                row[player.column]
            )
        );

        // Ignore descriptive rows without scores.

        if (
            !hasScores &&
            (
                isHistoricalBlank(gameweekValue) ||
                !Number.isInteger(Number(gameweekValue))
            )
        ) {
            continue;
        }

        const validGameweekValue = (
            typeof gameweekValue === "number" ||
            (
                typeof gameweekValue === "string" &&
                /^\d+$/.test(gameweekValue.trim())
            )
        );

        const endGameweek = Number(gameweekValue);

        if (
            !validGameweekValue ||
            !Number.isInteger(endGameweek) ||
            !periodsByEndGameweek.has(endGameweek)
        ) {

            throw new Error(
                `Invalid period end gameweek on Excel row ` +
                `${rowIndex + 1}: ${gameweekValue}.`
            );

        }

        const definition = periodsByEndGameweek.get(
            endGameweek
        );

        if (importedPeriods.has(definition.period)) {

            throw new Error(
                `Duplicate period P${definition.period} ` +
                `on Excel row ${rowIndex + 1}.`
            );

        }

        importedPeriods.add(definition.period);

        const scores = playerColumns.map(player => {

            const total = parseHistoricalScore(
                row[player.column],
                `row ${rowIndex + 1}, player ${player.name}`
            );

            if (total !== null)
                scoreCount++;

            return {

                playerName: player.name,
                periodTotal: total

            };

        });

        periods.push({

            period: definition.period,
            endGameweek: endGameweek,
            scores: scores

        });

    }

    if (periods.length === 0 || scoreCount === 0) {

        throw new Error(
            "No historical period scores were found."
        );

    }

    periods.sort(
        (a, b) => a.period - b.period
    );

    return {

        periods: periods,
        scoreCount: scoreCount

    };

}


// ========================= PREVIEW FILE ========================

async function previewHistoricalScores() {

    if (!historicalPageReady || historicalBusy)
        return;

    resetHistoricalPreview();

    setHistoricalMessage("");

    const seasonId = Number(
        historicalElement(
            "historicalSeasonSelector"
        ).value
    );

    const file = historicalElement(
        "historicalScoreFile"
    ).files?.[0];

    if (!Number.isSafeInteger(seasonId) || seasonId <= 0) {

        setHistoricalMessage(
            "Please select a historical season."
        );

        return;

    }

    if (!file) {

        setHistoricalMessage(
            "Please select an Excel file."
        );

        return;

    }

    if (!/\.(xlsx|xls)$/i.test(file.name)) {

        setHistoricalMessage(
            "Please select a valid .xlsx or .xls file."
        );

        return;

    }

    historicalBusy = true;

    updateHistoricalControls();

    try {

        setHistoricalMessage(
            "Loading season information and reading Excel file..."
        );

        const [
            season,
            activeSeason,
            seasonPlayers,
            configuredPeriods,
            buffer
        ] = await Promise.all([

            getSeason(seasonId),
            getActiveSeason(),
            getAllSeasonPlayers(seasonId),
            getCompetitionPeriods(seasonId),
            file.arrayBuffer()

        ]);

        const seasonYear = getHistoricalSeasonYear(
            season.seasonCode
        );

        const activeYear = getHistoricalSeasonYear(
            activeSeason.seasonCode
        );

        if (
            season.active ||
            seasonYear === null ||
            activeYear === null ||
            seasonYear >= activeYear
        ) {

            throw new Error(
                "The selected season is no longer eligible " +
                "for historical imports."
            );

        }

        if (seasonPlayers.length === 0) {

            throw new Error(
                "No players are registered for the selected season."
            );

        }

        const databasePlayers = seasonPlayers.map(
            membership => ({

                id: membership.player_id,
                name: membership.players.name,
                active: membership.active

            })
        );

        const periodDefinitions = (
            getHistoricalPeriodDefinitions(
                season,
                configuredPeriods
            )
        );

        const workbook = XLSX.read(
            buffer,
            {
                type: "array"
            }
        );

        const parsed = parseHistoricalWorkbook(
            workbook,
            periodDefinitions
        );

        historicalImportData = {

            seasonId: seasonId,
            seasonName: season.name,
            file: file,
            periods: parsed.periods,
            databasePlayers: databasePlayers

        };

        renderHistoricalScorePreview(
            parsed.periods,
            databasePlayers
        );

        const periodSource = configuredPeriods.length
            ? "configured competition periods"
            : "legacy competition periods";

        setHistoricalMessage(
            `${parsed.periods.length} periods and ` +
            `${parsed.scoreCount} scores read from ${file.name}. ` +
            `Using ${periodSource}. ` +
            "Please review the player mappings."
        );

    }
    catch (error) {

        console.error(
            "Historical Excel preview error:",
            error
        );

        resetHistoricalPreview();

        setHistoricalMessage(
            error.message ||
            "Unable to preview the Excel file."
        );

    }
    finally {

        historicalBusy = false;

        updateHistoricalControls();

    }

}


// ======================= RENDER PREVIEW ========================

function appendHistoricalCell(row, tag, value) {

    const cell = document.createElement(tag);

    cell.textContent = value;

    row.appendChild(cell);

    return cell;

}


function appendHistoricalOption(
    selector,
    value,
    label
) {

    const option = document.createElement("option");

    option.value = value;
    option.textContent = label;

    selector.appendChild(option);

}


function renderHistoricalScorePreview(
    periods,
    databasePlayers
) {

    const playerNames = periods[0].scores.map(
        score => score.playerName
    );

    const mappingBody = document.querySelector(
        "#historicalPlayerMappingTable tbody"
    );

    mappingBody.replaceChildren();

    playerNames.forEach((excelPlayerName, index) => {

        const matchingPlayers = databasePlayers.filter(
            player => {

                return (
                    player.name.trim().toLowerCase() ===
                    excelPlayerName.trim().toLowerCase()
                );

            }
        );

        const matchingPlayer = matchingPlayers.length === 1
            ? matchingPlayers[0]
            : null;

        const row = document.createElement("tr");

        const excelCell = document.createElement("td");

        const nameElement = document.createElement("strong");

        nameElement.textContent = excelPlayerName;

        const status = document.createElement("div");

        status.className = "historical-map-status";

        excelCell.appendChild(nameElement);
        excelCell.appendChild(status);

        const databaseCell = document.createElement("td");

        const selector = document.createElement("select");

        selector.className = "historical-player-map";

        selector.dataset.columnIndex = index;

        selector.setAttribute(
            "aria-label",
            `Database player for ${excelPlayerName}`
        );

        appendHistoricalOption(
            selector,
            "",
            "Select player"
        );

        appendHistoricalOption(
            selector,
            "ignore",
            "Ignore"
        );

        databasePlayers.forEach(player => {

            appendHistoricalOption(
                selector,
                player.id,
                player.name +
                (player.active ? "" : " (Inactive)")
            );

        });

        if (matchingPlayer) {

            selector.value = String(
                matchingPlayer.id
            );

        }

        function updateMappingStatus(automatic = false) {

            row.classList.remove(
                "historical-map-matched",
                "historical-map-unmapped"
            );

            if (selector.value === "ignore") {

                status.textContent = "Ignored";

            }
            else if (selector.value) {

                row.classList.add(
                    "historical-map-matched"
                );

                status.textContent = automatic
                    ? "Matched automatically"
                    : "Mapped manually";

            }
            else {

                row.classList.add(
                    "historical-map-unmapped"
                );

                status.textContent = "Needs mapping";

            }

        }

        updateMappingStatus(
            Boolean(matchingPlayer)
        );

        selector.addEventListener("change", () => {

            updateMappingStatus();

            setHistoricalMessage("");

        });

        databaseCell.appendChild(selector);

        row.appendChild(excelCell);
        row.appendChild(databaseCell);

        mappingBody.appendChild(row);

    });

    const previewHead = document.querySelector(
        "#historicalScorePreviewTable thead"
    );

    const previewBody = document.querySelector(
        "#historicalScorePreviewTable tbody"
    );

    previewHead.replaceChildren();
    previewBody.replaceChildren();

    const headerRow = document.createElement("tr");

    appendHistoricalCell(
        headerRow,
        "th",
        "Period"
    );

    appendHistoricalCell(
        headerRow,
        "th",
        "End GW"
    );

    playerNames.forEach(playerName => {

        appendHistoricalCell(
            headerRow,
            "th",
            playerName
        );

    });

    previewHead.appendChild(headerRow);

    periods.forEach(period => {

        const row = document.createElement("tr");

        appendHistoricalCell(
            row,
            "td",
            `P${period.period}`
        );

        appendHistoricalCell(
            row,
            "td",
            `GW${period.endGameweek}`
        );

        period.scores.forEach(score => {

            appendHistoricalCell(
                row,
                "td",
                score.periodTotal ?? "\u2014"
            );

        });

        previewBody.appendChild(row);

    });

    historicalElement(
        "historicalPlayerMappingSection"
    ).style.display = "block";

    historicalElement(
        "historicalScorePreviewSection"
    ).style.display = "block";

}


// ======================== BUILD RECORDS ========================

function buildHistoricalImportRecords(data) {

    const mappingSelectors = document.querySelectorAll(
        ".historical-player-map"
    );

    const mappings = new Map();

    const mappedPlayerIds = new Set();

    const validPlayerIds = new Set(
        data.databasePlayers.map(player => player.id)
    );

    if (
        mappingSelectors.length !==
        data.periods[0].scores.length
    ) {

        throw new Error(
            "Player mapping is incomplete. Preview the file again."
        );

    }

    for (const selector of mappingSelectors) {

        const index = Number(
            selector.dataset.columnIndex
        );

        if (!selector.value) {

            throw new Error(
                "Please map or ignore every Excel player."
            );

        }

        if (selector.value === "ignore") {

            mappings.set(index, null);

            continue;

        }

        const playerId = Number(selector.value);

        if (
            !Number.isSafeInteger(playerId) ||
            !validPlayerIds.has(playerId)
        ) {

            throw new Error(
                "An invalid database player has been selected."
            );

        }

        if (mappedPlayerIds.has(playerId)) {

            throw new Error(
                "The same database player has been " +
                "mapped more than once."
            );

        }

        mappedPlayerIds.add(playerId);

        mappings.set(index, playerId);

    }

    const records = [];

    data.periods.forEach(period => {

        period.scores.forEach((score, index) => {

            const playerId = mappings.get(index);

            if (
                playerId === null ||
                playerId === undefined ||
                score.periodTotal === null
            ) {
                return;
            }

            records.push({

                player_id: playerId,
                period: period.period,
                period_total: score.periodTotal

            });

        });

    });

    if (records.length === 0) {

        throw new Error(
            "There are no scores to import."
        );

    }

    if (records.length > HISTORICAL_MAX_RECORDS) {

        throw new Error(
            "An import cannot exceed 5000 score records."
        );

    }

    return records;

}


// =========================== IMPORT ============================

async function importHistoricalScores() {

    if (
        !historicalPageReady ||
        historicalBusy ||
        !historicalImportData
    ) {
        return;
    }

    const data = historicalImportData;

    const selectedSeasonId = Number(
        historicalElement(
            "historicalSeasonSelector"
        ).value
    );

    const selectedFile = historicalElement(
        "historicalScoreFile"
    ).files?.[0];

    if (
        selectedSeasonId !== data.seasonId ||
        selectedFile !== data.file
    ) {

        resetHistoricalPreview();

        setHistoricalMessage(
            "The season or file has changed. Preview again."
        );

        return;

    }

    let records;

    try {

        records = buildHistoricalImportRecords(data);

    }
    catch (error) {

        setHistoricalMessage(error.message);

        return;

    }

    const overwriteExisting = historicalElement(
        "historicalOverwriteExisting"
    ).checked;

    const overwriteMessage = overwriteExisting

        ? "Existing scores WILL be overwritten where applicable."

        : "Existing scores are protected from overwriting.";

    const confirmed = window.confirm(

        `Import ${records.length} historical period scores ` +
        `into ${data.seasonName}?\n\n` +
        overwriteMessage

    );

    if (!confirmed)
        return;

    historicalBusy = true;

    updateHistoricalControls();

    try {

        setHistoricalMessage(
            `Importing ${records.length} scores ` +
            `into ${data.seasonName}...`
        );

        const result = await upsertHistoricalPeriodScores(

            data.seasonId,
            records,
            overwriteExisting

        );

        resetHistoricalPreview();

        setHistoricalMessage(

            `Historical import completed successfully ` +
            `for ${data.seasonName}. ` +
            `Total: ${result.total_records}. ` +
            `Inserted: ${result.inserted_count}. ` +
            `Updated: ${result.updated_count}.`

        );

    }
    catch (error) {

        console.error(
            "Historical score import failed:",
            error
        );

        setHistoricalMessage(

            error.message ||
            "Unable to import historical scores."

        );

    }
    finally {

        historicalBusy = false;

        updateHistoricalControls();

    }

}


// ============================ START ============================

startupHistoricalImport();
