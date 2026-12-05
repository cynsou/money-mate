import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  createServerPlaidLinkToken,
  disconnectPlaidConnection,
  exchangeOrUpdatePlaidConnection,
  getPlaidServerConfigOrNull,
} from "./plaid.server";

export const getPlaidStatusFn = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async () => {
    const cfg = getPlaidServerConfigOrNull();
    return {
      configured: Boolean(cfg),
      environment: cfg?.env ?? ("sandbox" as const),
      requiredSecrets: cfg ? [] : ["PLAID_CLIENT_ID", "PLAID_SECRET"],
    };
  });

export const createPlaidLinkTokenFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        sealedItem: z.string().max(4000).optional(),
      })
      .optional()
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    return createServerPlaidLinkToken(context.userId, {
      ...(data?.sealedItem ? { sealedItem: data.sealedItem } : {}),
    });
  });

export const completePlaidLinkFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        publicToken: z.string().max(500).optional(),
        sealedItem: z.string().max(4000).optional(),
        institutionName: z.string().max(120).optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    return exchangeOrUpdatePlaidConnection({
      supabase: context.supabase,
      userId: context.userId,
      ...(data.publicToken ? { publicToken: data.publicToken } : {}),
      ...(data.sealedItem ? { sealedItem: data.sealedItem } : {}),
      ...(data.institutionName ? { institutionName: data.institutionName } : {}),
    });
  });

export const disconnectPlaidFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        sealedItem: z.string().max(4000).optional(),
        institutionName: z.string().min(1).max(120),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    await disconnectPlaidConnection({
      supabase: context.supabase,
      userId: context.userId,
      institutionName: data.institutionName,
      ...(data.sealedItem ? { sealedItem: data.sealedItem } : {}),
    });
    return { ok: true };
  });
