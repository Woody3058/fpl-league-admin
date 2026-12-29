

// ============================================================
// FPL LEAGUE ADMINISTRATOR
// CHIP ALLOCATION LOGIC TESTS
// ============================================================

"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");


// ====================== LOAD APPLICATION ======================

const sourcePath = path.join(
    __dirname,
    "..",
    "js",
    "chips.js"
);

const source = fs.readFileSync(sourcePath, "utf8");


// Suppress only the final browser startup call.
// All application functions remain unchanged.

const startupPattern = /\bstartupChips\(\);\s*$/;

assert.ok(
    startupPattern.test(source),
    "Expected application startup call was not found."
);

const testSource = source.replace(
    startupPattern,
    "// Browser startup disabled for isolated testing."
);

const context = vm.createContext({
    console
});

vm.runInContext(testSource, context, {
    filename: sourcePath
});


// ====================== TEST FIXTURES ======================

function window(chip, set, start, end) {

    return {
        chip,
        chip_set: set,
        start_gameweek: start,
        end_gameweek: end
    };
}


function usage(chip, gameweek) {

    return {
        season_id: 60,
        player_id: 1,
        chip,
        gameweek
    };
}


function standardWindows() {

    return [
        window("WC", 1, 2, 10),
        window("WC", 2, 12, 25),
        window("WC", 4, 26, 38),
        window("FH", 1, 2, 38),
        window("BB", 1, 1, 19),
        window("BB", 3, 20, 38)
    ];
}


// ====================== TEST HELPERS ======================

function setConfiguration(saved, draft = saved) {

    context.testSavedWindows = saved;
    context.testDraftWindows = draft;

    vm.runInContext(
        `
        chipSavedWindows = testSavedWindows;
        chipDraftWindows = testDraftWindows;
        `,
        context
    );
}


function allocate(chips, chipCode = "WC") {

    context.testChips = chips;
    context.testChipCode = chipCode;

    const result = vm.runInContext(
        `
        allocatePlayerChipUsage(
            testChips,
            testChipCode
        )
        `,
        context
    );

    // Normalise objects across VM execution contexts.

    return JSON.parse(JSON.stringify(result));
}


function slotSummary(result) {

    return result.slots.map(slot => [
        slot.chip_set,
        slot.gameweeks
    ]);
}


function unassignedGameweeks(result) {

    return result.unassignedUsages.map(
        usage => usage.gameweek
    );
}


function verify(
    chips,
    expectedSlots,
    expectedUnassigned = [],
    chipCode = "WC"
) {

    const result = allocate(chips, chipCode);

    assert.deepEqual(
        slotSummary(result),
        expectedSlots,
        "Unexpected allocation slots."
    );

    assert.deepEqual(
        unassignedGameweeks(result),
        expectedUnassigned,
        "Unexpected unassigned usage."
    );

    return result;
}


// ====================== TEST RUNNER ======================

let passed = 0;
let failed = 0;


function test(id, description, callback) {

    try {

        setConfiguration(standardWindows());

        callback();

        passed++;

        console.log(
            `[PASS] ${id} - ${description}`
        );

    } catch (error) {

        failed++;

        console.error(
            `[FAIL] ${id} - ${description}`
        );

        console.error(error);
    }
}


console.log("");
console.log("FPL LEAGUE - CHIP ALLOCATION TESTS");
console.log("=================================");
console.log("");


// ====================== TEST CASES ======================

test("D01", "No recorded chip usage", () => {

    verify([], [
        [1, []],
        [2, []],
        [4, []]
    ]);
});


test("D02", "Usage at window start", () => {

    verify([usage("WC", 2)], [
        [1, [2]],
        [2, []],
        [4, []]
    ]);
});


test("D03", "Usage at window end", () => {

    verify([usage("WC", 10)], [
        [1, [10]],
        [2, []],
        [4, []]
    ]);
});


test("D04", "Usage immediately before window", () => {

    verify([usage("WC", 1)], [
        [1, []],
        [2, []],
        [4, []]
    ], [1]);
});


test("D05", "Usage immediately after window", () => {

    verify([usage("WC", 39)], [
        [1, []],
        [2, []],
        [4, []]
    ], [39]);
});


