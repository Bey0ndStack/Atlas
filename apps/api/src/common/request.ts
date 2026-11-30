import type { Request } from "express";
import type { MembershipRow, SessionUserRow } from "@atlas/db";

export type ApiUser = Omit<SessionUserRow, "sessionId" | "lastSeenAt"> & { sessionId: string };
export type ApiTenant = MembershipRow;

export type AtlasRequest = Request & { user?: ApiUser; tenant?: ApiTenant };
