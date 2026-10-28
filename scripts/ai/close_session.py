#!/usr/bin/env python3
"""Fecha a sessão: grava o ponto de reinício para a próxima retomar sem reconstruir nada.

Modelo: NPDev (scripts/ai/Close-Session.ps1). O que o script consegue descobrir sozinho (ramo,
HEAD, commits desde o último fechamento, arquivos sujos, commits não enviados) ele descobre. Só a
parte narrativa vem de quem fecha: o que foi feito, o próximo passo exato, o que está bloqueado e
o que foi realmente verificado.

Dois arquivos, em docs/implementacao/sessao/:
  atual.json       o ponto de reinício vivo (sobrescrito a cada fechamento); o hook de início de
                   sessão (scripts/hooks/session_start_handoff.py) o lê sozinho
  historico.jsonl  só acréscimo, uma linha por fechamento; serve para ver depois se o PRÓXIMO
                   declarado foi mesmo o que aconteceu (`--history`)

Campos de atual.json (as chaves ficam em inglês, como no NPDev):
  closedAt, branch, head, headSubject   derivados
  summary      o que a sessão fez, em uma ou duas frases
  nextStep     o ponto de reinício. Tem de dar para agir sem ler mais nada: "T31: criar
               src/app/p/[slug]/page.tsx a partir de getListenerPage", não "continuar o plano"
  plan         caminho do plano seguido, se houver
  blocked      só o que está realmente bloqueado, e por quê. "Ainda não fiz" não é bloqueio
  verified     o que de fato rodou (comandos e resultado) ou "none". Nunca insinue verificação
               que não aconteceu
  dirtyCount, dirtyFiles, unpushed, landedCommits   derivados (unpushed é null sem upstream)

Uso:
  python3 scripts/ai/close_session.py --json <<'EOF'
  {"summary": "...", "nextStep": "...", "plan": "...", "blocked": "...", "verified": "..."}
  EOF
  python3 scripts/ai/close_session.py --summary "..." --next-step "..." [--plan ..] [--blocked ..] [--verified ..]
  python3 scripts/ai/close_session.py --history [N]

O --json lê da entrada padrão e evita problemas de aspas em textos longos. Os próprios arquivos de
sessao/ ficam de fora de "sujos" e de "commits desde o último fechamento": o ponto de reinício é
commitado à parte e não deve contar contra si mesmo.
"""
from __future__ import annotations

import argparse
import json
import os
import subprocess
import sys
import tempfile
from datetime import datetime, timezone
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
STATE_REL = "docs/implementacao/sessao"
STATE_DIR = REPO / STATE_REL
CURRENT = STATE_DIR / "atual.json"
HISTORY = STATE_DIR / "historico.jsonl"
EXCLUDE_STATE = f":(exclude){STATE_REL}"
NARRATIVE = ("summary", "nextStep", "plan", "blocked", "verified")
MAX_DIRTY = 20
MAX_LANDED = 50


def fail(message: str) -> "None":
    print(f"close_session: {message}", file=sys.stderr)
    sys.exit(2)


def git(*args: str) -> str | None:
    """Saída do git, ou None se ele falhou (sem upstream, ref que não existe mais, sem git)."""
    try:
        result = subprocess.run(
            ["git", *args], cwd=REPO, capture_output=True, text=True, timeout=20
        )
    except (OSError, subprocess.SubprocessError):
        return None
    return result.stdout if result.returncode == 0 else None


def lines(output: str | None) -> list[str]:
    return [line for line in (output or "").splitlines() if line.strip()]


def read_narrative(args: argparse.Namespace) -> dict[str, str]:
    """Junta o JSON da entrada padrão (--json) com as opções; a opção vence."""
    values: dict[str, str] = {}
    if args.json:
        try:
            data = json.loads(sys.stdin.read())
        except json.JSONDecodeError as err:
            fail(f"o JSON da entrada padrão não é válido: {err}")
        if not isinstance(data, dict):
            fail("o JSON da entrada padrão precisa ser um objeto")
        unknown = sorted(set(data) - set(NARRATIVE))
        if unknown:
            fail(f"campos desconhecidos: {', '.join(unknown)} (valem: {', '.join(NARRATIVE)})")
        for key, value in data.items():
            if not isinstance(value, str):
                fail(f"{key} precisa ser texto")
            values[key] = value
    for key, value in (
        ("summary", args.summary),
        ("nextStep", args.next_step),
        ("plan", args.plan),
        ("blocked", args.blocked),
        ("verified", args.verified),
    ):
        if value is not None:
            values[key] = value

    clean = {key: values.get(key, "").strip() for key in NARRATIVE}
    for required in ("summary", "nextStep"):
        if not clean[required]:
            fail(f"{required} é obrigatório (e não pode ficar vazio)")
    clean["verified"] = clean["verified"] or "none"
    return clean


def previous_head() -> str | None:
    try:
        head = json.loads(CURRENT.read_text(encoding="utf-8")).get("head")
    except (OSError, ValueError, AttributeError):
        return None
    return head if isinstance(head, str) and head else None


