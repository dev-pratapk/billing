// Dev-only stand-in for Neon's HTTP SQL endpoint, backed by a local Postgres.
// Lets the Workers preview (`pnpm preview`) run the same neon-http code path as production.
//   node scripts/neon-http-shim.mjs        (listens on 127.0.0.1:4444; reads DATABASE_URL from .env.local)
// Set NEON_HTTP_ENDPOINT=http://localhost:4444/sql in .dev.vars. Never set this in production.
import { createServer } from "node:http";
import { readFileSync, existsSync } from "node:fs";
import pg from "pg";

if (existsSync(".env.local")) {
  for (const line of readFileSync(".env.local", "utf8").split("\n")) {
    const m = line.match(/^([A-Z_]+)=(.*)$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
  }
}
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 5 });
// Return every value as its Postgres text form; the Neon driver parses it by type itself.
const rawTypes = { getTypeParser: () => (v) => v };

createServer(async (req, res) => {
  if (req.method !== "POST" || req.url !== "/sql") {
    res.writeHead(404).end();
    return;
  }
  let body = "";
  for await (const chunk of req) body += chunk;
  try {
    const { query, params } = JSON.parse(body);
    const r = await pool.query({ text: query, values: params ?? [], rowMode: "array", types: rawTypes });
    res.writeHead(200, { "content-type": "application/json", "access-control-allow-origin": "*" });
    res.end(
      JSON.stringify({
        command: r.command,
        rowCount: r.rowCount,
        rows: r.rows,
        fields: r.fields.map((f) => ({ name: f.name, dataTypeID: f.dataTypeID, tableID: f.tableID, columnID: f.columnID, dataTypeSize: f.dataTypeSize, dataTypeModifier: f.dataTypeModifier, format: "text" })),
      }),
    );
  } catch (err) {
    res.writeHead(400, { "content-type": "application/json" });
    res.end(JSON.stringify({ message: err.message, code: err.code }));
  }
}).listen(4444, "127.0.0.1", () => console.log("neon-http shim on 127.0.0.1:4444"));
