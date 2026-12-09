import { gateDisabled, sessionSecret } from "@/lib/session-secret";
import { createServerFn } from "@tanstack/react-start";
import { useSession } from "@tanstack/react-start/server";
import { createHash, timingSafeEqual } from "node:crypto";
import { z } from "zod";

export type Workspace = "main" | "arial";
type GateSession = { unlocked?: boolean; workspace?: Workspace };

function sessionConfig() {
  return {
    password: sessionSecret(),
    name: "pf-gate",
    maxAge: 60 * 60 * 24 * 30,
    cookie: { httpOnly: true, secure: true, sameSite: "lax" as const, path: "/" },
  };
}

function matches(input: string, expected: string): boolean {
  const a = createHash("sha256").update(input, "utf8").digest();
  const b = createHash("sha256").update(expected, "utf8").digest();
  return timingSafeEqual(a, b);
}

export const getGateStatus = createServerFn({ method: "GET" }).handler(
  async (): Promise<{ unlocked: boolean; workspace: Workspace }> => {
    if (gateDisabled()) return { unlocked: true, workspace: "main" };
    const session = await useSession<GateSession>(sessionConfig());
    return {
      unlocked: !!session.data.unlocked,
      workspace: session.data.workspace === "arial" ? "arial" : "main",
    };
  },
);

export const unlockSite = createServerFn({ method: "POST" })
  .inputValidator((data) => z.object({ password: z.string().max(200) }).parse(data))
  .handler(async ({ data }): Promise<{ ok: boolean; workspace?: Workspace }> => {
    const main = process.env["SITE_PASSWORD"];
    const arial = process.env["SITE_PASSWORD_ARIAL"];
    const isMain = !!main && matches(data.password, main);
    const isArial = !!arial && matches(data.password, arial);
    if (!isMain && !isArial) return { ok: false };
    const workspace: Workspace = isMain ? "main" : "arial";
    const session = await useSession<GateSession>(sessionConfig());
    await session.update({ unlocked: true, workspace });
    return { ok: true, workspace };
  });

export const lockSite = createServerFn({ method: "POST" }).handler(
  async (): Promise<{ ok: boolean }> => {
    const session = await useSession<GateSession>(sessionConfig());
    await session.clear();
    return { ok: true };
  },
);
