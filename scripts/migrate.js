#!/usr/bin/env node
const fs = require('node:fs');
const path = require('node:path');
const { Client } = require('pg');

async function main() {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required');
  const root = path.resolve(__dirname, '..');
  const client = new Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  try {
    await client.query(fs.readFileSync(path.join(root, 'schema.sql'), 'utf8'));
    await client.query(fs.readFileSync(path.join(root, 'seed.sql'), 'utf8'));
    const result = await client.query(`
      SELECT (SELECT count(*) FROM hotels)::int AS hotels,
             (SELECT count(*) FROM menu_items)::int AS menu_items,
             (SELECT count(*) FROM owners)::int AS owners
    `);
    console.log('Database schema and seed applied:', result.rows[0]);
  } finally {
    await client.end();
  }
}

main().catch(error => { console.error(error.message); process.exit(1); });
