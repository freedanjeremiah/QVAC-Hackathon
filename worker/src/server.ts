// Worker HTTP server scaffold (Task 0 placeholder).
// The real router + QVAC engine wiring lands in later tasks (T2/T4).
// This stub only proves the Fastify + @qvac/sdk toolchain boots under tsx/Node.
import Fastify from "fastify";

const PORT = Number(process.env.WORKER_PORT ?? 8787);
const HOST = process.env.WORKER_HOST ?? "0.0.0.0";

const app = Fastify({ logger: true });

app.get("/healthz", async () => ({ status: "ok", runtime: "node" }));

const start = async () => {
  try {
    await app.listen({ port: PORT, host: HOST });
  } catch (err) {
    app.log.error(err);
    process.exit(1);
  }
};

start();
