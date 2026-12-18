import { prisma } from "./config/db";
import { env } from "./config/env";
import { app } from "./app";

const server = app.listen(env.PORT, () => {
  console.info(
    `Forum Alumni SI Widyatama API listening on http://localhost:${env.PORT} (${env.NODE_ENV})`
  );
});

async function shutdown(signal: string) {
  console.info(`Received ${signal}. Shutting down server...`);
  server.close(async () => {
    await prisma.$disconnect();
    process.exit(0);
  });
}

process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));
