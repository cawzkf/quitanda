"""Generate the DAS data files from the repository: test counts per area and the migration list."""
import re
import sys
from pathlib import Path

APP = Path(__file__).resolve().parents[2] / "app"
OUT = Path(__file__).resolve().parent / "dados"

AREAS = [
    ("banking-service.test.ts", "Sincronizacao Open Finance"),
    ("banking.test.ts", "Cliente Pluggy"),
    ("banking-balance.test.ts", "Saldo bancario e parcelas"),
    ("unit.test.ts", "Calculos e importacao"),
    ("scenario.test.ts", "Cenario de um mes"),
    ("rates.test.ts", "Juros embutidos"),
    ("debt-mode.test.ts", "Formas de pagar as dividas"),
    ("consistency.test.ts", "Consistencia financeira"),
    ("ofx.test.ts", "Importacao OFX"),
    ("chat.test.ts", "Conversa (regras)"),
    ("help.test.ts", "Ajuda (busca)"),
    ("boleto.test.ts", "Boleto"),
    ("node.test.ts", "Servidor e migracoes"),
    ("passkeys.test.ts", "Passkeys"),
    ("email.test.ts", "E-mail e recuperacao"),
    ("session.test.ts", "Sessao"),
]
TEST = re.compile(r"^\s*test\(", re.M)


def count(path: Path) -> int:
    return len(TEST.findall(path.read_text(encoding="utf-8")))


def tests():
    rows = [(label, count(APP / "tests" / name)) for name, label in AREAS]
    e2e = sum(count(p) for p in (APP / "tests" / "e2e").glob("*.spec.ts"))
    lines = ["area;unidade"]
    lines += [f"{label};{n}" for label, n in rows]
    (OUT / "testes.dat").write_text("\n".join(lines) + "\n", encoding="utf-8", newline="\n")
    total = sum(n for _, n in rows)
    print(f"unit tests: {total}, e2e tests declared: {e2e}")
    return total, e2e


def migrations():
    rows = []
    for path in sorted((APP / "migrations").glob("*.sql")):
        sql = path.read_text(encoding="utf-8")
        tables = re.findall(r"CREATE TABLE (\w+)", sql)
        columns = re.findall(r"ALTER TABLE (\w+) ADD COLUMN (\w+)", sql)
        parts = []
        if tables:
            parts.append("tabelas " + ", ".join(f"\\texttt{{{t.replace('_', '\\_')}}}" for t in tables))
        if columns:
            parts.append("colunas " + ", ".join(
                f"\\texttt{{{t.replace('_', '\\_')}.{c.replace('_', '\\_')}}}" for t, c in columns))
        if not parts:
            parts.append("índices")
        name = path.stem.replace("_", "\\_")
        rows.append(f"\\texttt{{{name}}} & {'; '.join(parts)} \\\\")
    (OUT / "migracoes.tex").write_text("\n".join(rows) + "\n", encoding="utf-8", newline="\n")
    print(f"migrations: {len(rows)}")


if __name__ == "__main__":
    OUT.mkdir(exist_ok=True)
    tests()
    migrations()
    sys.exit(0)
