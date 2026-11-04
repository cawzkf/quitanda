import { readFileSync } from 'node:fs'
const configuration = JSON.parse(
  readFileSync(new URL('../wrangler.jsonc', import.meta.url), 'utf8'),
)
if (
  configuration.d1_databases.some(
    (database) => database.database_id === '00000000-0000-0000-0000-000000000000',
  )
) {
  console.error(
    'Crie o banco com npx wrangler d1 create quitanda e preencha database_id em wrangler.jsonc antes de publicar. Consulte docs/cloudflare.md.',
  )
  process.exit(1)
}
