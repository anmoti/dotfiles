"""Print lines (Markdown, comments) that match history / contrast / request-as-reason phrases.

Source of the lines, first match wins:
  slop_scan.py FILE...   every line of Markdown files, comment lines of other files, as 'path:line: text'
  slop_scan.py < text    lines from stdin
  (no input)             added lines of the working-copy diff: jj, else git

Exit: 0 = nothing found, 1 = candidates found, 2 = no source of lines.
Standard library only. A match is a candidate, not proof.
"""

from __future__ import annotations

import re
import subprocess
import sys
from collections.abc import Iterator, Sequence

# (location shown before the text, text). Only the text is matched, so file names never hit.
Entry = tuple[str, str]

PATTERNS: list[str] = [
    # contrast with an unused option
    r"ではなく(?:て)?", r"(?:使わ|使用せ|利用せ|用い|採用せ)ず", r"(?:使わ|使用し|利用し|用い|採用し)ないで",
    r"の代わりに|に代えて", r"[、,]\s*not\s+`", "instead of", "rather than",
    # history: 以前/従来 and past-tense change verbs (not 〜したら / 〜したり)
    r"以前(?:は|の|から)", r"従来|(?:これ|それ)まで(?:は|の)",
    r"(?:変更|追加|削除|廃止|移行|統合|分割|置き換え|書き直|修正)(?:した|しました|済み)(?![らりい])",
    "previously", "used to", "no longer", r"changed (from|to)", r"we (switched|removed|replaced|renamed)",
    r"earlier (draft|version)",
    # request / discussion as the reason: 指摘/要望/依頼/指示/議論/レビュー + ため/により/を受けて/を踏まえ
    r"(?:指摘|要望|依頼|指示|議論|レビュー|フィードバック)[^。]{0,10}(?:ため|により|を受けて|を踏まえ|に従い|どおり|通り)",
    r"ユーザー[がの].{0,12}(?:ため|ので|により)",
    "as requested", r"per (the |this )?(code )?(review|feedback|request)", r"the user (asked|wants|told)",
]
REGEX = re.compile("|".join(PATTERNS), re.IGNORECASE)
# A comment marker anywhere in the line, so trailing comments (`x = 1  # note`) count too.
COMMENT = re.compile(r"(//|#|--\s|/\*|^\s*\*|<!--)")


def run(*cmd: str, ok: Sequence[int] = (0,)) -> str | None:
    """Stdout of a command, or None when it is missing or exits with a code outside ok."""
    try:
        r = subprocess.run(cmd, capture_output=True, text=True, check=False)
    except OSError:
        return None
    return r.stdout if r.returncode in ok else None


def added_lines(diff: str) -> Iterator[Entry]:
    """Added Markdown lines and added comment lines of a unified diff, as ('path: ', line)."""
    path = ""
    for ln in diff.splitlines():
        if ln.startswith("+++ b/"):
            path = ln[6:].rstrip("\t")  # git appends a tab after paths that contain spaces
        elif ln.startswith("+") and not ln.startswith("+++"):
            line = ln[1:]
            if path.endswith(".md") or COMMENT.search(line):
                yield f"{path}: ", line


def working_copy_lines() -> list[Entry] | None:
    if run("jj", "root") is not None:
        return list(added_lines(run("jj", "diff", "--git", "--context", "0") or ""))
    if run("git", "rev-parse", "--git-dir") is not None:
        # --default-prefix: the a/ b/ headers added_lines() reads, even with diff.noprefix set.
        # core.quotePath=false: keep non-ASCII paths unquoted in those headers.
        git: tuple[str, ...] = ("git", "-c", "core.quotePath=false", "diff", "--default-prefix", "-U0")
        diff = run(*git, "HEAD") or ""
        # untracked files are not in the diff: show each as fully added
        for f in (run("git", "ls-files", "--others", "--exclude-standard", "-z") or "").split("\0"):
            if f:
                diff += run(*git, "--no-index", "/dev/null", f, ok=(0, 1)) or ""
        return list(added_lines(diff))
    return None


def file_lines(paths: Sequence[str]) -> list[Entry]:
    """Lines of the given files as ('path:line_no: ', text): all lines of Markdown, comment lines of the rest."""
    lines: list[Entry] = []
    for path in paths:
        with open(path, encoding="utf-8") as fp:
            for no, line in enumerate(fp.read().splitlines(), 1):
                if path.endswith(".md") or COMMENT.search(line):
                    lines.append((f"{path}:{no}: ", line))
    return lines


def main(args: Sequence[str]) -> int:
    if args:
        lines = file_lines(args)
    elif not sys.stdin.isatty():
        lines = [("", line) for line in sys.stdin.read().splitlines()]
    else:
        found = working_copy_lines()
        if found is None:
            print("no jj/git repository: pass files or pipe text", file=sys.stderr)
            return 2
        lines = found
    hits = [where + text for where, text in lines if REGEX.search(text)]
    if hits:
        print("\n".join(hits))
    return 1 if hits else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
