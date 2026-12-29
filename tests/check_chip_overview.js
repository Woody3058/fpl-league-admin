

// ============================================================
// FPL LEAGUE ADMINISTRATOR
// CHIP OVERVIEW RENDERING TESTS
// ============================================================

"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");


// ====================== SIMULATED DOM ======================

class TestElement {

    constructor(tagName) {

        this.tagName = tagName.toUpperCase();
        this.children = [];
        this.className = "";
        this.title = "";
        this.hidden = false;
        this._textContent = "";

        this.classList = {

            add: (...names) => {

                const classes = new Set(
                    this.className.split(/\s+/).filter(Boolean)
                );

                for (const name of names)
                    classes.add(name);

                this.className = [...classes].join(" ");
            },

            remove: (...names) => {

                this.className = this.className
                    .split(/\s+/)
                    .filter(name =>
                        name && !names.includes(name)
                    )
                    .join(" ");
            },

            contains: name => {

                return this.className
                    .split(/\s+/)
                    .includes(name);
            }
        };
    }


    set textContent(value) {

        this.children = [];

        this._textContent = String(value);
    }


    get textContent() {

        return this._textContent +
            this.children.map(
                child => child.textContent
            ).join("");
    }


    appendChild(child) {

        this.children.push(child);

        return child;
    }


    replaceChildren(...children) {

        this._textContent = "";

        this.children = [...children];
    }
}


const messageElement = new TestElement("p");


const document = {

    createElement(tagName) {

        return new TestElement(tagName);
    },

    createDocumentFragment() {

        return new TestElement("#fragment");
    },

    getElementById(id) {

        return id === "chipOverviewMessage"
            ? messageElement
            : null;
    }
};


// ====================== LOAD APPLICATION ======================

const sourcePath = path.join(
    __dirname,
    "..",
    "js",
    "chips.js"
);

const source = fs.readFileSync(sourcePath, "utf8");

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
    console,
    document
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


function usage(chip, gameweek, playerId = 1) {

    return {
        season_id: 60,
        player_id: playerId,
        chip,
        gameweek
    };
}


