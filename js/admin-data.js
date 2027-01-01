
// ====================== DATA MAPPING ======================

function mapAdminSeason(row) {

    return {
        id: row.id,
        seasonCode: row.season_code,
        name: row.name,
        totalGameweeks: row.total_gameweeks,
        currentGameweek: row.current_gameweek,
        active: row.active,
        maxPlayers: row.max_players,
        activePlayerCount: row.active_player_count,
        scores_last_imported_at: row.scores_last_imported_at,
        captains_last_imported_at: row.captains_last_imported_at
    };

}

function mapAdminSeasonPlayer(row) {

    return {
        ...row,
        players: {
            id: row.player_id,
            name: row.name
        }
    };

}

// ====================== READ TABLES ======================

async function getAllSeasons() {

    console.log("admin-data.js: getAllSeasons Called");

    const data = await apiGet("/seasons");

    return data
        .map(mapAdminSeason)
        .sort((a, b) => b.id - a.id);

}


async function getSeason(seasonId) {

    console.log("admin-data.js: getSeason Called");

    const data = await apiGet(`/seasons/${seasonId}`);

    return mapAdminSeason(data);

}


async function getActiveSeason() {

    console.log("admin-data.js: getActiveSeason Called");

    const data = await apiGet("/seasons/active");

    return mapAdminSeason(data);

}

async function getSeasonPlayers(seasonId) {

    console.log("admin-data.js: getSeasonPlayers Called");

    const data = await apiGet(
        `/seasons/${seasonId}/players?active_only=true`
    );

    return data
        .map(mapAdminSeasonPlayer)
        .sort((a, b) =>
            (a.display_order ?? Infinity) -
            (b.display_order ?? Infinity)
        );

}

async function getAllSeasonPlayers(seasonId) {

    console.log("admin-data.js: getAllSeasonPlayers Called");

    const data = await apiGet(
        `/seasons/${seasonId}/players?active_only=false`
    );

    return data
        .map(mapAdminSeasonPlayer)
        .sort((a, b) =>
            a.players.name.localeCompare(b.players.name)
        );

}

async function getGameweekScores(seasonId, gameweek) {

    console.log("admin-data.js: getGameweekScores Called");

    return await apiGet(
        `/seasons/${seasonId}/scores?gameweek=${encodeURIComponent(gameweek)}`
    );

}

async function setupCompetitionPeriods(seasonId) {

    console.log("admin-data.js: setupCompetitionPeriods Called");

    const result = await apiPost(
        `/seasons/${seasonId}/periods/generate`
    );

    return result.created_count;

}

async function getPlayers() {

    console.log("admin-data.js: getPlayers Called");

    const data = await apiGet("/players");

    return data.sort(
        (a, b) => a.name.localeCompare(b.name)
    );
}

async function getSeasonById(seasonId) {

    console.log("admin-data.js: getSeasonById Called");

    return await apiGet(`/seasons/${seasonId}`);

}

async function getActivePlayerCount(seasonId) {

    console.log("admin-data.js: getActivePlayerCount Called");

    const season = await getSeasonById(seasonId);

    return season.active_player_count;

}

async function getCompetitionPeriods(seasonId) {

    console.log("admin-data.js: getCompetitionPeriods Called");

    const data = await apiGet(`/seasons/${seasonId}/periods`);

    return data.sort(
        (a, b) => a.period_number - b.period_number
    );

}

async function checkCompetitionPeriods(seasonId) {

    console.log("admin-data.js: checkCompetitionPeriods Called");

    return await getCompetitionPeriods(seasonId);

}

async function getSeasonChips(seasonId) {

    console.log("admin-data.js: getSeasonChips Called");

    return await apiGet(
        `/seasons/${seasonId}/chips`
    );
}

async function getSeasonChipAvailability(seasonId) {

    console.log(
        "admin-data.js: getSeasonChipAvailability Called"
    );

    return await apiGet(
        `/seasons/${seasonId}/chip-availability`
    );
}

async function loadPrizeSettings(seasonId) {

    console.log("admin-data.js: loadPrizeSettings Called");

    return await apiGet(
        `/seasons/${seasonId}/prize-settings`
    );
}

async function getGameweekChips(seasonId, gameweek) {

    console.log("admin-data.js: getGameweekChips Called");

    return await apiGet(
        `/seasons/${seasonId}/chips?gameweek=${encodeURIComponent(gameweek)}`
    );
}

// ====================== UPDATE TABLES ======================

async function saveSeasonChipAvailability(
    seasonId,
    windows
) {

    console.log(
        "admin-data.js: saveSeasonChipAvailability Called"
    );

    return await apiPut(
        `/seasons/${seasonId}/chip-availability`,
        {
            windows: windows.map(window => ({
                chip: window.chip,
                chip_set: window.chip_set,
                start_gameweek: window.start_gameweek,
                end_gameweek: window.end_gameweek
            }))
        }
    );
}

