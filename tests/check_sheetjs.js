"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const libraryPath = path.join(
    __dirname,
    "../js/vendor/sheetjs/xlsx-0.20.3.full.min.js"
);

const XLSX = require(libraryPath);

let passed = 0;

function test(name, callback) {
    try {
        callback();
        passed++;
        console.log(`PASS - ${name}`);
    } catch (error) {
        console.error(`FAIL - ${name}`);
        console.error(error.message);
        process.exitCode = 1;
    }
}

console.log("\n=== SHEETJS REGRESSION TESTS ===\n");

test("TC-01 - Approved library version", () => {
    assert.equal(XLSX.version, "0.20.3");
});

test("TC-02 - Required parsing functions", () => {
    assert.equal(typeof XLSX.read, "function");
    assert.equal(typeof XLSX.utils.sheet_to_json, "function");
});

test("TC-03 - Library SHA256 integrity", () => {
    const hash = crypto
        .createHash("sha256")
        .update(fs.readFileSync(libraryPath))
        .digest("hex")
        .toUpperCase();

    assert.equal(
        hash,
        "CC015130AA8521E7F088F88898EBA949CCDCBFB38DF0BD129B44B7273C3A6F41"
    );
});

test("TC-04 - HTML script reference and SRI", () => {
    const html = fs.readFileSync(
        path.join(__dirname, "../historical-import.html"),
        "utf8"
    );

    const sri = "sha256-" + crypto
        .createHash("sha256")
        .update(fs.readFileSync(libraryPath))
        .digest("base64");

    assert.ok(html.includes(
        'src="js/vendor/sheetjs/xlsx-0.20.3.full.min.js"'
    ));

    assert.ok(html.includes(`integrity="${sri}"`));
    assert.ok(!html.includes("cdn.jsdelivr.net/npm/xlsx"));
});

const expectedRows = [
    ["Player", "GW1", "GW2", "GW3"],
    ["Test Player A", 55, 62, 48],
    ["Test Player B", 0, 71, 39],
    ["Test Player C", 44, null, 52]
];

function createWorkbook(format) {
    const workbook = XLSX.utils.book_new();

    const worksheet = XLSX.utils.aoa_to_sheet(expectedRows);

    XLSX.utils.book_append_sheet(
        workbook,
        worksheet,
        "Historical Scores"
    );

    return XLSX.write(workbook, {
        bookType: format,
        type: "buffer"
    });
}

function readWorkbook(format) {
    const buffer = createWorkbook(format);

    const arrayBuffer = buffer.buffer.slice(
        buffer.byteOffset,
        buffer.byteOffset + buffer.byteLength
    );

    return XLSX.read(arrayBuffer, {
        type: "array"
    });
}

test("TC-05 - XLSX workbook parsing", () => {
    const workbook = readWorkbook("xlsx");

    assert.deepEqual(
        workbook.SheetNames,
        ["Historical Scores"]
    );
});

test("TC-06 - XLSX worksheet data extraction", () => {
    const workbook = readWorkbook("xlsx");

    const rows = XLSX.utils.sheet_to_json(
        workbook.Sheets["Historical Scores"],
        { header: 1, defval: null }
    );

    assert.deepEqual(rows, expectedRows);
});

test("TC-07 - Legacy XLS workbook parsing", () => {
    const workbook = readWorkbook("biff8");

    assert.deepEqual(
        workbook.SheetNames,
        ["Historical Scores"]
    );
});

test("TC-08 - Legacy XLS worksheet data extraction", () => {
    const workbook = readWorkbook("biff8");

    const rows = XLSX.utils.sheet_to_json(
        workbook.Sheets["Historical Scores"],
        { header: 1, defval: null }
    );

    assert.deepEqual(rows, expectedRows);
});

test("TC-09 - Zero scores and blank cells preserved", () => {
    for (const format of ["xlsx", "biff8"]) {
        const workbook = readWorkbook(format);

        const rows = XLSX.utils.sheet_to_json(
            workbook.Sheets["Historical Scores"],
            { header: 1, defval: null }
        );

        assert.equal(rows[2][1], 0);
        assert.equal(rows[3][2], null);
    }
});

console.log(`\nRESULT: ${passed}/9 tests passed.`);

if (passed === 9) {
    console.log("ALL SHEETJS REGRESSION TESTS PASSED");
} else {
    process.exitCode = 1;
}
