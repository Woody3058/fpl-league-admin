const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const source = fs.readFileSync(
    process.argv[2] || path.join(__dirname, "../js/scores.js"), "utf8"
);
const elements = new Map();
class MockElement {
    constructor() {
        this.value = "";
        this.disabled = true;
        this.textContent = "";
        this.children = [];
        this.classList = { add() {}, toggle() {} };
        this.events = {};
    }
    add(option) { this.children.push(option); }
    appendChild(child) { this.children.push(child); }
    append(...children) { this.children.push(...children); }
    replaceChildren() { this.children = []; }
    addEventListener(name, fn) { this.events[name] = fn; }
}
const get = id => {
    if (!elements.has(id)) elements.set(id, new MockElement());
    return elements.get(id);
};
const eligibility = {
    season_id: 8, database_gameweek: 18, total_gameweeks: 38,
    checked_at: "2027-01-01T12:00:00Z",
    gameweeks: [
        { gameweek: 17, results_eligible: true, selections_eligible: false },
        { gameweek: 18, results_eligible: true, selections_eligible: false },
        { gameweek: 19, is_current: true, selections_eligible: true,
          results_eligible: false, results_reason: "Not finalised." },
        { gameweek: 20, selections_eligible: false,
          results_eligible: false, selections_reason: "Deadline not elapsed." }
    ]
};
let eligibilityResponse = eligibility;
let eligibilityError = null;
let posts = [];
const context = vm.createContext({
    console: { log() {}, error() {} },
    document: {
        addEventListener() {},
        getElementById: get,
        querySelectorAll() { return []; },
        createElement() { return new MockElement(); }
    },
    Option: class { constructor(text, value) { this.text = text; this.value = value; } },
    window: { confirm: () => true },
    getImportEligibility: async () => {
        if (eligibilityError) throw eligibilityError;
        return eligibilityResponse;
    },
    getActiveSeason: async () => ({ id: 8, currentGameweek: 18 }),
    getSeasonGameweeks: async () => [
        { season_id: 8, gameweek: 18, results_status: "published",
          selections_last_imported_at: "2027-01-01T12:00:00Z",
          results_last_imported_at: "2027-01-01T12:00:00Z" },
        { season_id: 8, gameweek: 19, results_status: "pending",
          selections_last_imported_at: null, results_last_imported_at: null }
    ],
    submitImportJob: async (...args) => {
        posts.push(args);
        return { id: "test", status: "queued" };
    }
});
vm.runInContext(source, context);
const run = code => vm.runInContext(code, context);
const check = (name, fn) => { fn(); console.log("PASS: " + name); };
const preview = (type, gw, overrides = {}) => ({
    id: "preview", job_type: type, status: "succeeded",
    mode: "preview", season_id: 8, gameweek: gw,
    result: { preview: { ready_to_import: true, season_id: 8,
        gameweek: gw, database_gameweek: 18, chip_removal_count: 0, ...overrides } }
});
context.resultsPreview = preview("results", 18);
context.selectionsPreview = preview("selections", 19);
context.removalPreview = preview("results", 18, { chip_removal_count: 1 });
context.invalidPreview = preview("results", 18, { ready_to_import: false });
context.wrongGameweek = preview("results", 17);
context.wrongSeason = { ...context.resultsPreview, season_id: 999 };
context.wrongDatabase = preview("results", 18, { database_gameweek: 17 });
context.wrongType = preview("selections", 18);
context.legacyPreview = preview("scores", 18);
context.unfinishedPreview = { ...context.resultsPreview, status: "running" };