async function saveGameweekScore(
    seasonId,
    playerId,
    gameweek,
    adjustment,
    note
) {

    console.log("admin-data.js: saveGameweekScore Called");

    return await apiPut(
        `/seasons/${seasonId}/scores/${playerId}/${gameweek}/adjustment`,
        {
            adjustment: adjustment,
            note: note
        }
    );

}

async function saveSeasonPlayer(
    seasonId,
    seasonPlayerId,
    fplEntryId,
    fplTeamName,
    active
) {

    console.log("admin-data.js: saveSeasonPlayer Called");

    return await apiPatch(
        `/seasons/${seasonId}/players/${seasonPlayerId}`,
        {
            fpl_entry_id: fplEntryId,
            fpl_team_name: fplTeamName,
            active: active
        }
    );
}

async function upsertHistoricalPeriodScores(
    seasonId,
    records,
    overwriteExisting = false
) {

    return await apiPost(
        `/seasons/${seasonId}/period-scores/import`,
        {
            records: records,
            overwrite_existing: overwriteExisting
        }
    );

}

async function savePrizeSettings(seasonId, settings) {

    console.log("admin-data.js: savePrizeSettings Called");

    return await apiPut(
        `/seasons/${seasonId}/prize-settings`,
        {
            entry_fee: settings.entryFee,
            overall_percent: settings.overallPercent,
            period_percent: settings.periodPercent,
            highest_gameweek_percent: settings.highestGameweekPercent,
            captain_percent: settings.captainPercent
        }
    );
}

async function activateSeason(seasonId) {

    console.log("admin-data.js: activateSeason Called");

    await apiPost(`/seasons/${seasonId}/activate`);

}

async function updateSeason(
    seasonId,
    seasonName,
    maxPlayers,
    currentGameweek
) {

    console.log("admin-data.js: updateSeason Called");

    return await apiPatch(
        `/seasons/${seasonId}`,
        {
            name: seasonName,
            max_players: maxPlayers,
            current_gameweek: currentGameweek
        }
    );
}

// ====================== GAMEWEEK IMPORT STATUS ======================

async function getImportEligibility() {

    console.log("admin-data.js: getImportEligibility Called");

    return await apiGet(
        "/imports/eligibility"
    );
}

async function getSeasonGameweeks(seasonId) {

    console.log("admin-data.js: getSeasonGameweeks Called");

    return await apiGet(
        `/seasons/${encodeURIComponent(seasonId)}/gameweeks`
    );
}


// ====================== IMPORT JOBS ======================

async function submitImportJob(
    jobType,
    mode,
    seasonId,
    gameweek = null,
    confirmImport = false
) {

    console.log("admin-data.js: submitImportJob Called");

    const request = {
        job_type: jobType,
        mode: mode,
        season_id: seasonId,
        confirm_import: confirmImport
    };

    if (gameweek !== null) {

        request.gameweek = gameweek;

    }

    return await apiPost(
        "/imports/jobs",
        request
    );

}

async function getImportJob(jobId) {

    console.log("admin-data.js: getImportJob Called");

    return await apiGet(
        `/imports/jobs/${encodeURIComponent(jobId)}`
    );

}

async function getActiveImportJob() {

    console.log("admin-data.js: getActiveImportJob Called");

    return await apiGet(
        "/imports/jobs/active"
    );

}

async function getImportJobs(limit = 20) {

    console.log("admin-data.js: getImportJobs Called");

    return await apiGet(
        `/imports/jobs?limit=${encodeURIComponent(limit)}`
    );

}



// =================== INSERT INTO TABLES =======================

async function createSeason(
    seasonCode,
    seasonName,
    totalGameweeks,
    currentGameweek,
    maxPlayers = 30
) {

    console.log("admin-data.js: createSeason Called");

    return await apiPost("/seasons", {
        season_code: seasonCode,
        name: seasonName,
        total_gameweeks: totalGameweeks,
        current_gameweek: currentGameweek,
        max_players: maxPlayers
    });

}

async function copySeasonPlayers(targetSeasonId) {

    console.log("admin-data.js: copySeasonPlayers Called");

    const result = await apiPost(
        `/seasons/${targetSeasonId}/players/copy-from-active`
    );

    return result.copied_count;

}

async function addPlayerToSeason(
    seasonId,
    name,
    fplEntryId,
    fplTeamName
) {

    console.log("admin-data.js: addPlayerToSeason Called");

    return await apiPost(
        `/seasons/${seasonId}/players`,
        {
            name: name,
            fpl_entry_id: fplEntryId,
            fpl_team_name: fplTeamName
        }
    );
}