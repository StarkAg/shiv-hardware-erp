import Anthropic from "@anthropic-ai/sdk";

/**
 * Who the AI calls in convex/ai.ts go to (owner, 29 Nov 2026: "wire it up
 * with Claude", after MeshAPI ran out of balance).
 *
 *   - Claude directly, when the deployment has ANTHROPIC_API_KEY (an API key
 *     from console.anthropic.com) or ANTHROPIC_AUTH_TOKEN (a Claude login
 *     token, sent as a bearer token with the OAuth header). The model is
 *     ANTHROPIC_MODEL, or Claude Opus 5.5.
 *   - MeshAPI otherwise, as before (MESH_API_KEY, MESH_VISION_MODEL).
 *
 * Every call fills in a form (a tool). MeshAPI is told to with a forced
 * tool_choice. Claude Opus 5.5 refuses a forced tool_choice, and always thinks
 * before it answers, so on Claude the form is asked for in words, with room to
 * think first; a reply without the form is still caught by each caller ("did
 * not fill the form in"). A request Claude declines on safety grounds is
 * re-run on the model the API picks (server-side fallbacks).
 *
 * Set on the deployment, never in code:
 *   npx convex env set --prod ANTHROPIC_API_KEY <key>
 */

const MESH_URL = process.env.MESH_BASE_URL ?? "https://api.meshapi.ai";
const MESH_MODEL = process.env.MESH_VISION_MODEL ?? "anthropic/claude-sonnet-5";
const CLAUDE_MODEL = process.env.ANTHROPIC_MODEL ?? "claude-opus-5-5";

const claudeKey = () => process.env.ANTHROPIC_API_KEY?.trim() || "";
const claudeToken = () => process.env.ANTHROPIC_AUTH_TOKEN?.trim() || "";

/** Some key the AI calls can use, or empty: what each caller checks first. */
export function aiKey(): string {
  return claudeKey() || claudeToken() || process.env.MESH_API_KEY?.trim() || "";
}

/** Whether the calls go to Claude directly rather than MeshAPI. */
export const onClaude = () => Boolean(claudeKey() || claudeToken());

/**
 * A client with the one call convex/ai.ts makes, messages.create, sent to
 * Claude or to MeshAPI as set on the deployment.
 */
export function aiClient(): { messages: { create(params: Anthropic.MessageCreateParamsNonStreaming): Promise<Anthropic.Message> } } {
  if (!onClaude()) {
    const client = new Anthropic({ apiKey: process.env.MESH_API_KEY, baseURL: MESH_URL });
    return { messages: { create: (params) => client.messages.create({ ...params, model: MESH_MODEL }) } };
  }

  // A login token (sk-ant-oat…), wherever it was put, goes as a bearer token.
  const secret = claudeKey() || claudeToken();
  const login = secret.startsWith("sk-ant-oat") || (!claudeKey() && Boolean(claudeToken()));
  const client = login
    ? new Anthropic({ apiKey: null, authToken: secret })
    : new Anthropic({ apiKey: secret });
  const betas = ["server-side-fallback-2026-07-01", ...(login ? ["oauth-2025-04-20"] : [])];

  return {
    messages: {
      async create(params) {
        const choice = params.tool_choice;
        const forced = choice && choice.type === "tool" ? choice.name : null;
        const ask = forced ? `\n\nAnswer only by calling the ${forced} tool, once, with every field filled in.` : "";
        const system = typeof params.system === "string" || params.system === undefined
          ? `${params.system ?? ""}${ask}`
          : [...params.system, ...(ask ? [{ type: "text" as const, text: ask.trim() }] : [])];
        const response = await client.beta.messages.create({
          ...(params as object),
          model: CLAUDE_MODEL,
          // Thinking comes before the form, so the old small limits would cut it off.
          max_tokens: Math.max(16000, params.max_tokens ?? 0),
          system,
          tool_choice: { type: "auto" },
          output_config: { effort: "medium" },
          betas,
          fallbacks: "default",
        } as never);
        return response as unknown as Anthropic.Message;
      },
    },
  };
}
