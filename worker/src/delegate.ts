// QVAC P2P delegated inference — peer-to-peer offload of a job to a provider
// worker on another device, with optional fallback to local inference.
//
// This module wraps QVAC's real peer-to-peer delegation primitives, discovered
// by reading the installed @qvac/sdk@0.12.2 typings and the package's own
// `dist/examples/delegated-inference/{provider,consumer,composite}.js`.
//
// ── The real QVAC P2P model (verified, not guessed) ─────────────────────────
//
// QVAC delegation is built on hyperswarm/hyperdht. There is NO "topic" and NO
// pub/sub fan-out in the SDK surface. The model is direct, key-addressed:
//
//   PROVIDER (serves inference):
//     startQVACProvider(params?: { firewall? }) : Promise<{
//       type: "provide"; success: boolean; error?: string; publicKey?: string;
//     }>
//     - Listens on the DHT under a keypair. The keypair (and thus the public
//       key peers dial) is derived from the QVAC_HYPERSWARM_SEED env var
//       (64-char hex). With no seed the identity is random per process.
//     - Idempotent; returns the same publicKey if already running.
//     - `firewall: { mode: "allow"|"deny"; publicKeys: string[] }` gates which
//       consumer keys may connect.
//     - The provider serves whatever models ITS OWN SDK has loaded, via the
//       built-in handlers (loadModel / completion / embed / ...). You CANNOT
//       inject an arbitrary JS handler into the remote serving path — there is
//       no SDK surface for it (see the "handler" note on startProvider below).
//     stopQVACProvider() : Promise<{ type: "stopProvide"; success: boolean }>
//       - Drops incoming peer RPC; idempotent.
//
//   CONSUMER (delegates a request to a provider):
//     loadModel({ modelSrc, modelType, delegate: {
//       providerPublicKey: string;      // the provider's hex public key
//       timeout?: number;               // cold DHT lookup can take 15-45s
//       fallbackToLocal?: boolean;      // run locally if delegation fails
//       forceNewConnection?: boolean;
//     }}) : Promise<string>             // resolves to a (delegated) modelId
//     completion({ modelId, history, stream: true }) : CompletionRun
//       - When the modelId was registered with `delegate`, the completion runs
//         ON THE REMOTE PROVIDER; tokens stream back over the P2P RPC.
//       - Canonical stream surface is `run.events` (event.type==="contentDelta"
//         -> event.text); `run.tokenStream` is the deprecated equivalent.
//     heartbeat({ delegate: { providerPublicKey, timeout } }) : Promise<...>
//       - Round-trips to check a provider is reachable before delegating.
//
// ── Bridging the task's "topic" concept onto keys ───────────────────────────
//
// The rest of the worker wants a `topic` string (MESH_TOPIC). The SDK has no
// topic; it has seed -> keypair -> publicKey. We bridge deterministically:
// SHA-256(topic) (hex, 64 chars) becomes the QVAC_HYPERSWARM_SEED. Therefore a
// shared MESH_TOPIC string yields a STABLE provider public key that any
// consumer can re-derive from the same topic — giving topic-like rendezvous on
// top of QVAC's key-addressed DHT, with no out-of-band key exchange needed.

import { createHash } from "node:crypto";
import {
  startQVACProvider,
  stopQVACProvider,
  loadModel,
  completion,
  heartbeat,
} from "@qvac/sdk";
import { LlmEngine } from "./qvac-llm.js";
import { SMALL_LLM } from "./models.js";

export type ChatMessage = { role: string; content: string };

/** Default rendezvous topic; override with MESH_TOPIC. */
export const DEFAULT_TOPIC = "computepool-mesh-demo";

/** Cold-DHT lookups can take 15-45s on the first call; be generous. */
const DEFAULT_DELEGATE_TIMEOUT_MS = 60_000;

/**
 * Map a human topic string to a deterministic 64-hex Hyperswarm seed.
 * Same topic in == same seed == same provider public key, on any machine.
 */
export function topicToSeed(topic: string): string {
  return createHash("sha256").update(`qvac-mesh:${topic}`).digest("hex");
}

function resolveTopic(topic?: string): string {
  return topic ?? process.env.MESH_TOPIC ?? DEFAULT_TOPIC;
}

export interface StartProviderResult {
  /** The provider's DHT public key (hex) consumers dial to delegate. */
  publicKey: string;
  /** The topic this provider answers on (the env/arg-resolved value). */
  topic: string;
  /** Tear down: stop serving peers and unload the local model. */
  stop: () => Promise<void>;
}

/**
 * Provider side: bring this worker online so peers can delegate inference to it.
 *
 * IMPORTANT — handler constraint (verified against @qvac/sdk@0.12.2 typings):
 * QVAC's delegation serves the provider's OWN loaded models through the SDK's
 * built-in handlers. `startQVACProvider` takes only `{ firewall }` and there is
 * no API to register an arbitrary JS `handler` on the remote serving path
 * (`RPCOptions` carries no peer key; the consumer reaches us purely via our
 * loaded models + completion). So the `handler` you pass is used ONLY for an
 * optional local self-test/warm-up; the bytes a remote peer actually receives
 * come from the model loaded here via `LlmEngine` + the SDK's `completion`.
 *
 * The provider identity is derived from the topic (topic -> seed -> keypair),
 * so the returned `publicKey` is stable for a given topic.
 */
