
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

    const {data, error} =
        await supabaseClient
            .from("gameweek_scores")
            .select("*")
            .eq("season_id", seasonId)
            .eq("gameweek", gameweek);
    if (error)
        throw error;

    return data;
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

    const {data, error} =
        await supabaseClient
            .from("players")
            .select(`id, name`)
            .order("name");
    if (error)
        throw error;

    return data;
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

    const {data, error} =
        await supabaseClient
            .from("player_chips")
            .select(`id, player_id, gameweek, chip`)
            .eq("season_id", seasonId);
    if (error)
        throw error;

    return data ?? [];
}

async function loadPrizeSettings(seasonId) {

    console.log("admin-data.js: loadPrizeSettings Called");

    const {data, error} =
        await supabaseClient
            .from("season_prize_settings")
            .select(`
                season_id,
                entry_fee,
                overall_percent,
                period_percent,
                highest_gameweek_percent,
                captain_percent
            `)
            .eq("season_id", seasonId)
            .maybeSingle();
    if (error)
        throw error;

    return data;
}

async function getGameweekChips(seasonId, gameweek) {

    console.log("admin-data.js: getGameweekChips Called");

    const {data, error} =
    await supabaseClient
        .from("player_chips")
        .select(`player_id, chip`)
        .eq("season_id", seasonId)
        .eq("gameweek", gameweek);
    if (error)
        throw error;

    return data ?? [];
}

async function getPlayerSeasonScoreData(seasonId, playerId) {

    console.log("admin-data.js: getScoreData Called");

    const {data, error} =
        await supabaseClient
            .from("gameweek_scores")
            .select("gameweek, adjustment, note")
            .eq("season_id", seasonId)
            .eq("player_id", playerId);
        if (error)
            throw error;

    return data ?? [];
}

async function getCaptainData(seasonId) {

    console.log("admin-data.js: getCaptainData Called");

    const {data, error} =
    await supabaseClient
        .from("gameweek_scores")
        .select(`
            id,
            player_id,
            gameweek,
            captain_name,
            captain_points,
            captain_multiplier
        `)
        .eq("season_id", seasonId);
    if (error)
        throw error;

    return data ?? [];
}

async function savePlayerChip(seasonId, playerId, gameweek, chip) {

    console.log("admin-data.js: savePlayerChip Called");

    const {error} =
        await supabaseClient
            .from("player_chips")
            .upsert({
                season_id: seasonId,
                player_id: playerId,
                gameweek: gameweek,
                chip: chip
            }, {
                onConflict: "season_id,player_id,gameweek"
            });

    return error;
}

// ====================== UPDATE TABLES ======================

async function saveGameweekScore(seasonId, playerId, gameweek, adjustment, note) {

    console.log("admin-data.js: saveGameweekScore Called");

    const {data: existing, error: existingError} =
        await supabaseClient
            .from("gameweek_scores")
            .select(`id, fpl_points`)
            .eq("season_id", seasonId)
            .eq("player_id", playerId)
            .eq("gameweek", gameweek)
            .maybeSingle();
    if (existingError)
        throw existingError;

    // ==========================================
    // EXISTING SCORE
    // ==========================================

    if (existing) {
        const {error} =
            await supabaseClient
                .from("gameweek_scores")
                .update({adjustment: adjustment, note: note})
                .eq("id", existing.id);
        if (error)
            throw error;

        return;
    }

    // ==========================================
    // NEW SCORE RECORD
    // ==========================================

    const {error} =
        await supabaseClient
            .from("gameweek_scores")
            .insert({
                season_id: seasonId,
                player_id: playerId,
                gameweek: gameweek,
                fpl_points: 0,
                transfer_cost: 0,
                adjustment: adjustment,
                note: note
            });
    if (error)
        throw error;
}

