
let prizePageSeason = null;
let prizePlayerCount = 0;
let prizePeriodCount = 0;
let prizePageReady = false;
let prizeSaveInProgress = false;

const PRIZE_INPUT_IDS = [
    "entryFee",
    "overallPercent",
    "periodPercent",
    "highestGameweekPercent",
    "captainPercent"
];

// =========================== STARTUP ===========================

async function startupPrizes() {

    console.log("prizes.js: startupPrizes Called");

    setPrizeControlsDisabled(true);

    const loggedIn = await requireLogin();

    if (!loggedIn)
        return;

    setActiveNavigation("prizes");
    setupLogout();

    try {

        prizePageSeason = await getActiveSeason();

        document.getElementById("prizeSeasonName").textContent =
            prizePageSeason.name;

        const [playerCount, periods, settings] = await Promise.all([
            getActivePlayerCount(prizePageSeason.id),
            getCompetitionPeriods(prizePageSeason.id),
            loadPrizeSettings(prizePageSeason.id)
        ]);

        prizePlayerCount = playerCount;
        prizePeriodCount = periods.length;

        document.getElementById("prizePlayerCount").textContent =
            prizePlayerCount;

        populatePrizeSettings(settings);
        setupPrizeEvents();

        prizePageReady = true;

        setPrizeControlsDisabled(false);
        updatePrizePreview();

        console.log("Prize settings page started successfully.");

    }
    catch (error) {

        console.error("Prize settings startup failed:", error);

        prizePageReady = false;

        setPrizeControlsDisabled(true);

        setPrizeMessage(
            `Unable to load prize settings: ${error.message}`
        );
    }
}

// ====================== POPULATE SETTINGS ======================

function populatePrizeSettings(settings) {

    console.log("prizes.js: populatePrizeSettings Called");

    document.getElementById("entryFee").value =
        settings?.entry_fee ?? 50;

    document.getElementById("overallPercent").value =
        settings?.overall_percent ?? 40;

    document.getElementById("periodPercent").value =
        settings?.period_percent ?? 40;

    document.getElementById("highestGameweekPercent").value =
        settings?.highest_gameweek_percent ?? 10;

    document.getElementById("captainPercent").value =
        settings?.captain_percent ?? 10;
}

// =========================== EVENTS ===========================

function setupPrizeEvents() {

    console.log("prizes.js: setupPrizeEvents Called");

    PRIZE_INPUT_IDS.forEach(id => {

        document.getElementById(id).addEventListener(
            "input",
            () => {
                setPrizeMessage("");
                updatePrizePreview();
            }
        );
    });

    document.getElementById("savePrizeSettingsButton")
        .addEventListener("click", saveCurrentPrizeSettings);
}

// ====================== FORM CONTROL STATE ======================

function setPrizeControlsDisabled(disabled) {

    PRIZE_INPUT_IDS.forEach(id => {

        document.getElementById(id).disabled = disabled;
    });

    document.getElementById("savePrizeSettingsButton").disabled =
        disabled;
}

function setPrizeMessage(message) {

    document.getElementById("prizeSettingsMessage").textContent =
        message;
}

// ====================== NUMERIC VALIDATION ======================

function readPrizeNumber(id, label, maximum) {

    const input = document.getElementById(id);
    const rawValue = input.value.trim();

    if (input.validity.badInput || rawValue === "") {

        throw new Error(`${label} must contain a valid number.`);
    }

    const value = Number(rawValue);

    if (!Number.isFinite(value)) {

        throw new Error(`${label} must contain a valid number.`);
    }

    if (value < 0 || value > maximum) {

        throw new Error(
            `${label} must be between 0 and ${maximum}.`
        );
    }

    // Accept ordinary decimal values with up to two decimal places.

    if (!/^(?:\d+(?:\.\d{0,2})?|\.\d{1,2})$/.test(rawValue)) {

        throw new Error(
            `${label} must have no more than two decimal places.`
        );
    }

    return Math.round(value * 100);
}

// ====================== READ FORM VALUES ======================

