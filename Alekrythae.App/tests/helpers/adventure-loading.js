"use strict";
const { legacyHarness } = require("./adventure-session");

function loadingHarness(read) {
    const h = legacyHarness(),
        c = h.ctx,
        log = [];
    Object.assign(c, {
        adventureRegistry: { activeId: "A", adventures: [c.activeAdventure] },
        DATA_PATHS: {},
        adventureManagerSelectionId: "A",
        activeJourneyPath: "A/journey",
        activeSavePath: "A/journey",
        journeyNotes: [{ path: "A/journey" }],
        allSaveFiles: [{ path: "A/journey" }],
        mergedCharacters: [{ id: "A-character" }],
        currentState: { source: "A" },
        harmonizerMigrationPending: false,
        __alekCanonicalRaceRenamePending: false,
        activeV2View: "tavern",
        journeySelected: new Set(),
        reverieUnlockedIds: new Set(),
        __characterUiState: new Map(),
        __dataBaselineReady: false,
        __alekQuiescePrimarySurfacesForAdventure: async () => log.push(`close:${c.activeAdventure?.id}`),
        adventurePathsFor: (adventure) =>
            Object.fromEntries(
                ["journey", "characters", "locations", "groups", "mounts", "forgotten", "special"].map((key) => [
                    key,
                    `${adventure.id}/${key}`,
                ]),
            ),
        configureAdventurePaths: (adventure) => {
            Object.assign(c.DATA_PATHS, c.adventurePathsFor(adventure));
            c.activeJourneyPath = c.activeSavePath = c.DATA_PATHS.journey;
            c.journeyNotes = c.allSaveFiles = [{ path: c.activeJourneyPath }];
        },
        seedAdventureFolder: async (adventure) => log.push(`seed:${adventure.id}`),
        writeAdventureRegistry: async () => {},
        readJsonSafe: async (path) => {
            log.push(`read:${path}`);
            return await read(path);
        },
        normalizeStoryRuntimeData: (value) => value,
        ensureAlekrythaSpeciesCards: () => false,
        refreshBardFromMusicFolder: async () => {},
        renderV2: async () => log.push(`render:${c.activeAdventure?.id}`),
    });
    c.joaContainment.whenIdle = async () => {};
    for (const name of [
        "__alekCancelPendingStartTimeConfiguration",
        "pauseAmbianceRuntime",
        "releaseLinkedMediaUrls",
        "clearJourneyWorldImageCache",
        "rememberActiveAdventure",
        "bindStoryDomainAccessors",
        "updateElapsedGameTime",
        "rebuildCharacterRuntime",
        "ensureV4Data",
        "normalizeMapRealms",
        "ensureActiveSketch",
        "ensureTideSketchSystem",
        "ensureActiveTideSketch",
        "restoreAdventureUiState",
        "initializeViewHistory",
        "updateAdventureNavButton",
        "activateMediaTarget",
        "updateAtmosphereDisplay",
    ])
        c[name] = () => {};
    for (const name of [
        "Story",
        "Character",
        "Location",
        "Group",
        "Mount",
        "Forgotten",
        "Special",
        "Map",
        "Tide",
        "Lore",
        "Reverie",
        "MapLibrary",
        "Harmonizer",
    ]) {
        c[`default${name}Data`] = {};
        c[`${name[0].toLowerCase()}${name.slice(1)}Data`] = { source: `A/${name}` };
    }
    c.configureAdventurePaths(c.activeAdventure);
    for (const name of [
        "loadAdventureRuntimeNow",
        "loadAdventureRuntime",
        "resetRuntimeWithoutAdventureNow",
        "resetRuntimeWithoutAdventure",
    ])
        h.init(name);
    return { ...h, log };
}
module.exports = { loadingHarness };
