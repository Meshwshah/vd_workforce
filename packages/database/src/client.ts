import { drizzle } from "drizzle-orm/d1";
import * as schema from "./schema";

// Cloudflare D1 type interface fallback
export interface D1Database {
  prepare(query: string): any;
  dump(): Promise<ArrayBuffer>;
  batch(statements: any[]): Promise<any[]>;
  exec(query: string): Promise<any>;
}

export function createD1Client(d1: D1Database) {
  return drizzle(d1 as any, { schema });
}

export type D1Client = ReturnType<typeof createD1Client>;
