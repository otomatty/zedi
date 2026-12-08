import { routePartykitRequest } from "partyserver";
import { createApp } from "./app";
import type { Env } from "./env";
import { authorizeRealtime } from "./realtime/authorize";
import { runPurgeQueue } from "./services/purgeQueue";
import { withStagingGate } from "./stagingGate/gate";

export { PageRoom } from "./pageRoom";

const app = createApp({
  routeRealtime: (request, env) =>
    routePartykitRequest(request, env, {
      onBeforeConnect: (req, lobby) =>
        lobby.className === "PageRoom"
          ? authorizeRealtime(req, env, lobby.name)
          : new Response("Not found", { status: 404 }),
      onBeforeRequest: () => new Response("Not found", { status: 404 }),
    }),
});

export default {
  fetch: (request, env, ctx) => withStagingGate(request, env, () => app.fetch(request, env, ctx)),
  scheduled: (_controller, env, ctx) => {
    ctx.waitUntil(runPurgeQueue(env));
  },
} satisfies ExportedHandler<Env>;
