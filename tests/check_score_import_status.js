

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const source = fs.readFileSync(
    path.join(__dirname, "../js/scores.js"),
    "utf8"
);

const match = source.match(
    /function hasImportedScore\(score\)\s*\{[^}]*\}/
);

assert.ok(match, "Import status function exists");

const hasImportedScore = vm.runInNewContext(
    `(${match[0]})`
);

const tests = [
    [
        "Standard imported score",
        {
            fpl_imported: true,
            imported_at: "2026-12-28T12:00:00Z",
            fpl_points: 75
        },
        true
    ],
    [
        "Legacy imported score without timestamp",
        {
            fpl_imported: true,
            imported_at: null,
            fpl_points: 85
        },
        true
    ],
    [
        "Legacy imported zero score",
        {
            fpl_imported: true,
            imported_at: null,
            fpl_points: 0
        },
        true
    ],
    [
        "Manual-only score",
        {
            fpl_imported: false,
            imported_at: null,
            adjustment: 5
        },
        false
    ],
    [
        "Missing score",
        null,
        false
    ],
    [
        "Undefined score",
        undefined,
        false
    ],
    [
        "Missing import status",
        { fpl_points: 75 },
        false
    ],
    [
        "Invalid string import status",
        { fpl_imported: "true" },
        false
    ],
    [
        "Invalid numeric import status",
        { fpl_imported: 1 },
        false
    ],
    [
        "Timestamp alone does not determine status",
        {
            fpl_imported: false,
            imported_at: "2026-12-28T12:00:00Z"
        },
        false
    ]
];

for (const [name, score, expected] of tests) {
    assert.equal(hasImportedScore(score), expected, name);
    console.log(`PASS: ${name}`);
}

console.log(
    `\nALL ${tests.length} SCORE IMPORT STATUS CHECKS PASSED`
);
