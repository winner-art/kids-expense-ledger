import { cache } from "react";
import { q, rest } from "./supabase";
import type { User } from "./types";

// 进程内短缓存，减少重复请求 Supabase；注册新成员后主动失效
const USERS_TTL = 30_000;
let usersCache: { at: number; rows: User[] | null } = { at: 0, rows: null };

async function fetchUsers(): Promise<User[]> {
  const now = Date.now();
  if (usersCache.rows && now - usersCache.at < USERS_TTL) {
    return usersCache.rows;
  }
  const rows = await rest<User[]>(
    "users",
    q([
      ["select", "id,username,display_name"],
      ["order", "id.asc"],
    ]),
  );
  usersCache = { at: now, rows };
  return rows;
}

// 同一请求内只查一次，避免鉴权与业务逻辑重复拉取
export const listUsers = cache(fetchUsers);

export function invalidateUsers(): void {
  usersCache = { at: 0, rows: null };
}