function player(id, name) {

    return {
        player_id: id,
        players: {
            id,
            name
        }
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

function setState({
    windows = standardWindows(),
    players = [player(1, "Test Player")],
    chips = []
} = {}) {

    context.testWindows = windows;
    context.testPlayers = players;
    context.testChips = chips;

    vm.runInContext(
        `
        chipSavedWindows = testWindows;
        chipDraftWindows = testWindows;
        chipPagePlayers = testPlayers;
        chipPageData = testChips;
        `,
        context
    );
}


function renderCell(chips, chipCode = "WC") {

    context.testCellChips = chips;
    context.testChipCode = chipCode;

    return vm.runInContext(
        `
        getChipGameweek(
            testCellChips,
            testChipCode
        )
        `,
        context
    );
}


function renderMessage() {

    vm.runInContext(
        "renderChipOverviewMessage();",
        context
    );

    return messageElement;
}


function assertRow(
    row,
    expectedLabel,
    expectedValue,
    warning = false
) {

    assert.equal(row.tagName, "DIV");

    assert.ok(
        row.classList.contains("chip-set")
    );

    assert.equal(row.children.length, 2);

    assert.equal(
        row.children[0].tagName,
        "SPAN"
    );

    assert.equal(
        row.children[0].textContent,
        expectedLabel
    );

    assert.equal(
        row.children[1].tagName,
        "STRONG"
    );

    assert.equal(
        row.children[1].textContent,
        expectedValue
    );

    assert.equal(
        row.classList.contains("chip-usage-warning"),
        warning
    );
}


function assertMessageType(message, type) {

    assert.equal(message.hidden, false);

    assert.ok(
        message.classList.contains(
            `chip-overview-${type}`
        )
    );

    const otherType =
        type === "warning" ? "info" : "warning";

    assert.equal(
        message.classList.contains(
            `chip-overview-${otherType}`
        ),
        false
    );
}


function assertHiddenMessage(message) {

    assert.equal(message.hidden, true);

    assert.equal(message.textContent, "");

    assert.equal(
        message.classList.contains(
            "chip-overview-warning"
        ),
        false
    );

    assert.equal(
        message.classList.contains(
            "chip-overview-info"
        ),
        false
    );
}


// ====================== TEST RUNNER ======================

let passed = 0;
let failed = 0;


function test(id, description, callback) {

    try {

        setState();

        messageElement.replaceChildren();

        messageElement.className = "";

        messageElement.hidden = false;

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
console.log("FPL LEAGUE - CHIP OVERVIEW TESTS");
console.log("=================================");
console.log("");


// ====================== CELL RENDERING ======================

test("E01", "Normal usage displayed in correct set", () => {

    const cell = renderCell([
        usage("WC", 20)
    ]);

    assert.equal(cell.children.length, 3);

    assertRow(cell.children[0], "Set 1", "\u2014");

    assertRow(cell.children[1], "Set 2", "GW20");

    assertRow(cell.children[2], "Set 4", "\u2014");
});


test("E02", "Unused allocations display a dash", () => {

    const cell = renderCell([]);

    assert.equal(cell.children.length, 3);

    assertRow(cell.children[0], "Set 1", "\u2014");

    assertRow(cell.children[1], "Set 2", "\u2014");

    assertRow(cell.children[2], "Set 4", "\u2014");
});


test("E03", "Non-sequential set labels preserved", () => {

    const cell = renderCell([], "BB");

    assert.equal(cell.children.length, 2);

    assertRow(cell.children[0], "Set 1", "\u2014");

    assertRow(cell.children[1], "Set 3", "\u2014");
});


test("E04", "Availability tooltips correct", () => {

    const cell = renderCell([]);

    assert.deepEqual(
        cell.children.map(row => row.title),
        [
            "Available GW2\u201310",
            "Available GW12\u201325",
            "Available GW26\u201338"
        ]
    );
});


test("E05", "Multiple uses displayed within allocation", () => {

    const cell = renderCell([
        usage("WC", 7),
        usage("WC", 3)
    ]);

    assertRow(
        cell.children[0],
        "Set 1",
        "GW3 / GW7",
        true
    );
});


test("E06", "Multiple usage warning styling applied", () => {

    const cell = renderCell([
        usage("WC", 3),
        usage("WC", 7)
    ]);

    assert.ok(
        cell.children[0].classList.contains(
            "chip-usage-warning"
        )
    );

    assert.equal(
        cell.children[0].title,
        "Available GW2\u201310" +
        " | Multiple uses within this allocation"
    );

    assertRow(
        cell.children[1],
        "Set 2",
        "\u2014"
    );
});


test("E07", "Unassigned usage remains visible", () => {

    const cell = renderCell([
        usage("WC", 11)
    ]);

    assert.equal(cell.children.length, 4);

    assertRow(
        cell.children[3],
        "Unassigned",
        "GW11",
        true
    );
});


test("E08", "Unassigned usage warning styling applied", () => {

    const cell = renderCell([
        usage("WC", 11)
    ]);

    const row = cell.children[3];

    assert.ok(
        row.classList.contains("chip-usage-warning")
    );

    assert.equal(
        row.title,
        "Chip usage does not match exactly one " +
        "configured availability window"
    );
});


test("E09", "Ambiguous overlapping allocations", () => {

    setState({
        windows: [
            window("WC", 1, 2, 15),
            window("WC", 2, 10, 25)
        ]
    });

    const cell = renderCell([
        usage("WC", 12)
    ]);

    assert.equal(cell.children.length, 3);

    assertRow(cell.children[0], "Set 1", "\u2014");

    assertRow(cell.children[1], "Set 2", "\u2014");

    assertRow(
        cell.children[2],
        "Unassigned",
        "GW12",
        true
    );
});


test("E10", "Unconfigured chip cells", () => {

    setState({
        windows: []
    });

    const cell = renderCell([]);

    assert.equal(cell.children.length, 1);

    assert.equal(
        cell.children[0].tagName,
        "SPAN"
    );

    assert.equal(
        cell.children[0].textContent,
        "Not configured"
    );

    assert.ok(
        cell.children[0].classList.contains(
            "chip-not-allocated"
        )
    );
});


test("E11", "Unallocated chip cells", () => {

    const cell = renderCell([], "TC");

    assert.equal(cell.children.length, 1);

    assert.equal(
        cell.children[0].textContent,
        "Not allocated"
    );

    assert.ok(
        cell.children[0].classList.contains(
            "chip-not-allocated"
        )
    );
});


test("E12", "Recorded usage in unconfigured season", () => {

    setState({
        windows: []
    });

    const cell = renderCell([
        usage("WC", 5)
    ]);

    assert.equal(cell.children.length, 2);

    assert.equal(
        cell.children[0].textContent,
        "Not configured"
    );

    assertRow(
        cell.children[1],
        "Unassigned",
        "GW5",
        true
    );
});


// ====================== OVERVIEW MESSAGES ======================

test("E13", "No warning message for valid usage", () => {

    setState({
        chips: [
            usage("WC", 5),
            usage("WC", 20),
            usage("BB", 10)
        ]
    });

    assertHiddenMessage(renderMessage());
});


test("E14", "Unconfigured season information message", () => {

    setState({
        windows: []
    });

    const message = renderMessage();

    assertMessageType(message, "info");

    assert.equal(
        message.textContent,
        "Chip availability has not been configured " +
        "for this season."
    );
});


test("E15", "No active players information message", () => {

    setState({
        players: []
    });

    const message = renderMessage();

    assertMessageType(message, "info");

    assert.equal(
        message.textContent,
        "No active players are configured " +
        "for this season."
    );
});


test("E16", "Multiple usage discrepancy message", () => {

    setState({
        chips: [
            usage("WC", 3),
            usage("WC", 7)
        ]
    });

    const message = renderMessage();

    assertMessageType(message, "warning");

    assert.equal(
        message.textContent,
        "Chip usage discrepancies detected: 1\n" +
        "Test Player: Wildcard Set 1 contains " +
        "multiple uses (GW3, GW7)."
    );
});


test("E17", "Unassigned usage discrepancy message", () => {

    setState({
        chips: [
            usage("WC", 11)
        ]
    });

    const message = renderMessage();

    assertMessageType(message, "warning");

    assert.equal(
        message.textContent,
        "Chip usage discrepancies detected: 1\n" +
        "Test Player: Wildcard GW11 does not match " +
        "a unique availability window."
    );
});


test("E18", "Unrecognised chip code warning", () => {

    setState({
        chips: [
            usage("XX", 15)
        ]
    });

    const message = renderMessage();

    assertMessageType(message, "warning");

    assert.equal(
        message.textContent,
        "Chip usage discrepancies detected: 1\n" +
        "Test Player: Unrecognised chip XX in GW15."
    );
});


test("E19", "Combined discrepancy count", () => {

    setState({

        players: [
            player(1, "Test Player"),
            player(2, "Second Player")
        ],

        chips: [
            usage("WC", 3),
            usage("WC", 7),
            usage("WC", 11),
            usage("TC", 20, 2),
            usage("XX", 15, 2)
        ]
    });

    const message = renderMessage();

    assertMessageType(message, "warning");

    const lines = message.textContent.split("\n");

    assert.equal(lines.length, 5);

    assert.equal(
        lines[0],
        "Chip usage discrepancies detected: 4"
    );

    assert.ok(lines.includes(
        "Test Player: Wildcard Set 1 contains " +
        "multiple uses (GW3, GW7)."
    ));

    assert.ok(lines.includes(
        "Test Player: Wildcard GW11 does not match " +
        "a unique availability window."
    ));

    assert.ok(lines.includes(
        "Second Player: Triple Captain GW20 does not match " +
        "a unique availability window."
    ));

    assert.ok(lines.includes(
        "Second Player: Unrecognised chip XX in GW15."
    ));
});


test("E20", "Previous warning cleared when data changes", () => {

    // First render a warning.

    setState({
        chips: [
            usage("WC", 11)
        ]
    });

    assertMessageType(
        renderMessage(),
        "warning"
    );


    // Replace warning with information.

    setState({
        windows: []
    });

    const info = renderMessage();

    assertMessageType(info, "info");

    assert.equal(
        info.textContent.includes("GW11"),
        false
    );


    // Replace information with valid configured data.

    setState({
        chips: [
            usage("WC", 5)
        ]
    });

    assertHiddenMessage(renderMessage());
});


// ====================== ADDITIONAL EDGE CASES ======================

test("E21", "Unconfigured season with discrepancy message", () => {

    setState({
        windows: [],
        chips: [
            usage("WC", 5)
        ]
    });

    const message = renderMessage();

    assertMessageType(message, "warning");

    assert.equal(
        message.textContent,
        "Chip availability has not been configured " +
        "for this season.\n" +
        "Chip usage discrepancies detected: 1\n" +
        "Test Player: Wildcard GW5 does not match " +
        "a unique availability window."
    );
});


test("E22", "Unconfigured season without active players", () => {

    setState({
        windows: [],
        players: []
    });

    const message = renderMessage();

    assertMessageType(message, "info");

    assert.equal(
        message.textContent,
        "Chip availability has not been configured " +
        "for this season.\n" +
        "No active players are configured " +
        "for this season."
    );
});


test("E23", "Inactive player usage excluded from warnings", () => {

    setState({
        players: [
            player(1, "Active Player")
        ],
        chips: [
            usage("WC", 5, 1),
            usage("WC", 11, 2),
            usage("XX", 15, 2)
        ]
    });

    assertHiddenMessage(renderMessage());
});


test("E24", "Unallocated chip usage remains visible", () => {

    const cell = renderCell([
        usage("TC", 20)
    ], "TC");

    assert.equal(cell.children.length, 2);

    assert.equal(
        cell.children[0].textContent,
        "Not allocated"
    );

    assertRow(
        cell.children[1],
        "Unassigned",
        "GW20",
        true
    );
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

    console.error("OVERVIEW TESTS FAILED");

    process.exitCode = 1;

} else {

    console.log("ALL OVERVIEW TESTS PASSED");

    process.exitCode = 0;
}