def build_record(narrative: dict[str, str]) -> dict[str, object]:
    dirty = lines(git("status", "--porcelain", "--", ".", EXCLUDE_STATE))
    upstream = git("rev-list", "--count", "@{u}..HEAD")

    landed: list[str] = []
    before = previous_head()
    if before:
        landed = lines(git("log", "--oneline", f"{before}..HEAD", "--", ".", EXCLUDE_STATE))

    return {
        "closedAt": datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z"),
        "branch": (git("rev-parse", "--abbrev-ref", "HEAD") or "").strip(),
        "head": (git("rev-parse", "--short", "HEAD") or "").strip(),
        "headSubject": (git("log", "-1", "--format=%s") or "").strip(),
        "summary": narrative["summary"],
        "nextStep": narrative["nextStep"],
        "plan": narrative["plan"],
        "blocked": narrative["blocked"],
        "verified": narrative["verified"],
        "dirtyCount": len(dirty),
        "dirtyFiles": dirty[:MAX_DIRTY],
        "unpushed": int(upstream.strip()) if upstream and upstream.strip().isdigit() else None,
        "landedCommits": landed[:MAX_LANDED],
    }


def write_state(record: dict[str, object]) -> None:
    STATE_DIR.mkdir(parents=True, exist_ok=True)
    # atual.json por arquivo temporário + rename: uma queda no meio não deixa JSON pela metade.
    fd, tmp = tempfile.mkstemp(dir=STATE_DIR, prefix=".atual-", suffix=".tmp")
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as handle:
            handle.write(json.dumps(record, ensure_ascii=False, indent=2) + "\n")
        os.replace(tmp, CURRENT)
    except BaseException:
        Path(tmp).unlink(missing_ok=True)
        raise
    with HISTORY.open("a", encoding="utf-8") as handle:
        handle.write(json.dumps(record, ensure_ascii=False, separators=(",", ":")) + "\n")


def report(record: dict[str, object]) -> None:
    print()
    print("=== sessão fechada ===")
    print(f"ramo       {record['branch']} @ {record['head']}  {record['headSubject']}")
    landed = record["landedCommits"]
    if landed:
        print(f"entregou   {len(landed)} commit(s) desde o último fechamento:")  # type: ignore[arg-type]
        for line in landed:  # type: ignore[union-attr]
            print(f"             {line}")
    if record["dirtyCount"]:
        print(f"SUJO       {record['dirtyCount']} arquivo(s) sem commit: o ponto de reinício registra, não salva")
    if record["unpushed"]:
        print(f"NÃO ENVIADO {record['unpushed']} commit(s) à frente do upstream")
    elif record["unpushed"] is None:
        print("upstream   sem upstream configurado: não deu para contar commits não enviados")
    print(f"verificado {record['verified']}")
    print()
    print("PRÓXIMO PASSO (daqui a próxima sessão retoma):")
    print(f"  {record['nextStep']}")
    if record["plan"]:
        print(f"  plano: {record['plan']}")
    if record["blocked"]:
        print(f"  BLOQUEADO: {record['blocked']}")
    print()
    print(f"gravado em {CURRENT.relative_to(REPO)}")
    print("Falta commitar o ponto de reinício (é um commit à parte). Depois, pode dar /clear.")
    print()


def show_history(count: int) -> None:
    if not HISTORY.is_file():
        print("Ainda não há histórico: rode /close no fim de uma sessão para começar.")
        return
    entries = lines(HISTORY.read_text(encoding="utf-8"))[-count:]
    for raw in entries:
        try:
            item = json.loads(raw)
        except ValueError:
            continue
        print(f"{item.get('closedAt', '?')}  {item.get('head', '?')}")
        print(f"   fez       {item.get('summary', '')}")
        print(f"   PRÓXIMO   {item.get('nextStep', '')}")
        if item.get("blocked"):
            print(f"   BLOQUEADO {item['blocked']}")
        print()


def main() -> int:
    parser = argparse.ArgumentParser(description="Grava o ponto de reinício da sessão.")
    parser.add_argument("--json", action="store_true", help="ler os campos narrativos da entrada padrão")
    parser.add_argument("--summary")
    parser.add_argument("--next-step", dest="next_step")
    parser.add_argument("--plan")
    parser.add_argument("--blocked")
    parser.add_argument("--verified")
    parser.add_argument("--history", nargs="?", const=8, type=int, metavar="N",
                        help="mostrar os últimos N fechamentos (padrão 8) e sair")
    args = parser.parse_args()

    if not (REPO / "AGENTS.md").is_file() or not (REPO / "docs" / "implementacao").is_dir():
        fail(f"não parece a raiz do Sereno (faltam AGENTS.md e docs/implementacao): {REPO}")

    if args.history is not None:
        show_history(max(1, args.history))
        return 0

    record = build_record(read_narrative(args))
    write_state(record)
    report(record)
    return 0


if __name__ == "__main__":
    sys.exit(main())