test("D06", "First usage occurs in Set 2", () => {

    verify([usage("WC", 12)], [
        [1, []],
        [2, [12]],
        [4, []]
    ]);
});


test("D07", "First usage occurs in Set 4", () => {

    verify([usage("WC", 38)], [
        [1, []],
        [2, []],
        [4, [38]]
    ]);
});


test("D08", "Usage within availability gap", () => {

    verify([usage("WC", 11)], [
        [1, []],
        [2, []],
        [4, []]
    ], [11]);
});


test("D09", "Usage across three allocations", () => {

    verify([
        usage("WC", 5),
        usage("WC", 18),
        usage("WC", 30)
    ], [
        [1, [5]],
        [2, [18]],
        [4, [30]]
    ]);
});


test("D10", "Non-sequential set numbers preserved", () => {

    verify([], [
        [1, []],
        [3, []]
    ], [], "BB");
});


test("D11", "Multiple uses within one allocation", () => {

    verify([
        usage("WC", 3),
        usage("WC", 7)
    ], [
        [1, [3, 7]],
        [2, []],
        [4, []]
    ]);
});


test("D12", "Overlapping windows handled defensively", () => {

    setConfiguration([
        window("WC", 1, 2, 15),
        window("WC", 2, 10, 25)
    ]);

    verify([usage("WC", 12)], [
        [1, []],
        [2, []]
    ], [12]);
});


test("D13", "Unconfigured season without usage", () => {

    setConfiguration([]);

    verify([], []);
});


test("D14", "Unconfigured season with usage", () => {

    setConfiguration([]);

    verify([
        usage("WC", 5)
    ], [], [5]);
});


test("D15", "Unallocated chip with recorded usage", () => {

    verify([
        usage("TC", 20)
    ], [], [20], "TC");
});


test("D16", "Other chip types excluded", () => {

    verify([
        usage("WC", 5),
        usage("FH", 8),
        usage("BB", 12),
        usage("TC", 20)
    ], [
        [1, [5]],
        [2, []],
        [4, []]
    ]);
});


test("D17", "Unsorted availability windows", () => {

    setConfiguration([
        window("WC", 4, 26, 38),
        window("WC", 2, 12, 25),
        window("WC", 1, 2, 10)
    ]);

    verify([
        usage("WC", 5),
        usage("WC", 20),
        usage("WC", 35)
    ], [
        [1, [5]],
        [2, [20]],
        [4, [35]]
    ]);
});


test("D18", "Unsorted usage records", () => {

    verify([
        usage("WC", 9),
        usage("WC", 3),
        usage("WC", 7)
    ], [
        [1, [3, 7, 9]],
        [2, []],
        [4, []]
    ]);
});


test("D19", "Original availability data unchanged", () => {

    const saved = standardWindows().reverse();

    const original = JSON.stringify(saved);

    setConfiguration(saved);

    allocate([
        usage("WC", 5),
        usage("WC", 20)
    ]);

    assert.equal(
        JSON.stringify(saved),
        original
    );
});


test("D20", "Original usage data unchanged", () => {

    const chips = [
        usage("WC", 9),
        usage("WC", 3),
        usage("BB", 12)
    ];

    const original = JSON.stringify(chips);

    allocate(chips);

    assert.equal(
        JSON.stringify(chips),
        original
    );
});


test("D21", "Saved configuration used instead of draft", () => {

    setConfiguration(
        standardWindows(),
        [
            window("WC", 99, 1, 38)
        ]
    );

    verify([
        usage("WC", 20)
    ], [
        [1, []],
        [2, [20]],
        [4, []]
    ]);
});


// ====================== FINAL RESULTS ======================

console.log("");
console.log("=================================");
console.log("TEST RESULTS");
console.log("=================================");
console.log(`Total:  ${passed + failed}`);
console.log(`Passed: ${passed}`);
console.log(`Failed: ${failed}`);
console.log("");

if (failed > 0) {

    console.error("ALLOCATION TESTS FAILED");

    process.exitCode = 1;

} else {

    console.log("ALL ALLOCATION TESTS PASSED");

    process.exitCode = 0;
}
