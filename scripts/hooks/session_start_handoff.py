#!/usr/bin/env python3
"""Hook SessionStart: coloca o ponto de reinício da sessão anterior na frente de quem começa.

Modelo: NPDev (scripts/hooks/session-start-handoff.py). Fiação por máquina, fora do git, em
.claude/settings.local.json:

    "hooks": { "SessionStart": [ { "hooks": [ { "type": "command",
        "command": "python3 \\"$CLAUDE_PROJECT_DIR/scripts/hooks/session_start_handoff.py\\"" } ] } ] }

Por que existe: retomar de onde parou não pode depender de alguém lembrar de pedir. Tudo que este
script imprime entra no contexto da sessão, então ele é curto (é cobrado a cada requisição): o
ponto de reinício e uma linha do que mudou desde então. O registro completo fica em
docs/implementacao/sessao/ (`python3 scripts/ai/close_session.py --history`).

Só LÊ. Falha em silêncio: sem arquivo, JSON ilegível ou qualquer erro, não imprime nada e sai 0.
Uma sessão que abre sempre vale mais que uma que dá erro.
"""
from __future__ import annotations

import json
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
STATE_REL = "docs/implementacao/sessao"
CURRENT = REPO / STATE_REL / "atual.json"
EXCLUDE_STATE = f":(exclude){STATE_REL}"
STALE_HOURS = 72


def git(*args: str) -> str | None:
    try:
        result = subprocess.run(
            ["git", *args], cwd=REPO, capture_output=True, text=True, timeout=5
        )
    except (OSError, subprocess.SubprocessError):
        return None
    return result.stdout if result.returncode == 0 else None


def text(record: dict, key: str) -> str:
    value = record.get(key)
    return value.strip() if isinstance(value, str) else ""


def age_line(record: dict) -> str:
    head = text(record, "head")
    try:
        closed = datetime.fromisoformat(text(record, "closedAt").replace("Z", "+00:00"))
        if closed.tzinfo is None:
            closed = closed.replace(tzinfo=timezone.utc)
        hours = (datetime.now(timezone.utc) - closed).total_seconds() / 3600
    except ValueError:
        return ""
    if hours > STALE_HOURS:
        return (f"  VELHO: escrito há {hours / 24:.0f} dias. Confirme com o usuário antes de "
                f"agir com base nisto.")
    return f"  (escrito há {hours:.0f} h, em {head})"


def drift_line(record: dict) -> str:
    """O que mudou desde o fechamento: responde 'o PRÓXIMO já foi feito?' sem gastar chamadas."""
    head = text(record, "head")
    if not head:
        return ""
    ahead = git("rev-list", "--count", f"{head}..HEAD", "--", ".", EXCLUDE_STATE)
    if ahead is None or not ahead.strip().isdigit():
        return "  desde então: o commit do fechamento não existe mais neste clone; desconfie do registro."
    dirty = [l for l in (git("status", "--porcelain", "--", ".", EXCLUDE_STATE) or "").splitlines() if l.strip()]
    return f"  desde então: {int(ahead)} commit(s) novo(s), {len(dirty)} arquivo(s) sujo(s)"


def main() -> int:
    if not CURRENT.is_file():
        return 0
    try:
        record = json.loads(CURRENT.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return 0
    if not isinstance(record, dict):
        return 0

    next_step = text(record, "nextStep")
    if not next_step:
        return 0

    out = [f"Ponto de reinício da sessão anterior ({STATE_REL}/atual.json):"]
    for line in (age_line(record), drift_line(record)):
        if line:
            out.append(line)
    if text(record, "summary"):
        out.append(f"  fez:        {text(record, 'summary')}")
    out.append(f"  PRÓXIMO:    {next_step}")
    for label, key in (("plano:      ", "plan"), ("BLOQUEADO:  ", "blocked"), ("verificado: ", "verified")):
        if text(record, key):
            out.append(f"  {label}{text(record, key)}")
    out += [
        "",
        "NÃO reconstrua isto pelo histórico do git nem relendo arquivos. Se a primeira mensagem "
        "do usuário for só \"continue\" (ou parecida), é isto que ele quer dizer. PRÓXIMO é a ação "
        "padrão: confira antes se já não foi feito (veja \"desde então\"), diga em uma frase o que "
        "vai começar e comece. Pare para perguntar só se o usuário já disse o que quer, se PRÓXIMO "
        "for ambíguo ou se executá-lo for destrutivo ou difícil de desfazer. As regras do "
        "AGENTS.md seguem valendo (uma tarefa por vez, commit por tarefa, dúvida vai para "
        "DUVIDAS.md, nada de git push sem o usuário pedir).",
    ]
    sys.stdout.write("\n".join(out) + "\n")
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except Exception:
        sys.exit(0)
