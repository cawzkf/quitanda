import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { backup } from '../node/backup.ts'
import { migrate } from '../node/migrate.ts'
import { assetHandler } from '../node/assets.ts'

const migrations = new URL('../migrations/', import.meta.url).pathname.replace(/^\/(\w:)/, '$1')

function workspace(t: { after: (fn: () => void) => void }) {
  const directory = mkdtempSync(join(tmpdir(), 'quitanda-node-'))
  t.after(() => rmSync(directory, { recursive: true, force: true }))
  return directory
}

test('migrações: aplica todas uma vez e não repete ao reiniciar', (t) => {
  // Arrange
  const directory = workspace(t)
  const path = join(directory, 'db.sqlite')
  const first = new DatabaseSync(path)

  // Act
  const applied = migrate(first, migrations)
  first.close()
  const second = new DatabaseSync(path)
  const again = migrate(second, migrations)

  // Assert
  assert.ok(applied.length >= 8)
  assert.deepEqual(again, [])
  assert.equal(
    second.prepare("SELECT COUNT(*) AS count FROM sqlite_master WHERE name='entries'").get()?.count,
    1,
  )
  second.close()
})

test('backup: uma cópia por dia, legível, e só as mais recentes ficam', (t) => {
  // Arrange
  const directory = workspace(t)
  const sqlite = new DatabaseSync(join(directory, 'db.sqlite'))
  sqlite.exec("CREATE TABLE notes(text TEXT); INSERT INTO notes VALUES ('feira')")
  const backups = join(directory, 'backups')
  mkdirSync(backups)
  writeFileSync(join(backups, 'outro-arquivo.txt'), 'fica')

  // Act
  const days = ['2026-11-01', '2026-11-02', '2026-11-03', '2026-11-04']
  const created = days.map((day) => backup(sqlite, backups, 3, new Date(`${day}T12:00:00Z`)))
  const repeated = backup(sqlite, backups, 3, new Date('2026-11-04T23:00:00Z'))

  // Assert
  assert.ok(created.every(Boolean))
  assert.equal(repeated, null)
  assert.deepEqual(readdirSync(backups).sort(), [
    'outro-arquivo.txt',
    'quitanda-2026-11-02.sqlite',
    'quitanda-2026-11-03.sqlite',
    'quitanda-2026-11-04.sqlite',
  ])
  const copy = new DatabaseSync(join(backups, 'quitanda-2026-11-04.sqlite'))
  assert.equal(copy.prepare('SELECT text FROM notes').get()?.text, 'feira')
  copy.close()
  sqlite.close()
})

test('arquivos estáticos: rota do app cai no index, caminho para fora da pasta é recusado', async (t) => {
  // Arrange
  const directory = workspace(t)
  mkdirSync(join(directory, 'assets'))
  writeFileSync(join(directory, 'index.html'), '<!doctype html>')
  writeFileSync(join(directory, 'assets', 'app-abc.js'), 'export {}')
  writeFileSync(
    join(directory, '_headers'),
    '/*\n  X-Frame-Options: DENY\n/assets/*\n  X-Other: no\n',
  )
  writeFileSync(join(directory, '..', 'segredo.txt'), 'não')
  t.after(() => rmSync(join(directory, '..', 'segredo.txt'), { force: true }))
  const serve = assetHandler(directory)

  // Act
  const route = serve(new Request('http://app.test/gastos'))
  const asset = serve(new Request('http://app.test/assets/app-abc.js'))
  const outside = serve(new Request('http://app.test/%2e%2e/segredo.txt'))
  const encodedSlash = serve(new Request('http://app.test/assets/..%2f..%2fsegredo.txt'))
  const missing = serve(new Request('http://app.test/nada.png'))
  const post = serve(new Request('http://app.test/', { method: 'POST' }))

  // Assert
  assert.equal(route.status, 200)
  assert.equal(await route.text(), '<!doctype html>')
  assert.equal(route.headers.get('x-frame-options'), 'DENY')
  assert.equal(route.headers.get('x-other'), null)
  assert.equal(asset.headers.get('cache-control'), 'public, max-age=31536000, immutable')
  assert.equal(outside.status, 404)
  assert.equal(encodedSlash.status, 404)
  assert.equal(missing.status, 404)
  assert.equal(post.status, 405)
})
