// Worker HTTP server. Ties the QVAC LLM engine, P2P delegation, and audit log
// behind the SSE contract the Python orchestrator already speaks.
//
// SSE contract emitted by /generate (text/event-stream, `data: {...}\n\n`):
//   token : {"event":"token","delta":"<text>"}
//   meta  : {"event":"meta","tokens_in":<int>}            (optional)
//   done  : {"event":"done","tokens":<int>,"tokens_in":<int>,"text":"<full>"}
//   error : {"event":"error","error":"<msg>"}
//
// The model is loaded ONCE at startup and kept alive — the SDK pays a ~30s
// Bare-runtime init + slow model load, so per-request loading is a non-starter.
import { mkdirSync } from "node:fs";
import Fastify from "fastify";
import { AuditLogger, fileSink } from "./audit.js";
import { LlmEngine } from "./qvac-llm.js";
import { delegate } from "./delegate.js";
import { route } from "./router.js";
import { SMALL_LLM, BIG_LLM } from "./models.js";

type NodeKind = "provider" | "consumer";

const NODE_KIND: NodeKind =
  process.env.NODE_KIND === "provider" ? "provider" : "consumer";
const RAM_GB = Number(process.env.RAM_GB ?? 8);
const DEVICE_ID = process.env.WORKER_DEVICE_ID ?? NODE_KIND;
const MESH_PROVIDER_KEY = process.env.MESH_PROVIDER_KEY?.trim() || undefined;
const MESH_TOPIC = process.env.MESH_TOPIC?.trim() || undefined;
const PORT = Number(process.env.PORT ?? 7000);
const HOST = process.env.WORKER_HOST ?? "0.0.0.0";

// Model this worker serves locally. Providers carry the big model; consumers the
// small one (and delegate anything beyond their local budget to a provider).
const MODEL_SRC = NODE_KIND === "provider" ? BIG_LLM : SMALL_LLM;
const MODEL_NAME = NODE_KIND === "provider" ? "BIG_LLM" : "SMALL_LLM";

// Ensure the audit sink directory exists before we open the file sink.
mkdirSync("logs", { recursive: true });
const audit = new AuditLogger(DEVICE_ID, fileSink("logs/worker.jsonl"));
const llm = new LlmEngine(MODEL_SRC);
let modelLoaded = false;

const app = Fastify({ logger: true });

app.get("/healthz", async () => ({
  ok: true,
  kind: NODE_KIND,
  deviceId: DEVICE_ID,
  modelLoaded,
}));

interface ConfigureBody {
  model?: string;
}

app.post<{ Body: ConfigureBody }>("/configure", async (req) => {
  const requested = req.body?.model;
  if (requested && requested !== MODEL_NAME) {
    app.log.warn(
      `/configure requested model "${requested}" but "${MODEL_NAME}" is already loaded; not hot-swapping (Task 4 scope)`,
    );
  }
  return { ok: true };
});

interface GenerateBody {
  prompt: string;
  max_tokens?: number;
  temperature?: number;
  modality?: "text" | "image" | "rag";
  image_path?: string;
}

app.post<{ Body: GenerateBody }>("/generate", async (req, reply) => {
  const body = req.body ?? ({} as GenerateBody);
  const prompt = body.prompt ?? "";
  const modality = body.modality ?? "text";
  const promptTokensEst = Math.ceil(prompt.length / 4);

  // SSE headers.
  reply.raw.writeHead(200, {
    "content-type": "text/event-stream",
    "cache-control": "no-cache",
    connection: "keep-alive",
  });
  const send = (obj: unknown) => reply.raw.write(`data: ${JSON.stringify(obj)}\n\n`);

  const decision = route({
    estTokens: promptTokensEst,
    modality,
    ramGB: RAM_GB,
    isProvider: NODE_KIND === "provider",
  });
  app.log.info(`route -> ${decision.target}: ${decision.reason}`);

  const history = [{ role: "user", content: prompt }];

  let fullText = "";
  let tokens = 0;
  let ttftMs = 0;
  let tokensPerSec = 0;
  const startedAt = Date.now();

  try {
    send({ event: "meta", tokens_in: promptTokensEst });

    if (decision.target === "local") {
      // Drive the local engine; capture the generator's RETURN value (metrics).
      const gen = llm.complete(history);
      let next = await gen.next();
      while (!next.done) {
        const tok = next.value;
        if (!ttftMs) ttftMs = Date.now() - startedAt;
        fullText += tok;
        tokens += 1;
        send({ event: "token", delta: tok });
        next = await gen.next();
      }
      // next.value is the CompletionMetrics returned by the generator.
      const metrics = next.value;
      fullText = metrics.text || fullText;
      tokens = metrics.tokens || tokens;
      ttftMs = metrics.ttftMs || ttftMs;
      const elapsedS = (Date.now() - startedAt) / 1000;
      tokensPerSec = metrics.tokensPerSec || (elapsedS > 0 ? tokens / elapsedS : 0);
    } else {
      // Delegate to a peer provider. Metrics are measured locally since the
      // remote completion's stats are not surfaced through the delegate stream.
      for await (const tok of delegate({
        topic: MESH_TOPIC,
        history,
        providerPublicKey: MESH_PROVIDER_KEY,
        fallbackToLocal: true,
      })) {
        if (!ttftMs) ttftMs = Date.now() - startedAt;
        fullText += tok;
        tokens += 1;
        send({ event: "token", delta: tok });
      }
      const elapsedS = (Date.now() - startedAt) / 1000;
      tokensPerSec = elapsedS > 0 ? tokens / elapsedS : 0;
    }

    send({
      event: "done",
      tokens,
      tokens_in: promptTokensEst,
      text: fullText,
    });

    audit.inference({
      target: decision.target,
      prompt,
      tokens,
      ttftMs,
      tokensPerSec,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    app.log.error(`/generate failed (${decision.target}): ${msg}`);
    send({ event: "error", error: msg });
  } finally {
    reply.raw.end();
  }
});

async function start() {
  try {
    app.log.info(
      `loading model ${MODEL_NAME} for ${NODE_KIND} node (this can take a few minutes on first run)...`,
    );
    await llm.load();
    modelLoaded = true;
    audit.modelLoad(MODEL_NAME);
    app.log.info(`model ${MODEL_NAME} loaded`);

    await app.listen({ port: PORT, host: HOST });
  } catch (err) {
    app.log.error(err);
    process.exit(1);
  }
}

async function shutdown() {
  try {
    await app.close();
    if (modelLoaded) {
      await llm.unload();
      audit.modelUnload(MODEL_NAME);
    }
  } finally {
    process.exit(0);
  }
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

start();
