import { z } from "zod";

// Network validation is loaded with multiplayer/gameplay, not with the app shell.
export const WsMessageSchema = z.object({
  v: z.number().int(),
  type: z.string(),
  msg_id: z.string().optional(),
  room_id: z.string(),
  round_id: z.string().nullable().optional(),
  seq: z.number().int().optional(),
  ts_ms: z.number().optional(),
  payload: z.record(z.string(), z.unknown()),
});

export type WsMessage = z.infer<typeof WsMessageSchema>;