function getPrizeFormValues() {

    const entryFee = readPrizeNumber(
        "entryFee",
        "Entry fee",
        99999999.99
    );

    const overall = readPrizeNumber(
        "overallPercent",
        "Overall winner percentage",
        100
    );

    const period = readPrizeNumber(
        "periodPercent",
        "Period competition percentage",
        100
    );

    const highestGameweek = readPrizeNumber(
        "highestGameweekPercent",
        "Highest gameweek percentage",
        100
    );

    const captain = readPrizeNumber(
        "captainPercent",
        "Captain prize percentage",
        100
    );

    return {

        entryFee: (entryFee / 100).toFixed(2),

        overallPercent: (overall / 100).toFixed(2),

        periodPercent: (period / 100).toFixed(2),

        highestGameweekPercent:
            (highestGameweek / 100).toFixed(2),

        captainPercent: (captain / 100).toFixed(2),

        totalPercentHundredths:
            overall + period + highestGameweek + captain
    };
}

// ===================== PRIZE PREVIEW PANEL =====================

function updatePrizePreview() {

    if (!prizePageReady)
        return;

    let values;

    try {

        values = getPrizeFormValues();

    }
    catch (error) {

        clearPrizePreview();

        return;
    }

    const totalPercent =
        values.totalPercentHundredths / 100;

    document.getElementById("prizePercentTotal").textContent =
        `${totalPercent}%`;

    const pot =
        prizePlayerCount * Number(values.entryFee);

    const overall =
        pot * Number(values.overallPercent) / 100;

    const periodFund =
        pot * Number(values.periodPercent) / 100;

    const highestGameweek =
        pot * Number(values.highestGameweekPercent) / 100;

    const captain =
        pot * Number(values.captainPercent) / 100;

    document.getElementById("prizePot").textContent =
        formatCurrency(pot);

    document.getElementById("previewOverall").textContent =
        formatCurrency(overall);

    document.getElementById("previewPeriodFund").textContent =
        formatCurrency(periodFund);

    document.getElementById("previewPeriodEach").textContent =
        prizePeriodCount > 0
            ? `${formatCurrency(periodFund / prizePeriodCount)} per period`
            : "No competition periods configured";

    document.getElementById("previewHighestGameweek").textContent =
        formatCurrency(highestGameweek);

    document.getElementById("previewCaptain").textContent =
        formatCurrency(captain);
}

function clearPrizePreview() {

    const previewIds = [
        "prizePercentTotal",
        "prizePot",
        "previewOverall",
        "previewPeriodFund",
        "previewPeriodEach",
        "previewHighestGameweek",
        "previewCaptain"
    ];

    previewIds.forEach(id => {

        document.getElementById(id).textContent = "\u2014";
    });
}

// ========================= SAVE BUTTON =========================

async function saveCurrentPrizeSettings() {

    console.log("prizes.js: saveCurrentPrizeSettings Called");

    if (!prizePageReady || prizeSaveInProgress)
        return;

    setPrizeMessage("");

    let values;

    try {

        values = getPrizeFormValues();

    }
    catch (error) {

        setPrizeMessage(error.message);

        return;
    }

    if (values.totalPercentHundredths !== 10000) {

        const totalPercent =
            values.totalPercentHundredths / 100;

        setPrizeMessage(
            `Prize percentages must total 100%. Current total: ${totalPercent}%.`
        );

        return;
    }

    prizeSaveInProgress = true;

    setPrizeControlsDisabled(true);
    setPrizeMessage("Saving prize settings...");

    try {

        const activeSeason = await getActiveSeason();

        if (activeSeason.id !== prizePageSeason.id) {

            prizePageReady = false;

            setPrizeMessage(
                "The active season has changed. Reload the page before saving."
            );

            return;
        }

        const savedSettings = await savePrizeSettings(
            prizePageSeason.id,
            values
        );

        populatePrizeSettings(savedSettings);

        updatePrizePreview();

        setPrizeMessage("Prize settings saved successfully.");

    }
    catch (error) {

        console.error("Unable to save prize settings:", error);

        setPrizeMessage(
            `Unable to save prize settings: ${error.message}`
        );

    }
    finally {

        prizeSaveInProgress = false;

        setPrizeControlsDisabled(!prizePageReady);
    }
}

// ====================== UTILS ======================

function formatCurrency(value) {

    return new Intl.NumberFormat("en-GB", {

        style: "currency",
        currency: "GBP"

    }).format(value);
}

// ====================== START ======================

startupPrizes();
