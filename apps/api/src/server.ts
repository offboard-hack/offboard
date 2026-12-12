import { createClient } from "@offboard/db/client";
import { node } from "@elysia/node";
import { createRepositories } from "./repositories.js";
import { z } from "zod";
import { createApp } from "./app.js";
import { createAbacatePayGateway } from "./features/billing/abacatepay.js";
import { createRuntimeAuth } from "./features/auth/auth.js";
import { createGenerateStructured, resolveModel } from "./shared/ai.js";
import { diskStorage } from "./shared/disk-storage.js";
import { parseAnyUrl } from "./shared/public-url.js";
import { saoPauloDate } from "./shared/sao-paulo-date.js";

const config = z
  .object({
    API_HOST: z.string().min(1).default("127.0.0.1"),
    API_PORT: z.coerce.number().int().min(1).max(65535).default(3001),
    POSTGRES_URL: z.string().min(1),
    WEB_ORIGIN: z
      .url({ protocol: /^https?$/ })
      .transform((url) => new URL(url).origin)
      .default("http://localhost:5173"),
  })
  .parse(process.env);

const aiModel = resolveModel({
  gatewayKey: process.env.AI_GATEWAY_API_KEY,
  anthropicKey: process.env.ANTHROPIC_API_KEY,
});

const optionalIntegrations = [
  {
    off: !aiModel,
    effect: "AI résumé reading and job matching answer 503",
    fix: "ANTHROPIC_API_KEY",
  },
  {
    off: !process.env.ABACATEPAY_API_KEY,
    effect: "co-pay checkout answers 503",
    fix: "ABACATEPAY_API_KEY",
  },
  {
    off: !process.env.RESUME_STORAGE_DIR,
    effect: "résumé file upload answers 503",
    fix: "RESUME_STORAGE_DIR",
  },
  {
    off: !process.env.TRACKING_API_KEY,
    effect: "package tracking is off",
    fix: "TRACKING_API_KEY",
  },
].filter((integration) => integration.off);

for (const { effect, fix } of optionalIntegrations) {
  console.info(`[offboard] optional integration off: ${effect} (set ${fix} to enable)`);
}

const db = createClient(config.POSTGRES_URL);
const repos = createRepositories(db);
const { auth, origin, sender } = createRuntimeAuth(db, repos.talent, config.WEB_ORIGIN);

await repos.demoOrganization.reset(saoPauloDate(new Date()));

createApp(origin, repos, {
  adapter: node(),
  auth,
  sendEmail: (message) => sender.send(message),
  cronSecret: process.env.CRON_SECRET,
  webhookSecret: process.env.WEBHOOK_SECRET,
  tracking: process.env.TRACKING_API_KEY
    ? {
        baseUrl: process.env.TRACKING_BASE_URL ?? "https://api.wonca.com.br",
        apiKey: process.env.TRACKING_API_KEY,
      }
    : undefined,
  slackSigningSecret: process.env.SLACK_SIGNING_SECRET,
  secretKey: process.env.BETTER_AUTH_SECRET,
  abacatepay: createAbacatePayGateway(process.env.ABACATEPAY_API_KEY),
  abacatepayWebhookSecret: process.env.ABACATEPAY_WEBHOOK_SECRET,
  generateStructured: aiModel ? createGenerateStructured(aiModel) : undefined,
  storage: process.env.RESUME_STORAGE_DIR ? diskStorage(process.env.RESUME_STORAGE_DIR) : undefined,
  publicPageOrigin: process.env.PUBLIC_PAGE_ORIGIN,
  landingOrigin: process.env.LANDING_ORIGIN,
  parseOutboundUrl: process.env.NODE_ENV === "development" ? parseAnyUrl : undefined,
}).listen({
  hostname: config.API_HOST,
  reusePort: false,
  port: config.API_PORT,
});
