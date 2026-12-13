(function (root) {
    "use strict";
    const paths = root.AlekrythaeJourneyPaths;
    const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

    function create(movements, { routes = [], entities = [] } = {}) {
        const list = (Array.isArray(movements) ? movements : []).filter(
            (movement) => Array.isArray(movement.path) && movement.path.length,
        );
        const prepared = new Map(list.map((movement) => [String(movement.key), paths.prepare(movement.path)]));
        const people = new Map(entities.map((entity) => [String(entity.key), entity]));
        const animationRoutes = new Map(routes.map((route) => [String(route.key), { ...route }]));
        for (const movement of list) {
            if (!animationRoutes.has(String(movement.key)))
                animationRoutes.set(String(movement.key), {
                    key: String(movement.key),
                    path: movement.path.map((point) => ({ ...point })),
                });
        }
        const starts = list
            .filter((movement) => people.has(String(movement.key)))
            .map((movement) => ({
                key: String(movement.key),
                x: Number(movement.start?.x ?? movement.path[0]?.x) || 0,
                z: Number(movement.start?.z ?? movement.path[0]?.z) || 0,
            }));
        return {
            list,
            starts,
            routes: [...animationRoutes.values()],
            longestDistance: Math.max(...list.map((item) => Math.max(1, prepared.get(String(item.key))?.total || 1))),
            frame(progress, gameSeconds) {
                const updates = [],
                    positions = [];
                for (const movement of list) {
                    const key = String(movement.key),
                        entity = people.get(key);
                    if (!entity) continue;
                    const route = prepared.get(key),
                        seconds = paths.seconds(route?.total || 0, movement.speed);
                    const fraction =
                        gameSeconds > 0 && seconds > 0
                            ? clamp((progress * Math.max(0, Number(gameSeconds))) / seconds, 0, 1)
                            : progress;
                    const along = paths.at(route, fraction),
                        point = along.point;
                    const animationRoute = animationRoutes.get(key);
                    if (animationRoute)
                        animationRoute.path =
                            fraction >= 1
                                ? [point]
                                : [point, ...(route?.path || []).slice(Math.max(1, Number(along.index) || 1))];
                    updates.push({
                        key,
                        x: point.x,
                        z: point.z,
                        entered: (movement.willEnter === true || movement.entered === true) && fraction >= 1,
                    });
                    positions.push({
                        key,
                        groupId: String(movement.groupId || entity.groupId || ""),
                        x: point.x,
                        z: point.z,
                    });
                }
                const elapsedSeconds =
                    gameSeconds > 0
                        ? Math.max(
                              0,
                              Math.min(
                                  Math.round(Number(gameSeconds) || 0),
                                  Math.floor(progress * Math.max(0, Number(gameSeconds) || 0)),
                              ),
                          )
                        : 0;
                return {
                    updates,
                    positions,
                    elapsedSeconds,
                    routes: [...animationRoutes.values()],
                    progress,
                    gameSeconds: Math.max(0, Number(gameSeconds) || 0),
                };
            },
        };
    }
    root.AlekrythaeMovementPreview = Object.freeze({ create });
})(window);