async function saveSeasonPlayer(seasonPlayerId, fplEntryId, fplTeamName, active) {

    console.log("admin-data.js: saveSeasonPlayer Called");

    const {error} =
        await supabaseClient
            .from("season_players")
            .update({fpl_entry_id: fplEntryId,
                    fpl_team_name: fplTeamName,
                    active: active})
            .eq("id", seasonPlayerId);
    if (error)
        throw error;
}

async function upsertPlayerSeasonScores(scoreRows) {

    console.log("admin-data.js: upsertPlayerSeasonScores Called");

    const {error} =
        await supabaseClient
            .from("gameweek_scores")
            .upsert(scoreRows, {onConflict: "season_id,player_id,gameweek"});
    if (error)
        throw error;
}

async function upsertHistoricalPeriodScores(records) {

    console.log("admin-data.js: upsertHistoricalPeriodScores Called");

    const {error} =
        await supabaseClient
            .from("period_scores")
            .upsert(records, {onConflict: "season_id,period,player_id"});
    if (error)
        throw error;
}

async function savePrizeSettings(seasonId, settings) {

    console.log("admin-data.js: savePrizeSettings Called");

    const record = {
        season_id: seasonId,
        entry_fee: settings.entryFee,
        overall_percent: settings.overallPercent,
        period_percent: settings.periodPercent,
        highest_gameweek_percent: settings.highestGameweekPercent,
        captain_percent: settings.captainPercent,
        updated_at: new Date().toISOString()
    };

    const {data, error} =
        await supabaseClient
            .from("season_prize_settings")
            .upsert(record, {onConflict: "season_id"})
            .select()
            .single();
    if (error)
        throw error;

    return data;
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

// ================ SCORES AND CAPTAIN IMPORT ===================

async function updateScoresTimestamp(importTime, seasonID) {

    console.log("admin-data.js: updateScoresTimestamp Called");

    const {error} =
        await supabaseClient
            .from("seasons")
            .update({scores_last_imported_at: importTime})
            .eq("id", seasonID);
    if (error)
        throw error;
}

async function updateCaptainData(captainName, captainPoints, captainMultiplier, job) {

    console.log("admin-data.js: updateCaptainData Called");

    const {error} =
        await supabaseClient
            .from("gameweek_scores")
            .update({
                captain_name: captainName,
                captain_points: captainPoints,
                captain_multiplier: captainMultiplier})
            .eq("id", job);
    if (error)
        throw error;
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

async function addPlayerToSeason(seasonId, name, fplEntryId, fplTeamName) {

    console.log("admin-data.js: addPlayerToSeason Called");

    const {data: existingPlayer, error: existingError} =
        await supabaseClient
            .from("players")
            .select(`id, name`)
            .eq("name", name)
            .maybeSingle();
    if (existingError)
        throw existingError;

    let playerId;

    if (existingPlayer) {
        playerId = existingPlayer.id;
    }
    else {
        const {data: newPlayer, error: playerError} =
            await supabaseClient
                .from("players")
                .insert({name: name})
                .select(`id, name`)
                .single();
        if (playerError)
            throw playerError;

        playerId = newPlayer.id;
    }

    // ==========================================
    // PLAYER ALREADY EXISTS
    // ==========================================
    const {data: existingSeasonPlayer, error: seasonPlayerError} =
        await supabaseClient
            .from("season_players")
            .select("id")
            .eq("season_id", seasonId)
            .eq("player_id", playerId)
            .maybeSingle();
    if (seasonPlayerError)
        throw seasonPlayerError;

    if (existingSeasonPlayer) {
        throw new Error("Player is already assigned to this season.");
    }

    // ==========================================
    // ADD TO SEASON
    // ==========================================

    const {error} =
        await supabaseClient
            .from("season_players")
            .insert({season_id: seasonId,
                player_id: playerId,
                fpl_entry_id: fplEntryId,
                fpl_team_name: fplTeamName,
                active: true,
                display_order: 999
            });
    if (error)
        throw error;
}