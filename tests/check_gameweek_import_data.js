const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const source = fs.readFileSync(
    path.join(__dirname, "../js/admin-data.js"),
    "utf8"
);

const calls = [];

const eligibility = {
    season_id: 8,
    season_code: "2026-27",
    database_gameweek: 18,
    fpl_gameweek: 18,
    total_gameweeks: 38,
    checked_at: "2027-01-01T13:00:00Z",
    gameweeks: [
        {
            gameweek: 18,
            finished: true,
            data_checked: true,
            selections_eligible: false,
            selections_reason: "Gameweek finished.",
            results_eligible: true,
            results_reason: null
        }
    ]
};

const gameweeks = [
    {
        season_id: 8,
        gameweek: 17,
        finished: true,
        data_checked: null,
        results_status: "legacy",
        selections_last_imported_at: null,
        results_last_imported_at: null
    },
    {
        season_id: 8,
        gameweek: 18,
        finished: true,
        data_checked: true,
        results_status: "published",
        selections_last_imported_at: "2027-01-01T12:00:00Z",
        results_last_imported_at: "2027-01-01T12:00:00Z"
    },
    {
        season_id: 8,
        gameweek: 19,
        finished: false,
        data_checked: null,
        results_status: "pending",
        selections_last_imported_at: null,
        results_last_imported_at: null
    }
];

let response;
let failure = null;

const context = vm.createContext({
    console: {
        log() {}
    },
    apiGet: async endpoint => {
        calls.push({ method: "GET", endpoint });

        if (failure) {
            throw failure;
        }

        return response;
    },
    apiPost: async (endpoint, request) => {
        calls.push({
            method: "POST",
            endpoint,
            request: JSON.parse(JSON.stringify(request))
        });

        if (failure) {
            throw failure;
        }

        return response;
    }
});

vm.runInContext(source, context);

let passed = 0;

function pass(name) {
    passed++;
    console.log(`PASS: ${name}`);
}

async function run() {

    response = eligibility;

    assert.equal(
        await context.getImportEligibility(),
        eligibility
    );

    assert.deepEqual(calls.pop(), {
        method: "GET",
        endpoint: "/imports/eligibility"
    });

    pass("Eligibility endpoint and response preserved");

    response = gameweeks;

    assert.equal(
        await context.getSeasonGameweeks(8),
        gameweeks
    );

    assert.deepEqual(calls.pop(), {
        method: "GET",
        endpoint: "/seasons/8/gameweeks"
    });

    pass("Season gameweek endpoint and response preserved");

    assert.equal(gameweeks[0].results_status, "legacy");
    assert.equal(gameweeks[0].data_checked, null);
    assert.equal(gameweeks[0].results_last_imported_at, null);

    pass("Legacy publication fields preserved");

    assert.equal(gameweeks[1].results_status, "published");
    assert.equal(gameweeks[1].data_checked, true);

    pass("Published gameweek fields preserved");

    assert.equal(gameweeks[2].results_status, "pending");
    assert.equal(gameweeks[2].results_last_imported_at, null);

    pass("Pending gameweek fields preserved");

    response = [];

    assert.equal(
        await context.getSeasonGameweeks(60),
        response
    );

    assert.deepEqual(calls.pop(), {
        method: "GET",
        endpoint: "/seasons/60/gameweeks"
    });

    pass("Empty gameweek response preserved");

    for (const jobType of ["selections", "results"]) {

        for (const mode of ["preview", "import"]) {

            const confirmed = mode === "import";

            response = { id: "test-job" };

            assert.equal(
                await context.submitImportJob(
                    jobType,
                    mode,
                    8,
                    18,
                    confirmed
                ),
                response
            );

            assert.deepEqual(calls.pop(), {
                method: "POST",
                endpoint: "/imports/jobs",
                request: {
                    job_type: jobType,
                    mode,
                    season_id: 8,
                    confirm_import: confirmed,
                    gameweek: 18
                }
            });

            pass(`${jobType} ${mode} request`);
        }
    }

    response = { id: "test-job" };

    assert.equal(
        await context.getImportJob("test-job"),
        response
    );

    assert.deepEqual(calls.pop(), {
        method: "GET",
        endpoint: "/imports/jobs/test-job"
    });

    pass("Existing import job retrieval");

    response = null;

    assert.equal(
        await context.getActiveImportJob(),
        null
    );

    assert.deepEqual(calls.pop(), {
        method: "GET",
        endpoint: "/imports/jobs/active"
    });

    pass("Existing active job recovery");

    response = [
        { job_type: "scores" },
        { job_type: "captains" },
        { job_type: "selections" },
        { job_type: "results" }
    ];

    assert.equal(
        await context.getImportJobs(20),
        response
    );

    assert.deepEqual(calls.pop(), {
        method: "GET",
        endpoint: "/imports/jobs?limit=20"
    });

    pass("Legacy and new import history preserved");

    for (const status of [401, 409, 503]) {

        failure = Object.assign(
            new Error(`HTTP ${status}`),
            { status }
        );

        await assert.rejects(
            () => context.getImportEligibility(),
            error => error === failure
        );

        calls.pop();

        pass(`Eligibility HTTP ${status} propagated`);
    }

    failure = Object.assign(
        new Error("Season not found."),
        { status: 404 }
    );

    await assert.rejects(
        () => context.getSeasonGameweeks(999999),
        error => error === failure
    );

    calls.pop();

    pass("Gameweek HTTP 404 propagated");

    failure = null;

    assert.equal(calls.length, 0);

    pass("No unexpected API requests");

    console.log(
        `\nALL ${passed} GAMEWEEK IMPORT DATA CHECKS PASSED`
    );
}

run().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