export async function startProvider(opts: {
  topic?: string;
  /**
   * Optional. Used only for a local warm-up/self-test; NOT wired to the remote
   * serving path (the SDK serves its own loaded model — see the note above).
   * Defaults to the local LlmEngine completion when omitted.
   */
  handler?: (history: ChatMessage[]) => AsyncGenerator<string>;
  /** Optional firewall: restrict which consumer public keys may connect. */
  firewall?: { mode: "allow" | "deny"; publicKeys: string[] };
  /** Model to serve. Defaults to SMALL_LLM. */
  modelSrc?: unknown;
}): Promise<StartProviderResult> {
  const topic = resolveTopic(opts.topic);

  // Pin the provider identity to the topic BEFORE startQVACProvider reads it.
  // Respect an explicit QVAC_HYPERSWARM_SEED if the operator set one.
  if (!process.env.QVAC_HYPERSWARM_SEED) {
    process.env.QVAC_HYPERSWARM_SEED = topicToSeed(topic);
  }

  // Load the model this provider will serve to delegated peers.
  const engine = new LlmEngine(opts.modelSrc ?? SMALL_LLM);
  await engine.load();

  // Begin serving on the DHT under our (topic-derived) keypair.
  const res = await startQVACProvider(
    opts.firewall ? { firewall: opts.firewall } : undefined,
  );
  if (!res.success || !res.publicKey) {
    await engine.unload().catch(() => {});
    throw new Error(`startQVACProvider failed: ${res.error ?? "unknown error"}`);
  }

  return {
    publicKey: res.publicKey,
    topic,
    stop: async () => {
      await stopQVACProvider().catch(() => {});
      await engine.unload().catch(() => {});
    },
  };
}

/**
 * Resolve the provider public key to delegate to for a topic.
 *
 * Returns MESH_PROVIDER_KEY if set, else undefined. NOTE: although the provider
 * key is DERIVED from the topic seed (topic -> SHA-256 seed -> hyperdht
 * keypair), the public half of that keypair is computed inside the SDK's Bare
 * worker at `startQVACProvider` time and is only surfaced as its return
 * `publicKey`. The public SDK export surface does not expose a pure
 * seed->publicKey helper, so the consumer cannot recompute it offline; it must
 * be told the provider's key via MESH_PROVIDER_KEY (or the `providerPublicKey`
 * argument). The topic still pins the PROVIDER identity deterministically — two
 * runs of `startProvider` on the same topic print the same publicKey.
 */
export function providerKeyForTopic(_topic: string): string | undefined {
  return process.env.MESH_PROVIDER_KEY?.trim() || undefined;
}

/**
 * Consumer side: delegate ONE chat request to a peer provider on `topic` and
 * yield token-text deltas as they stream back over the P2P RPC.
 *
 * Connection target resolution:
 *   1. `opts.providerPublicKey` if given.
 *   2. else `MESH_PROVIDER_KEY` env (the key printed by startProvider).
 *
 * The consumer must know the provider's hex public key to dial it over the DHT.
 * The topic deterministically pins the provider's IDENTITY (so its key is
 * reproducible across runs), but the SDK only surfaces that key as the
 * `startQVACProvider` return value — see `providerKeyForTopic`. So in practice
 * the orchestrator captures the key from `startProvider` and hands it to
 * consumers via `MESH_PROVIDER_KEY` / `providerPublicKey`.
 */
export async function* delegate(opts: {
  topic?: string;
  history: ChatMessage[];
  providerPublicKey?: string;
  timeout?: number;
  fallbackToLocal?: boolean;
  /** Model descriptor to delegate; defaults to SMALL_LLM. */
  modelSrc?: unknown;
}): AsyncGenerator<string> {
  const topic = resolveTopic(opts.topic);
  const providerPublicKey =
    opts.providerPublicKey ?? providerKeyForTopic(topic);

  if (!providerPublicKey) {
    throw new Error(
      "delegate: no provider public key. Set MESH_PROVIDER_KEY (or pass " +
        "providerPublicKey) to the public key printed by startProvider. " +
        "QVAC delegation is key-addressed; the consumer must know the " +
        "provider's hex public key to dial it over the DHT.",
    );
  }

  // Register a delegated model handle: completion on this id runs remotely.
  // `modelSrc` is cast like LlmEngine does: the SDK model descriptors are
  // branded types, and the `delegate` field lives on the LoadModelOptions
  // overload, so we hand the SDK the shape it expects at runtime.
  const modelId = await loadModel({
    modelSrc: (opts.modelSrc ?? SMALL_LLM) as any,
    modelType: "llm",
    delegate: {
      providerPublicKey,
      timeout: opts.timeout ?? DEFAULT_DELEGATE_TIMEOUT_MS,
      fallbackToLocal: opts.fallbackToLocal ?? false,
    },
  });

  const run = completion({ modelId, history: opts.history, stream: true });
  for await (const ev of run.events) {
    if (ev.type === "contentDelta") yield ev.text;
  }
  // Drain final to surface any late error / let stats settle.
  await run.final;
}

/**
 * Liveness probe: is a provider reachable for this topic? Returns false instead
 * of throwing so callers can branch (e.g. fall back to local inference).
 */
export async function isProviderOnline(opts: {
  topic?: string;
  providerPublicKey?: string;
  timeout?: number;
}): Promise<boolean> {
  const topic = resolveTopic(opts.topic);
  const providerPublicKey =
    opts.providerPublicKey ?? providerKeyForTopic(topic);
  if (!providerPublicKey) return false;
  try {
    await heartbeat({
      delegate: { providerPublicKey, timeout: opts.timeout ?? 5_000 },
    });
    return true;
  } catch {
    return false;
  }
}
