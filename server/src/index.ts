import { Database } from "@hocuspocus/extension-database";
import { Server } from "@hocuspocus/server";
import { getRequestListener } from "@hono/node-server";
import { app } from "./app.ts";
import { verifyToken } from "./auth.ts";
import { config } from "./config.ts";
import { loadDocument, saveDocument } from "./db.ts";

const handleHttp = getRequestListener(app.fetch);

const server = new Server({
  port: config.port,
  address: config.host,
  quiet: true,
  extensions: [
    new Database({
      fetch: async ({ documentName }) => loadDocument(documentName),
      store: async ({ documentName, state }) => saveDocument(documentName, state),
    }),
  ],
  async onAuthenticate({ token }) {
    const payload = verifyToken(token);
    if (!payload) throw new Error("unauthorized");
    return { user: payload.u };
  },
  async onRequest({ request, response }) {
    await handleHttp(request, response);
    // null で reject すると Hocuspocus 既定の応答をスキップできる
    throw null;
  },
});

await server.listen();
console.log(`nyaru-board: http://localhost:${config.port} で起動しました`);