async function main() {
    run('scorePageSeason = {id:8, name:"2026/27", currentGameweek:18, totalGameweeks:38}; importStateReady = true; populateScoreGameweekSelectors(); setupImportEvents();');
    await run("refreshSeasonGameweeks()");
    await run("refreshImportEligibility()");
    check("Initial early selections targets official current GW even beyond database current GW", () =>
        assert.equal(get("selectionsGameweekSelector").value, "19"));
    check("Initial results targets latest eligible finished GW", () =>
        assert.equal(get("resultsGameweekSelector").value, "18"));
    check("Both eligible previews enabled; confirmations initially disabled", () => {
        assert.equal(get("previewSelectionsButton").disabled, false);
        assert.equal(get("previewResultsButton").disabled, false);
        assert.equal(get("confirmSelectionsButton").disabled, true);
        assert.equal(get("confirmResultsButton").disabled, true);
    });
    check("Independent gameweek timestamps", () => {
        assert.equal(get("selectionsLastImported").textContent, "Never");
        assert.notEqual(get("resultsLastImported").textContent, "Never");
        assert.notEqual(get("resultsLastImported").textContent, "Unavailable");
    });
    check("Both matching previews accepted", () => {
        assert.equal(run('isValidImportPreview(resultsPreview,"results",18)'), true);
        assert.equal(run('isValidImportPreview(selectionsPreview,"selections",19)'), true);
    });
    for (const [label, variable] of [
        ["Blocked chip removal","removalPreview"],
        ["Failed player validation","invalidPreview"],
        ["Wrong gameweek","wrongGameweek"], ["Wrong season","wrongSeason"],
        ["Stale database gameweek","wrongDatabase"], ["Wrong workflow","wrongType"],
        ["Legacy preview","legacyPreview"], ["Non-terminal preview","unfinishedPreview"]
    ]) {
        check(label + " rejected", () =>
            assert.equal(run('isValidImportPreview(' + variable + ',"results",18)'), false));
    }
    run("resultsImportPreview = resultsPreview; updateImportControls();");
    check("Matching preview enables only its confirmation", () => {
        assert.equal(get("confirmResultsButton").disabled, false);
        assert.equal(get("confirmSelectionsButton").disabled, true);
    });
    get("resultsGameweekSelector").value = "17";
    get("resultsGameweekSelector").events.change();
    check("Changing selector invalidates confirmation", () =>
        assert.equal(get("confirmResultsButton").disabled, true));

    get("selectionsGameweekSelector").value = "20";
    get("selectionsGameweekSelector").events.change();
    check("Ineligible gameweek disabled with backend reason", () => {
        assert.equal(get("previewSelectionsButton").disabled, true);
        assert.equal(get("selectionsEligibility").textContent, "Deadline not elapsed.");
    });
    get("selectionsGameweekSelector").value = "19";
    get("resultsGameweekSelector").value = "18";
    run("updateImportControls()");
    for (const status of [409, 503]) {
        eligibilityError = Object.assign(new Error("Unavailable"), { status });
        await run("refreshImportEligibility()");
        check("Eligibility HTTP " + status + " fails closed, without locking score or history state", () => {
            assert.equal(get("previewResultsButton").disabled, true);
            assert.equal(get("previewSelectionsButton").disabled, true);
            assert.equal(run("importStateReady"), true);
        });
    }
    eligibilityError = null;
    eligibilityResponse = { ...eligibility, season_id: 99 };
    await run("refreshImportEligibility()");
    check("Mismatched active season fails closed", () =>
        assert.equal(get("previewResultsButton").disabled, true));
    eligibilityResponse = eligibility;
    await run("refreshImportEligibility()");
    run("scoreSaving = true; updateImportControls()");
    check("Score save disables imports", () =>
        assert.equal(get("previewResultsButton").disabled, true));
    run("scoreSaving = false; updateImportControls()");
    check("Legacy operations named correctly and new operations distinguish both workflows", () => {
        assert.match(run('formatImportJobOperation({job_type:"scores",mode:"import"})'), /legacy/);
        assert.match(run('formatImportJobOperation({job_type:"captains",gameweek:18,mode:"preview"})'), /legacy/);
        assert.match(run('formatImportJobOperation({job_type:"selections",gameweek:19,mode:"preview"})'), /selections.*19/);
        assert.match(run('formatImportJobOperation({job_type:"results",gameweek:18,mode:"import"})'), /results.*18/);
    });
    // Exercise actual admission/preflight path without starting polling.
    run("startImportJobMonitoring = () => {}; loadImportHistory = async () => {};");
    await run('startImportOperation("scores","preview")');
    await run('startImportOperation("captains","preview")');
    await run('startImportOperation("results","import")');
    check("Retired job types and unpreviewed imports never submit", () => assert.equal(posts.length, 0));

    run("resultsImportPreview = resultsPreview; updateImportControls()");
    eligibilityResponse = { ...eligibility, gameweeks: eligibility.gameweeks.map(
        r => r.gameweek === 18 ? { ...r, results_eligible: false } : r
    ) };
    await run('startImportOperation("results","import")');
    check("Lost eligibility before submission blocks import", () => assert.equal(posts.length, 0));

    eligibilityResponse = eligibility;
    await run("refreshImportEligibility()");
    await run('startImportOperation("selections","preview")');
    check("Selections preview passes exact gameweek and false confirmation", () => {
        assert.deepEqual(posts.pop(), ["selections","preview",8,19,false]);
    });
    run("activeImportJob = null; resultsImportPreview = resultsPreview;");
    await run('startImportOperation("results","import")');
    check("Matching results preview submits confirmed gameweek import", () =>
        assert.deepEqual(posts.pop(), ["results","import",8,18,true]));

    const earlyPlayer = {
        name: "Test manager", status: "ready", selection_action: "insert",
        selection: {selected_captain_name:"Original",selected_vice_captain_name:"Vice",chip:"TC"},
        chip_action:"insert", message:"Validated"
    };
    context.earlyPlayer = earlyPlayer;
    context.finalPlayer = {...earlyPlayer, score_action:"update",
        score:{fpl_points:0, transfer_cost:4},
        captain:{captain_name:"Vice", captain_points:0, captain_multiplier:3}};
    const values = el => [el.textContent, ...el.children.flatMap(values)];
    const earlyContainer = new MockElement();
    context.earlyContainer = earlyContainer;
    run("renderGameweekImportPlayers(earlyContainer,[earlyPlayer],false)");
    check("Early preview renders original selections and no final score columns", () => {
        const all = values(earlyContainer);
        assert.ok(all.includes("Original") && all.includes("Vice") && all.includes("TC (New)"));
        assert.ok(!all.includes("FPL points") && !all.includes("Effective captain"));
    });
    const finalContainer = new MockElement();
    context.finalContainer = finalContainer;
    run("renderGameweekImportPlayers(finalContainer,[finalPlayer],true)");
    check("Final preview separates original/effective captains and preserves zero points", () => {
        const all = values(finalContainer);
        assert.ok(all.includes("Original") && all.includes("Vice") && all.includes("Effective captain"));
        assert.ok(all.includes(0) && all.includes(4) && all.includes(3));
    });
    const html = fs.readFileSync(
        process.argv[3] || path.join(__dirname, "../scores.html"), "utf8"
    );
    check("Page includes each required import and publication control exactly once", () => {
        const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map(match => match[1]);
        assert.equal(new Set(ids).size, ids.length);
        for (const id of [
            "selectionsGameweekSelector", "resultsGameweekSelector",
            "previewSelectionsButton", "previewResultsButton",
            "confirmSelectionsButton", "confirmResultsButton",
            "selectionsLastImported", "resultsLastImported",
            "selectionsEligibility", "resultsEligibility",
            "refreshEligibilityButton", "eligibilityMessage",
            "gameweekPublicationStatus", "gameweekSelectionsStatus"
        ]) assert.ok(ids.includes(id), id);
        for (const [, id] of source.matchAll(/getElementById\(\s*"([^"]+)"\s*\)/g)) {
            assert.ok(ids.includes(id), id);
        }
    });
    run('scorePagePlayers = [{player_id: 1, active: true, players:{name:"Manager"}}]; selectedGameweek = 18; gameweekScores = [{player_id:1, fpl_imported:true, captain_name:"Effective", captain_points:0, captain_multiplier:2}]; gameweekChips = [{player_id:1}]; renderGameweekStatus();');
    check("Published status displays confirmed chips and effective captain count", () => {
        assert.equal(get("gameweekPublicationStatus").textContent, "Published");
        assert.equal(get("gameweekChipStatus").textContent, "1 confirmed");
        assert.equal(get("gameweekCaptainStatus").textContent, "1 / 1 imported");
        assert.match(get("gameweekSelectionsStatus").textContent, /^Imported /);
    });
    run('selectedGameweek = 19; gameweekScores = []; seasonGameweeks.get(19).selections_last_imported_at = "2027-01-01T12:00:00Z"; renderGameweekStatus();');
    check("Pending early selections do not imply score or effective captain import", () => {
        assert.equal(get("gameweekPublicationStatus").textContent, "Pending");
        assert.equal(get("gameweekChipStatus").textContent, "1 provisional");
        assert.equal(get("gameweekScoreStatus").textContent, "0 / 1 imported");
        assert.equal(get("gameweekCaptainStatus").textContent, "0 / 1 imported");
        assert.match(get("gameweekSelectionsStatus").textContent, /^Imported /);
    });
    console.log("\nALL GAMEWEEK IMPORT WORKFLOW CHECKS PASSED");
}
main().catch(error => { console.error(error); process.exitCode = 1; });
