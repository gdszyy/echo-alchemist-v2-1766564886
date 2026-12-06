#!/usr/bin/env python3
"""
code-indexer v2 — deterministic function index generation.

Backward-compatible CLI:
  python generate_index.py <repo> [--threshold-lines 500]
  python generate_index.py <repo> --file <relative-path>

Read-only drift checks:
  python generate_index.py <repo> [--src-dirs src lib] --check
  python generate_index.py <repo> [--src-dirs src lib] --dry-run
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import uuid
from pathlib import Path
from typing import Any, Iterable


GENERATOR_NAME = "code-indexer"
GENERATOR_VERSION = "2.3.0"
META_SCHEMA_VERSION = 3
# Lifecycle schema id written into _meta.json.
META_SCHEMA_ID = "code-index-meta/v2"
# Ids written by earlier generators with the same layout. Existing ledgers that
# carry them stay valid for --file, --check and drift comparison; the ledger is
# rewritten with META_SCHEMA_ID the next time the index set is regenerated.
LEGACY_META_SCHEMA_IDS = ("aibet-code-index-meta/v2",)
ACCEPTED_META_SCHEMA_IDS = (META_SCHEMA_ID, *LEGACY_META_SCHEMA_IDS)

DEFAULT_LINE_THRESHOLD = 500
DEFAULT_FUNC_THRESHOLD = 20
MEGA_FUNC_LINE_THRESHOLD = 200
WARN_NO_SECTION_THRESHOLD = 2000

LANG_MAP = {
    ".js": "javascript",
    ".mjs": "javascript",
    ".cjs": "javascript",
    ".ts": "typescript",
    ".jsx": "javascript",
    ".tsx": "typescript",
    ".vue": "vue",
    ".gd": "gdscript",
    ".gdshader": "gdshader",
    ".py": "python",
    ".java": "java",
    ".go": "go",
    ".rs": "rust",
    ".cpp": "cpp",
    ".cc": "cpp",
    ".cxx": "cpp",
    ".c": "c",
    ".cs": "csharp",
    ".rb": "ruby",
    ".php": "php",
    ".swift": "swift",
    ".kt": "kotlin",
}

SKIP_DIRS = {
    "node_modules",
    ".git",
    "dist",
    "build",
    ".next",
    "__pycache__",
    "vendor",
    ".venv",
    "venv",
    "archive",
    ".cursor",
    "coverage",
    # Dedicated ephemeral/cache roots. Keep this list conservative: a generic
    # application package named "cache" may contain real source and must remain
    # in the ledger.
    "tmp",
    ".tmp",
    ".cache",
    "gocache",
    "gomodcache",
    "gopath",
}

CONTROL_WORDS = {
    "if",
    "for",
    "while",
    "switch",
    "catch",
    "return",
    "else",
    "try",
    "finally",
    "do",
    "with",
}

GENERATED_PATH_PATTERNS = (
    re.compile(r"(?:^|/)(?:generated|gen|protogen)(?:/|$)", re.I),
    re.compile(r"(?:^|/)[^/]+\.pb\.go$", re.I),
    re.compile(r"(?:^|/)[^/]+_grpc\.pb\.go$", re.I),
    re.compile(r"(?:^|/)[^/]+_gen\.go$", re.I),
    re.compile(r"(?:^|/)[^/]+(?:\.generated|\.gen)\.[^/]+$", re.I),
    re.compile(r"(?:^|/)[^/]+_generated\.go$", re.I),
    re.compile(r"(?:^|/)[^/]+\.g\.dart$", re.I),
)

GENERATED_CONTENT_PATTERNS = (
    re.compile(r"Code generated .* DO NOT EDIT", re.I),
    re.compile(r"DO NOT EDIT[.!]?\s*$", re.I | re.M),
    re.compile(r"@generated\b", re.I),
    re.compile(r"\bAUTO[- ]GENERATED\b", re.I),
    re.compile(r"This file was generated", re.I),
)


def normalize_rel_path(path: str | Path) -> str:
    return Path(path).as_posix()


def source_sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def text_sha256(value: str) -> str:
    return source_sha256_bytes(value.encode("utf-8"))


def read_source(path: Path) -> tuple[str, str]:
    data = path.read_bytes()
    return data.decode("utf-8", errors="replace"), source_sha256_bytes(data)


def safe_index_name(rel_path: str) -> str:
    normalized = normalize_rel_path(rel_path)
    readable = re.sub(r"[^A-Za-z0-9_-]", "_", normalized).strip("_")[:120]
    digest = hashlib.sha256(normalized.encode("utf-8")).hexdigest()[:16]
    return f"{readable}--{digest}_index.md"


def _ensure_within(root: Path, candidate: Path, label: str) -> None:
    try:
        candidate.relative_to(root)
    except ValueError as exc:
        raise ValueError(f"{label} realpath 越出仓库边界: {candidate}") from exc


def _resolved_existing(path: Path, repo: Path, label: str) -> Path:
    resolved = path.resolve(strict=True)
    _ensure_within(repo, resolved, label)
    return resolved


def is_generated_file(rel_path: str, content: str) -> tuple[bool, str]:
    normalized = normalize_rel_path(rel_path)
    for pattern in GENERATED_PATH_PATTERNS:
        if pattern.search(normalized):
            return True, f"path:{pattern.pattern}"
    header = "\n".join(content.splitlines()[:40])
    for pattern in GENERATED_CONTENT_PATTERNS:
        if pattern.search(header):
            return True, f"marker:{pattern.pattern}"
    return False, ""


def _line_for_offset(content: str, offset: int, base_line: int = 0) -> int:
    return base_line + content.count("\n", 0, offset) + 1


def _compact_params(value: str, limit: int = 120) -> str:
    compact = re.sub(r"\s+", " ", value.strip())
    return compact[:limit]


def _skip_space(content: str, offset: int) -> int:
    while offset < len(content) and content[offset].isspace():
        offset += 1
    return offset


def _balanced_close(
    content: str, open_offset: int, opening: str, closing: str
) -> int | None:
    """Find a matching delimiter while ignoring strings and comments."""

    if open_offset >= len(content) or content[open_offset] != opening:
        return None
    depth = 0
    quote: str | None = None
    escaped = False
    line_comment = False
    block_comment = False
    offset = open_offset
    while offset < len(content):
        char = content[offset]
        nxt = content[offset + 1] if offset + 1 < len(content) else ""
        if line_comment:
            if char == "\n":
                line_comment = False
            offset += 1
            continue
        if block_comment:
            if char == "*" and nxt == "/":
                block_comment = False
                offset += 2
            else:
                offset += 1
            continue
        if quote is not None:
            if escaped:
                escaped = False
            elif char == "\\" and quote != "`":
                escaped = True
            elif char == quote:
                quote = None
            offset += 1
            continue
        if char == "/" and nxt == "/":
            line_comment = True
            offset += 2
            continue
        if char == "/" and nxt == "*":
            block_comment = True
            offset += 2
            continue
        if char in ("'", '"', "`"):
            quote = char
            offset += 1
            continue
        if char == opening:
            depth += 1
        elif char == closing:
            depth -= 1
            if depth == 0:
                return offset
        offset += 1
    return None


def _find_go_body_open(content: str, offset: int) -> int | None:
    """Find the function body, skipping struct/interface result-type bodies."""

    cursor = offset
    while cursor < len(content):
        char = content[cursor]
        if char in ("(", "["):
            close = _balanced_close(
                content, cursor, char, ")" if char == "(" else "]"
            )
            if close is None:
                return None
            cursor = close + 1
            continue
        if char == "{":
            prefix = content[max(offset, cursor - 64) : cursor].rstrip()
            keyword = re.search(r"([A-Za-z_]\w*)\s*$", prefix)
            if keyword and keyword.group(1) in {"interface", "struct"}:
                close = _balanced_close(content, cursor, "{", "}")
                if close is None:
                    return None
                cursor = close + 1
                continue
            return cursor
        if char == "\n":
            # Go declarations without bodies (for assembly) end here. A multiline
            # result type remains valid only while delimiters are being consumed.
            following = _skip_space(content, cursor)
            if following < len(content) and content[following] == "{":
                return following
        cursor += 1
    return None


def _find_top_level_token(
    content: str,
    offset: int,
    token: str,
    stop_at_newline: bool = False,
) -> int | None:
    """Find a JS/TS token outside (), [], {}, and generic angle brackets."""

    pairs = {"(": ")", "[": "]", "{": "}", "<": ">"}
    stack: list[str] = []
    quote: str | None = None
    escaped = False
    line_comment = False
    block_comment = False
    cursor = offset
    while cursor < len(content):
        char = content[cursor]
        nxt = content[cursor + 1] if cursor + 1 < len(content) else ""
        if line_comment:
            if char == "\n":
                line_comment = False
                if stop_at_newline and not stack:
                    return None
            cursor += 1
            continue
        if block_comment:
            if char == "*" and nxt == "/":
                block_comment = False
                cursor += 2
            else:
                cursor += 1
            continue
        if quote is not None:
            if escaped:
                escaped = False
            elif char == "\\" and quote != "`":
                escaped = True
            elif char == quote:
                quote = None
            cursor += 1
            continue
        if char == "/" and nxt == "/":
            line_comment = True
            cursor += 2
            continue
        if char == "/" and nxt == "*":
            block_comment = True
            cursor += 2
            continue
        if char in ("'", '"', "`"):
            quote = char
            cursor += 1
            continue
        token_matches = not stack and content.startswith(token, cursor)
        if token == "=" and token_matches and nxt in ("=", ">"):
            token_matches = False
        if token_matches:
            return cursor
        if char in pairs:
            stack.append(pairs[char])
        elif stack and char == stack[-1]:
            stack.pop()
        elif char == "\n" and stop_at_newline and not stack:
            return None
        cursor += 1
    return None


def _find_ts_body_open(content: str, offset: int) -> int | None:
    """Find a function/method body after params, including object return types."""

    cursor = _skip_space(content, offset)
    if cursor >= len(content):
        return None
    if content[cursor] != ":":
        return cursor if content[cursor] == "{" else None

    cursor = _skip_space(content, cursor + 1)
    expect_type_atom = True
    while cursor < len(content):
        char = content[cursor]
        if char.isspace():
            cursor += 1
            continue
        if content.startswith("=>", cursor):
            expect_type_atom = True
            cursor += 2
            continue
        if char in ("|", "&", "?", ":"):
            expect_type_atom = True
            cursor += 1
            continue
        if char in ("(", "[", "<"):
            close = _balanced_close(
                content,
                cursor,
                char,
                {"(": ")", "[": "]", "<": ">"}[char],
            )
            if close is None:
                return None
            cursor = close + 1
            expect_type_atom = False
            continue
        if char == "{":
            if expect_type_atom:
                close = _balanced_close(content, cursor, "{", "}")
                if close is None:
                    return None
                cursor = close + 1
                expect_type_atom = False
                continue
            return cursor
        identifier = re.match(r"[A-Za-z_$][\w$]*", content[cursor:])
        if identifier:
            cursor += len(identifier.group(0))
            expect_type_atom = False
            continue
        if char in (",", ";"):
            cursor += 1
            continue
        cursor += 1
    return None


def _block_function(
    content: str,
    declaration_start: int,
    body_open: int | None,
    name: str,
    params: str,
    fn_type: str,
    is_async: bool,
    base_line: int,
) -> dict[str, Any]:
    start = _line_for_offset(content, declaration_start, base_line)
    end = (
        _find_block_end(content, body_open, base_line)
        if body_open is not None
        else start
    )
    return {
        "name": name,
        "start": start,
        "end": max(start, end),
        "size": max(1, end - start + 1),
        "params": _compact_params(params),
        "is_async": is_async,
        "type": fn_type,
    }


def _find_block_end(content: str, start_offset: int, base_line: int = 0) -> int:
    """Return the one-based line where the first balanced {...} block ends.

    The small lexer ignores braces inside strings and comments. It is deliberately
    conservative: if no complete block is found, the enclosing content end is used.
    """

    depth = 0
    saw_open = False
    quote: str | None = None
    escaped = False
    line_comment = False
    block_comment = False
    idx = start_offset
    length = len(content)

    while idx < length:
        ch = content[idx]
        nxt = content[idx + 1] if idx + 1 < length else ""

        if line_comment:
            if ch == "\n":
                line_comment = False
            idx += 1
            continue

        if block_comment:
            if ch == "*" and nxt == "/":
                block_comment = False
                idx += 2
            else:
                idx += 1
            continue

        if quote is not None:
            if escaped:
                escaped = False
            elif ch == "\\" and quote != "`":
                escaped = True
            elif ch == quote:
                quote = None
            idx += 1
            continue

        if ch == "/" and nxt == "/":
            line_comment = True
            idx += 2
            continue
        if ch == "/" and nxt == "*":
            block_comment = True
            idx += 2
            continue
        if ch in ("'", '"', "`"):
            quote = ch
            idx += 1
            continue
        if ch == "{":
            depth += 1
            saw_open = True
        elif ch == "}" and saw_open:
            depth -= 1
            if depth == 0:
                return _line_for_offset(content, idx, base_line)
        idx += 1

    return base_line + content.count("\n") + 1


def _finalize_function(
    content: str,
    match_start: int,
    name: str,
    params: str,
    fn_type: str,
    is_async: bool = False,
    receiver: str = "",
    base_line: int = 0,
) -> dict[str, Any]:
    start = _line_for_offset(content, match_start, base_line)
    end = _find_block_end(content, match_start, base_line)
    return {
        "name": name,
        "start": start,
        "end": max(start, end),
        "size": max(1, end - start + 1),
        "params": _compact_params(params),
        "is_async": is_async,
        "type": fn_type,
        **({"receiver": _compact_params(receiver)} if receiver else {}),
    }


def _dedupe_and_sort(functions: Iterable[dict[str, Any]]) -> list[dict[str, Any]]:
    result: list[dict[str, Any]] = []
    seen: set[tuple[int, str, str]] = set()
    for item in sorted(functions, key=lambda f: (f["start"], f["name"], f["type"])):
        key = (item["start"], item["name"], item["type"])
        if key not in seen:
            seen.add(key)
            result.append(item)
    return result


def _mask_gdscript_noncode(content: str) -> str:
    """Mask GDScript comments and strings while preserving offsets and newlines."""

    masked = list(content)
    offset = 0
    quote: str | None = None
    while offset < len(content):
        if quote is not None:
            if content.startswith(quote, offset):
                for index in range(offset, offset + len(quote)):
                    masked[index] = " "
                offset += len(quote)
                quote = None
                continue
            if content[offset] == "\\":
                masked[offset] = " "
                if offset + 1 < len(content) and content[offset + 1] != "\n":
                    masked[offset + 1] = " "
                    offset += 2
                else:
                    offset += 1
                continue
            if content[offset] != "\n":
                masked[offset] = " "
            offset += 1
            continue

        if content[offset] == "#":
            while offset < len(content) and content[offset] != "\n":
                masked[offset] = " "
                offset += 1
            continue
        triple = content[offset : offset + 3]
        if triple in ("'''", '\"\"\"'):
            quote = triple
            for index in range(offset, offset + 3):
                masked[index] = " "
            offset += 3
            continue
        if content[offset] in ("'", '"'):
            quote = content[offset]
            masked[offset] = " "
            offset += 1
            continue
        offset += 1
    return "".join(masked)


def _indent_width(value: str) -> int:
    return len(value.expandtabs(4))


def _gdscript_block_end(
    masked_lines: list[str],
    body_line_index: int,
    declaration_indent: int,
) -> int:
    """Return the one-based final line of an indentation-delimited block."""

    for next_index in range(body_line_index + 1, len(masked_lines)):
        candidate = masked_lines[next_index]
        if not candidate.strip():
            continue
        candidate_indent = _indent_width(candidate[: len(candidate) - len(candidate.lstrip(" \t"))])
        if candidate_indent <= declaration_indent:
            return max(body_line_index + 1, next_index)
    return len(masked_lines)


class FunctionExtractor:
    """Conservative multi-language signature extractor."""

    @staticmethod
    def extract(
        filepath: str | Path,
        lang: str,
        content: str | None = None,
    ) -> list[dict[str, Any]]:
        if content is None:
            content, _ = read_source(Path(filepath))
        if lang in ("javascript", "typescript"):
            return FunctionExtractor._extract_js(content)
        if lang == "vue":
            return FunctionExtractor._extract_vue(content)
        if lang == "python":
            return FunctionExtractor._extract_python(content)
        if lang == "go":
            return FunctionExtractor._extract_go(content)
        if lang == "gdscript":
            return FunctionExtractor._extract_gdscript(content)
        return FunctionExtractor._extract_generic(content)

    @staticmethod
    def _extract_go(content: str, base_line: int = 0) -> list[dict[str, Any]]:
        functions: list[dict[str, Any]] = []
        for match in re.finditer(r"(?m)^[ \t]*func\b", content):
            cursor = _skip_space(content, match.end())
            receiver = ""
            if cursor < len(content) and content[cursor] == "(":
                receiver_close = _balanced_close(content, cursor, "(", ")")
                if receiver_close is None:
                    continue
                receiver = content[cursor : receiver_close + 1]
                cursor = _skip_space(content, receiver_close + 1)

            name_match = re.match(r"[A-Za-z_]\w*", content[cursor:])
            if not name_match:
                continue
            name = name_match.group(0)
            cursor += len(name)
            cursor = _skip_space(content, cursor)

            if cursor < len(content) and content[cursor] == "[":
                type_close = _balanced_close(content, cursor, "[", "]")
                if type_close is None:
                    continue
                cursor = _skip_space(content, type_close + 1)

            if cursor >= len(content) or content[cursor] != "(":
                continue
            params_open = cursor
            params_close = _balanced_close(content, params_open, "(", ")")
            if params_close is None:
                continue
            params = content[params_open + 1 : params_close]
            body_open = _find_go_body_open(content, params_close + 1)
            start = _line_for_offset(content, match.start(), base_line)
            end = (
                _find_block_end(content, body_open, base_line)
                if body_open is not None
                else start
            )
            functions.append(
                {
                    "name": name,
                    "start": start,
                    "end": max(start, end),
                    "size": max(1, end - start + 1),
                    "params": _compact_params(params),
                    "is_async": False,
                    "type": "method" if receiver else "function",
                    **({"receiver": _compact_params(receiver)} if receiver else {}),
                }
            )
        return _dedupe_and_sort(functions)

    @staticmethod
    def _extract_js(content: str, base_line: int = 0) -> list[dict[str, Any]]:
        functions: list[dict[str, Any]] = []

        function_pattern = re.compile(
            r"(?m)^[ \t]*(?:export[ \t]+)?(?:const|let|var)[ \t]+"
            r"(?P<name>[A-Za-z_$][\w$]*)\b"
        )
        for match in function_pattern.finditer(content):
            assignment = _find_top_level_token(
                content, match.end(), "=", stop_at_newline=True
            )
            if assignment is None:
                continue
            cursor = _skip_space(content, assignment + 1)
            is_async = False
            async_match = re.match(r"async\b", content[cursor:])
            if async_match:
                is_async = True
                cursor = _skip_space(content, cursor + len(async_match.group(0)))
            if cursor < len(content) and content[cursor] == "<":
                generic_close = _balanced_close(content, cursor, "<", ">")
                if generic_close is None:
                    continue
                cursor = _skip_space(content, generic_close + 1)
            if cursor < len(content) and content[cursor] == "(":
                params_close = _balanced_close(content, cursor, "(", ")")
                if params_close is None:
                    continue
                params = content[cursor + 1 : params_close]
                arrow = _find_top_level_token(
                    content, params_close + 1, "=>", stop_at_newline=False
                )
            else:
                parameter = re.match(r"[A-Za-z_$][\w$]*", content[cursor:])
                if not parameter:
                    continue
                params = parameter.group(0)
                arrow = _find_top_level_token(
                    content,
                    cursor + len(params),
                    "=>",
                    stop_at_newline=True,
                )
            if arrow is None:
                continue
            body = _skip_space(content, arrow + 2)
            if body < len(content) and content[body] == "{":
                functions.append(
                    _block_function(
                        content,
                        match.start(),
                        body,
                        match.group("name"),
                        params,
                        "arrow",
                        is_async,
                        base_line,
                    )
                )
            else:
                start = _line_for_offset(content, match.start(), base_line)
                functions.append(
                    {
                        "name": match.group("name"),
                        "start": start,
                        "end": start,
                        "size": 1,
                        "params": _compact_params(params),
                        "is_async": is_async,
                        "type": "arrow",
                    }
                )

        declaration_pattern = re.compile(
            r"(?m)^[ \t]*(?:export[ \t]+)?(?:default[ \t]+)?"
            r"(?P<async>async[ \t]+)?function[ \t]*\*?[ \t]*"
            r"(?P<name>[A-Za-z_$][\w$]*)\b"
        )
        for match in declaration_pattern.finditer(content):
            cursor = _skip_space(content, match.end())
            if cursor < len(content) and content[cursor] == "<":
                generic_close = _balanced_close(content, cursor, "<", ">")
                if generic_close is None:
                    continue
                cursor = _skip_space(content, generic_close + 1)
            if cursor >= len(content) or content[cursor] != "(":
                continue
            params_close = _balanced_close(content, cursor, "(", ")")
            if params_close is None:
                continue
            params = content[cursor + 1 : params_close]
            body = _find_ts_body_open(content, params_close + 1)
            if body is None:
                continue
            functions.append(
                _block_function(
                    content,
                    match.start(),
                    body,
                    match.group("name"),
                    params,
                    "function",
                    bool(match.group("async")),
                    base_line,
                )
            )

        class_pattern = re.compile(
            r"(?m)^[ \t]*(?:export[ \t]+)?(?:default[ \t]+)?"
            r"class[ \t]+(?P<name>[A-Za-z_$][\w$]*)"
        )
        for match in class_pattern.finditer(content):
            functions.append(
                _finalize_function(
                    content,
                    match.start(),
                    match.group("name"),
                    "",
                    "class",
                    base_line=base_line,
                )
            )

        # Class/object concise methods, with balanced generic/parameter scanning.
        method_pattern = re.compile(
            r"(?m)^(?P<indent>[ \t]+)"
            r"(?:(?:public|private|protected|static|readonly|abstract|override|get|set)[ \t]+)*"
            r"(?P<async>async[ \t]+)?"
            r"(?P<name>[A-Za-z_$][\w$]*)\b"
        )
        for match in method_pattern.finditer(content):
            name = match.group("name")
            if name in CONTROL_WORDS or name in {
                "function",
                "class",
                "const",
                "let",
                "var",
            }:
                continue
            cursor = _skip_space(content, match.end())
            if cursor < len(content) and content[cursor] == "<":
                generic_close = _balanced_close(content, cursor, "<", ">")
                if generic_close is None:
                    continue
                cursor = _skip_space(content, generic_close + 1)
            if cursor >= len(content) or content[cursor] != "(":
                continue
            params_close = _balanced_close(content, cursor, "(", ")")
            if params_close is None:
                continue
            body = _find_ts_body_open(content, params_close + 1)
            if body is None:
                continue
            functions.append(
                _block_function(
                    content,
                    match.start(),
                    body,
                    name,
                    content[cursor + 1 : params_close],
                    "method",
                    bool(match.group("async")),
                    base_line,
                )
            )

        return _dedupe_and_sort(functions)

    @staticmethod
    def _extract_vue(content: str) -> list[dict[str, Any]]:
        functions: list[dict[str, Any]] = []
        script_pattern = re.compile(
            r"<script\b(?P<attrs>[^>]*)>(?P<body>.*?)</script\s*>",
            re.I | re.S,
        )
        for match in script_pattern.finditer(content):
            attrs = match.group("attrs") or ""
            if re.search(r"\bsrc\s*=", attrs, re.I):
                continue
            body = match.group("body")
            base_line = content.count("\n", 0, match.start("body"))
            functions.extend(FunctionExtractor._extract_js(body, base_line=base_line))
        return _dedupe_and_sort(functions)

    @staticmethod
    def _extract_python(content: str) -> list[dict[str, Any]]:
        lines = content.splitlines()
        functions: list[dict[str, Any]] = []
        pattern = re.compile(
            r"^(?P<indent>[ \t]*)(?P<async>async[ \t]+)?def[ \t]+"
            r"(?P<name>\w+)[ \t]*\((?P<params>[^)]*)\)"
        )
        class_pattern = re.compile(r"^(?P<indent>[ \t]*)class[ \t]+(?P<name>\w+)")
        starts: list[tuple[int, int, dict[str, Any]]] = []
        for idx, line in enumerate(lines):
            match = pattern.match(line)
            if match:
                indent = len(match.group("indent").expandtabs(4))
                item = {
                    "name": match.group("name"),
                    "start": idx + 1,
                    "params": _compact_params(match.group("params")),
                    "is_async": bool(match.group("async")),
                    "type": "method" if indent else "function",
                }
                starts.append((idx, indent, item))
                continue
            match = class_pattern.match(line)
            if match:
                indent = len(match.group("indent").expandtabs(4))
                item = {
                    "name": match.group("name"),
                    "start": idx + 1,
                    "params": "",
                    "is_async": False,
                    "type": "class",
                }
                starts.append((idx, indent, item))

        for source_idx, indent, item in starts:
            end = len(lines)
            for next_idx in range(source_idx + 1, len(lines)):
                candidate = lines[next_idx]
                if not candidate.strip() or candidate.lstrip().startswith("#"):
                    continue
                candidate_indent = len(candidate) - len(candidate.lstrip(" \t"))
                if candidate_indent <= indent:
                    end = next_idx
                    break
            item["end"] = max(item["start"], end)
            item["size"] = item["end"] - item["start"] + 1
            functions.append(item)
        return _dedupe_and_sort(functions)

    @staticmethod
    def _extract_gdscript(content: str) -> list[dict[str, Any]]:
        """Extract named GDScript methods and class declarations.

        GDScript blocks are indentation-delimited and function signatures may span
        multiple lines. A same-length mask prevents declarations inside comments or
        string literals from being treated as code while preserving source offsets.
        """

        masked = _mask_gdscript_noncode(content)
        masked_lines = masked.splitlines()
        functions: list[dict[str, Any]] = []
        method_pattern = re.compile(
            r"(?m)^(?P<indent>[ \t]*)(?P<static>static[ \t]+)?"
            r"func[ \t]+(?P<name>[A-Za-z_]\w*)[ \t]*\("
        )
        for match in method_pattern.finditer(masked):
            params_open = match.end() - 1
            params_close = _balanced_close(masked, params_open, "(", ")")
            if params_close is None:
                continue
            cursor = params_close + 1
            colon = None
            square_depth = 0
            while cursor < len(masked):
                char = masked[cursor]
                if char == "[":
                    square_depth += 1
                elif char == "]" and square_depth:
                    square_depth -= 1
                elif char == ":" and square_depth == 0:
                    colon = cursor
                    break
                elif char == "\n" and square_depth == 0:
                    following = _skip_space(masked, cursor + 1)
                    if following >= len(masked) or not masked.startswith("->", following):
                        break
                cursor += 1
            if colon is None:
                continue

            declaration_indent = _indent_width(match.group("indent"))
            start = _line_for_offset(masked, match.start())
            body_line_index = _line_for_offset(masked, colon) - 1
            end = _gdscript_block_end(
                masked_lines,
                body_line_index,
                declaration_indent,
            )
            functions.append(
                {
                    "name": match.group("name"),
                    "start": start,
                    "end": max(start, end),
                    "size": max(1, end - start + 1),
                    "params": _compact_params(content[params_open + 1 : params_close]),
                    "is_async": False,
                    "is_static": bool(match.group("static")),
                    "type": "method",
                }
            )

        class_name_pattern = re.compile(
            r"(?m)^(?P<indent>[ \t]*)class_name[ \t]+(?P<name>[A-Za-z_]\w*)\b"
        )
        for match in class_name_pattern.finditer(masked):
            start = _line_for_offset(masked, match.start())
            functions.append(
                {
                    "name": match.group("name"),
                    "start": start,
                    "end": start,
                    "size": 1,
                    "params": "",
                    "is_async": False,
                    "type": "class",
                }
            )

        inner_class_pattern = re.compile(
            r"(?m)^(?P<indent>[ \t]*)class[ \t]+(?P<name>[A-Za-z_]\w*)\b[^\n]*:"
        )
        for match in inner_class_pattern.finditer(masked):
            start = _line_for_offset(masked, match.start())
            body_line_index = _line_for_offset(masked, match.end() - 1) - 1
            end = _gdscript_block_end(
                masked_lines,
                body_line_index,
                _indent_width(match.group("indent")),
            )
            functions.append(
                {
                    "name": match.group("name"),
                    "start": start,
                    "end": max(start, end),
                    "size": max(1, end - start + 1),
                    "params": "",
                    "is_async": False,
                    "type": "class",
                }
            )

        return _dedupe_and_sort(functions)

    @staticmethod
    def _extract_generic(content: str) -> list[dict[str, Any]]:
        functions: list[dict[str, Any]] = []
        pattern = re.compile(
            r"(?m)^[ \t]*(?:(?:public|private|protected|static|virtual|override|async)\s+)*"
            r"(?:\w+[\w<>\[\],\s*:&]*?\s+)?"
            r"(?P<name>\w+)\s*\((?P<params>[^)]*)\)\s*(?:const\s*)?\{"
        )
        class_pattern = re.compile(
            r"(?m)^[ \t]*(?:public\s+|private\s+|protected\s+)?class\s+(?P<name>\w+)"
        )
        for match in pattern.finditer(content):
            name = match.group("name")
            if name in CONTROL_WORDS:
                continue
            functions.append(
                _finalize_function(
                    content,
                    match.start(),
                    name,
                    match.group("params"),
                    "function",
                )
            )
        for match in class_pattern.finditer(content):
            functions.append(
                _finalize_function(
                    content, match.start(), match.group("name"), "", "class"
                )
            )
        return _dedupe_and_sort(functions)


def extract_sections(
    filepath: str | Path, content: str | None = None
) -> list[dict[str, Any]]:
    sections: list[dict[str, Any]] = []
    pattern = re.compile(
        r"^(?://|#)\s*@section:([A-Za-z0-9_-]+)\s*(?:-\s*(.+))?$"
    )
    if content is None:
        content, _ = read_source(Path(filepath))
    for lineno, line in enumerate(content.splitlines(), 1):
        match = pattern.search(line.strip())
        if match:
            sections.append(
                {
                    "name": match.group(1),
                    "description": (match.group(2) or "").strip(),
                    "line": lineno,
                }
            )
    return sections


def _signature(fn: dict[str, Any]) -> str:
    async_mark = "async " if fn.get("is_async") else ""
    static_mark = "static " if fn.get("is_static") else ""
    receiver = f"{fn['receiver']} " if fn.get("receiver") else ""
    return (
        f"`{static_mark}{async_mark}{receiver}{fn['name']}"
        f"({fn.get('params', '')})`"
    )


def _mega_functions(functions: list[dict[str, Any]]) -> list[dict[str, Any]]:
    return [
        function
        for function in functions
        if function["type"] != "class"
        and function.get("size", 0) > MEGA_FUNC_LINE_THRESHOLD
    ]


def _split_sections(
    functions: list[dict[str, Any]], sections: list[dict[str, Any]]
) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    """Separate file-level module anchors from mega-function internal nodes."""
    mega_ranges = [
        (function["start"], function["end"])
        for function in _mega_functions(functions)
    ]
    module_sections: list[dict[str, Any]] = []
    internal_sections: list[dict[str, Any]] = []
    for section in sections:
        starts_next_function = any(
            function["start"] == section["line"] + 1 for function in functions
        )
        if starts_next_function:
            module_sections.append(section)
        elif any(start <= section["line"] <= end for start, end in mega_ranges):
            internal_sections.append(section)
        else:
            module_sections.append(section)
    return module_sections, internal_sections


def _function_module(
    function: dict[str, Any], module_sections: list[dict[str, Any]]
) -> str:
    matching = [
        section for section in module_sections if section["line"] <= function["start"]
    ]
    return matching[-1]["name"] if matching else "（未分组）"


def _module_functions(
    section: dict[str, Any],
    next_section: dict[str, Any] | None,
    functions: list[dict[str, Any]],
) -> list[dict[str, Any]]:
    end_line = next_section["line"] if next_section else None
    return [
        function
        for function in functions
        if function["start"] >= section["line"]
        and (end_line is None or function["start"] < end_line)
    ]


def generate_file_index(
    rel_path: str,
    functions: list[dict[str, Any]],
    sections: list[dict[str, Any]],
    total_lines: int,
    lang: str,
    source_sha256: str = "",
    generated: bool = False,
    generated_reason: str = "",
) -> str:
    out = [
        f"# {normalize_rel_path(rel_path)} 函数索引",
        "",
        (
            f"> code-indexer {GENERATOR_VERSION} | 总行数: {total_lines} | "
            f"函数数: {len(functions)} | 语言: {lang}"
        ),
        f"> Source SHA256: `{source_sha256}`" if source_sha256 else "",
        "> **本文件由 code-indexer 脚本自动生成，严禁手动编辑。**",
        "",
    ]

    if generated:
        out.extend(
            [
                "## 生成代码摘要",
                "",
                (
                    f"> 已识别为生成代码（`{generated_reason}`）。为避免巨大函数表与无效 "
                    "`@section` 阻断，默认仅保留函数计数与来源摘要。"
                ),
                "",
            ]
        )
        return "\n".join(out)

    mega_funcs = _mega_functions(functions)
    module_sections, internal_sections = _split_sections(functions, sections)
    if mega_funcs:
        out.extend(
            [
                (
                    f"**巨型函数警告**: 本文件包含 {len(mega_funcs)} 个超过 "
                    f"{MEGA_FUNC_LINE_THRESHOLD} 行的函数。"
                ),
                "",
            ]
        )

    if module_sections:
        out.extend(
            [
                "## 模块导航 (@section)",
                "",
                (
                    "> AI 定位顺序：先搜索模块锚点，再在该模块的函数范围内搜索具体函数；"
                    "索引不固化行号。"
                ),
                "",
                "| 模块 | 职责 | 函数范围 | 函数数 | 定位锚点 |",
                "|------|------|----------|--------|----------|",
            ]
        )
        for index, section in enumerate(module_sections):
            next_section = (
                module_sections[index + 1]
                if index + 1 < len(module_sections)
                else None
            )
            grouped = _module_functions(section, next_section, functions)
            function_range = (
                f"`{grouped[0]['name']}` → `{grouped[-1]['name']}`"
                if grouped
                else "（无函数）"
            )
            out.append(
                f"| `{section['name']}` | {section['description']} | "
                f"{function_range} | {len(grouped)} | "
                f"`@section:{section['name']}` |"
            )
        out.append("")

    out.extend(
        [
            "## 函数列表",
            "",
            '> 定位方式：先按“模块”搜索 `@section`，再在源文件中搜索函数名。',
            "",
            "| 模块 | 函数名 | 类型 | 签名 | 备注 |",
            "|------|--------|------|------|------|",
        ]
    )
    for function in functions:
        internal = [
            section
            for section in internal_sections
            if function["start"] <= section["line"] <= function["end"]
        ]
        note = ""
        if function in mega_funcs:
            note = (
                "⚠️ 巨型函数，见下方内部节点"
                if internal
                else "⚠️ 巨型函数，暂无内部节点"
            )
        out.append(
            f"| `{_function_module(function, module_sections)}` | "
            f"{function['name']} | {function['type']} | "
            f"{_signature(function)} | {note} |"
        )
    out.append("")

    if mega_funcs:
        out.extend(["## 巨型函数内部节点 (@section 标记)", ""])
        for mega_function in mega_funcs:
            matching = [
                section
                for section in internal_sections
                if mega_function["start"] <= section["line"] <= mega_function["end"]
            ]
            out.extend([f"### {mega_function['name']}", ""])
            if matching:
                out.extend(
                    [
                        "| 节点标记 | 说明 |",
                        "|----------|------|",
                    ]
                )
                for section in matching:
                    out.append(
                        f"| `@section:{section['name']}` | "
                        f"{section['description']} |"
                    )
                out.append("")
            else:
                out.extend(
                    [
                        "> **缺少 @section 标记**：建议补充内部导航节点。",
                        "",
                    ]
                )

    return "\n".join(out)


def _validate_output_location(repo: Path) -> Path:
    rules_dir = repo / ".cursor" / "rules"
    resolved_rules = rules_dir.resolve(strict=False)
    _ensure_within(repo, resolved_rules, "索引父目录")
    auto_index_dir = rules_dir / "auto_index"
    resolved_auto_index = auto_index_dir.resolve(strict=False)
    _ensure_within(resolved_rules, resolved_auto_index, "auto_index")
    if auto_index_dir.exists():
        if not auto_index_dir.is_dir():
            raise ValueError(f"auto_index 不是目录: {auto_index_dir}")
        lexical = os.path.normcase(os.path.abspath(auto_index_dir))
        resolved = os.path.normcase(str(resolved_auto_index))
        if lexical != resolved:
            raise ValueError("auto_index 不得是 symlink/junction 重定向目录")
    return auto_index_dir


def _validate_scan_roots(
    repo: Path, src_dirs: list[str] | None
) -> tuple[list[Path], list[str]]:
    requested = src_dirs or ["."]
    roots: list[Path] = []
    root_labels: list[str] = []
    seen: set[str] = set()
    for item in requested:
        lexical = repo / item
        if not lexical.exists():
            raise FileNotFoundError(f"源码目录不存在: {lexical}")
        resolved = _resolved_existing(lexical, repo, f"源码目录 {item}")
        if not resolved.is_dir():
            raise ValueError(f"--src-dirs 仅接受目录: {lexical}")
        key = os.path.normcase(str(resolved))
        if key in seen:
            continue
        seen.add(key)
        roots.append(resolved)
        relative = normalize_rel_path(resolved.relative_to(repo))
        root_labels.append(relative if relative != "." else ".")
    return roots, root_labels


def _iter_source_files(repo: Path, roots: list[Path]) -> list[Path]:
    collected: dict[str, Path] = {}
    for scan_root in roots:
        root_source_count = 0
        for root, dirs, files in os.walk(scan_root, followlinks=False):
            current = _resolved_existing(Path(root), repo, "扫描目录")
            safe_dirs: list[str] = []
            for directory in sorted(dirs):
                if directory.casefold() in SKIP_DIRS:
                    continue
                candidate_dir = Path(root) / directory
                resolved_dir = _resolved_existing(candidate_dir, repo, "扫描子目录")
                _ensure_within(repo, resolved_dir, "扫描子目录")
                safe_dirs.append(directory)
            dirs[:] = safe_dirs
            for filename in sorted(files):
                candidate = current / filename
                if candidate.suffix.lower() not in LANG_MAP:
                    continue
                resolved = _resolved_existing(candidate, repo, "源码文件")
                if not resolved.is_file():
                    raise ValueError(f"扫描候选不是普通文件: {candidate}")
                key = os.path.normcase(str(resolved))
                collected[key] = resolved
                root_source_count += 1
        if root_source_count == 0:
            label = normalize_rel_path(scan_root.relative_to(repo))
            raise ValueError(
                "显式扫描根内没有任何受支持源码；"
                f"已拒绝空根基线更新: {label or '.'}"
            )
    files = sorted(
        collected.values(),
        key=lambda item: normalize_rel_path(item.relative_to(repo)),
    )
    if not files:
        raise ValueError("扫描根内没有任何受支持源码；已拒绝空基线更新")
    return files


def _resolve_target(repo: Path, target_file: str) -> Path:
    lexical = repo / target_file
    if not lexical.exists():
        raise FileNotFoundError(f"文件不存在: {lexical}")
    target = _resolved_existing(lexical, repo, "--file")
    if not target.is_file():
        raise ValueError(f"--file 不是普通文件: {target}")
    if target.suffix.lower() not in LANG_MAP:
        raise ValueError(f"不支持的文件类型: {target.suffix}")
    return target


def _record_for_file(
    repo: Path,
    filepath: Path,
    line_threshold: int,
    func_threshold: int,
    force: bool,
) -> tuple[str, dict[str, Any], str | None]:
    rel_path = normalize_rel_path(filepath.relative_to(repo))
    content, sha256 = read_source(filepath)
    total_lines = len(content.splitlines())
    lang = LANG_MAP.get(filepath.suffix.lower(), "unknown")
    functions = FunctionExtractor.extract(filepath, lang, content=content)
    generated, generated_reason = is_generated_file(rel_path, content)
    sections = [] if generated else extract_sections(filepath, content=content)
    is_large = total_lines > line_threshold or len(functions) > func_threshold

    common = {
        "file": rel_path,
        "lines": total_lines,
        "funcs": len(functions),
        "source_sha256": sha256,
        "language": lang,
        "generated": generated,
        **({"generated_reason": generated_reason} if generated else {}),
    }
    if not is_large and not force:
        return (
            "skipped",
            {
                **common,
                "reason": (
                    f"未达阈值 (行数={total_lines}<={line_threshold}, "
                    f"函数数={len(functions)}<={func_threshold})"
                ),
            },
            None,
        )

    index_name = safe_index_name(rel_path)
    mega_count = 0 if generated else len(_mega_functions(functions))
    module_sections, _ = _split_sections(functions, sections)
    record = {
        **common,
        "sections": len(sections),
        "module_sections": len(module_sections),
        "mega_funcs": mega_count,
        "index_path": f".cursor/rules/auto_index/{index_name}",
    }
    artifact = generate_file_index(
        rel_path,
        functions,
        sections,
        total_lines,
        lang,
        source_sha256=sha256,
        generated=generated,
        generated_reason=generated_reason,
    )
    record["index_sha256"] = text_sha256(artifact)
    return "indexed", record, artifact


def _empty_results() -> dict[str, Any]:
    return {"indexed": [], "skipped": [], "warnings": []}


def _warning_for_record(record: dict[str, Any]) -> dict[str, Any] | None:
    if (
        not record.get("generated")
        and record["lines"] > WARN_NO_SECTION_THRESHOLD
        and record.get("module_sections", 0) == 0
    ):
        return {
            "file": record["file"],
            "lines": record["lines"],
            "message": (
                f"文件超过 {WARN_NO_SECTION_THRESHOLD} 行但没有任何 "
                "模块级 @section 标记，AI 无法先按职责定位函数。"
            ),
        }
    return None


def _assert_unique_records(results: dict[str, Any]) -> None:
    files: dict[str, str] = {}
    index_paths: dict[str, str] = {}
    for category in ("indexed", "skipped"):
        for record in results.get(category, []):
            file_name = record.get("file")
            if not isinstance(file_name, str) or not file_name:
                raise ValueError("索引记录缺少 file")
            file_key = file_name.casefold()
            if file_key in files:
                raise ValueError(f"源码记录碰撞: {files[file_key]} / {file_name}")
            files[file_key] = file_name
            if category != "indexed":
                continue
            index_path = record.get("index_path")
            if not isinstance(index_path, str):
                raise ValueError(f"索引记录缺少 index_path: {file_name}")
            key = normalize_rel_path(index_path).casefold()
            if key in index_paths:
                raise ValueError(
                    f"索引文件名碰撞: {index_paths[key]} / {file_name} -> {index_path}"
                )
            index_paths[key] = file_name


def _load_full_meta(
    path: Path,
    repo: Path,
    auto_index_dir: Path,
    verify_artifacts: bool,
) -> dict[str, Any]:
    if not path.exists():
        raise FileNotFoundError(
            f"单文件模式要求先建立 v{GENERATOR_VERSION} 完整基线: _meta.json 缺失"
        )
    resolved_meta = _resolved_existing(path, repo, "_meta.json")
    _ensure_within(
        auto_index_dir.resolve(strict=True), resolved_meta, "_meta.json"
    )
    try:
        loaded = json.loads(path.read_text(encoding="utf-8"))
    except json.JSONDecodeError as exc:
        raise ValueError(f"_meta.json 已损坏: {exc}") from exc
    if not isinstance(loaded, dict):
        raise ValueError("_meta.json 顶层必须是对象")
    if loaded.get("schema_version") != META_SCHEMA_VERSION:
        raise ValueError("_meta.json schema 不兼容，必须先全量重建")
    if loaded.get("schema") not in ACCEPTED_META_SCHEMA_IDS:
        raise ValueError("_meta.json lifecycle schema 不兼容")
    if loaded.get("root") != ".":
        raise ValueError("_meta.json root 必须为 .")
    if loaded.get("index_root") != ".cursor/rules/auto_index":
        raise ValueError("_meta.json index_root 不兼容")
    generator = loaded.get("generator")
    if not isinstance(generator, dict) or (
        generator.get("name") != GENERATOR_NAME
        or generator.get("version") != GENERATOR_VERSION
    ):
        raise ValueError("_meta.json 生成器版本不兼容，必须先全量重建")
    scan = loaded.get("scan")
    if not isinstance(scan, dict) or scan.get("coverage_mode") != "full":
        raise ValueError("单文件模式仅接受 coverage_mode=full 的完整基线")
    roots = scan.get("roots")
    policy = scan.get("policy")
    if not isinstance(roots, list) or not roots or not all(
        isinstance(item, str) and item for item in roots
    ):
        raise ValueError("_meta.json 缺少完整 scan roots")
    if not isinstance(policy, dict) or not all(
        key in policy for key in ("threshold_lines", "threshold_funcs", "force")
    ):
        raise ValueError("_meta.json 缺少扫描 policy，必须先全量重建")
    if (
        not isinstance(policy["threshold_lines"], int)
        or policy["threshold_lines"] < 0
        or not isinstance(policy["threshold_funcs"], int)
        or policy["threshold_funcs"] < 0
        or not isinstance(policy["force"], bool)
    ):
        raise ValueError("_meta.json 扫描 policy 类型无效")
    for key in ("indexed", "skipped", "warnings"):
        if not isinstance(loaded.get(key), list):
            raise ValueError(f"_meta.json 字段不是列表: {key}")
    _assert_unique_records(loaded)
    for item in loaded["indexed"] + loaded["skipped"]:
        relative = Path(item["file"])
        if relative.is_absolute() or ".." in relative.parts:
            raise ValueError(f"_meta.json 源码路径越界: {item['file']}")
        if not isinstance(item.get("source_sha256"), str) or not re.fullmatch(
            r"[0-9a-f]{64}", item["source_sha256"]
        ):
            raise ValueError(f"_meta.json Source SHA256 无效: {item['file']}")
    for item in loaded["indexed"]:
        expected = (
            f".cursor/rules/auto_index/{safe_index_name(item['file'])}"
        )
        if normalize_rel_path(item["index_path"]) != expected:
            raise ValueError(
                f"_meta.json index_path 不兼容: {item['file']}"
            )
        if not isinstance(item.get("index_sha256"), str) or not re.fullmatch(
            r"[0-9a-f]{64}", item["index_sha256"]
        ):
            raise ValueError(f"_meta.json index SHA256 无效: {item['file']}")
    if not isinstance(loaded.get("root_index_sha256"), str) or not re.fullmatch(
        r"[0-9a-f]{64}", loaded["root_index_sha256"]
    ):
        raise ValueError("_meta.json root_index_sha256 无效")
    expected_count = len(loaded["indexed"]) + len(loaded["skipped"])
    if scan.get("source_count") != expected_count:
        raise ValueError("_meta.json source_count 不一致")
    if scan.get("source_manifest_sha256") != _manifest_hash(loaded):
        raise ValueError("_meta.json source manifest SHA256 不一致")
    if verify_artifacts:
        allowed_root = auto_index_dir.resolve(strict=True)
        for item in loaded["indexed"]:
            name = Path(item["index_path"]).name
            artifact = _safe_read(
                auto_index_dir / name, repo, allowed_root
            )
            if artifact is None or text_sha256(artifact) != item["index_sha256"]:
                raise ValueError(f"完整基线索引 hash 不一致: {name}")
        root_index = _safe_read(
            auto_index_dir / "INDEX.md", repo, allowed_root
        )
        if (
            root_index is None
            or text_sha256(root_index) != loaded["root_index_sha256"]
        ):
            raise ValueError("完整基线 INDEX.md hash 不一致")
    return loaded


def _merge_single_file(
    existing: dict[str, Any],
    partial: dict[str, Any],
    target_rel: str,
) -> dict[str, Any]:
    result = {
        **existing,
        "indexed": [
            item for item in existing.get("indexed", []) if item.get("file") != target_rel
        ],
        "skipped": [
            item for item in existing.get("skipped", []) if item.get("file") != target_rel
        ],
        "warnings": [
            item for item in existing.get("warnings", []) if item.get("file") != target_rel
        ],
    }
    for key in ("indexed", "skipped", "warnings"):
        result[key].extend(partial.get(key, []))
    return result


def _manifest_hash(results: dict[str, Any]) -> str:
    records = results.get("indexed", []) + results.get("skipped", [])
    payload = "\n".join(
        f"{item['file']}\0{item.get('source_sha256', '')}"
        for item in sorted(records, key=lambda record: record["file"])
    )
    return hashlib.sha256(payload.encode("utf-8")).hexdigest()


def _finalize_meta(
    results: dict[str, Any],
    scan_roots: list[str],
    coverage_mode: str,
    policy: dict[str, Any],
) -> dict[str, Any]:
    normalized_roots = [normalize_rel_path(root) for root in scan_roots]
    ordered = {
        "schema": META_SCHEMA_ID,
        "schema_version": META_SCHEMA_VERSION,
        "root": ".",
        "index_root": ".cursor/rules/auto_index",
        "generator": {
            "name": GENERATOR_NAME,
            "version": GENERATOR_VERSION,
        },
        "scan": {
            "roots": normalized_roots,
            "coverage_mode": coverage_mode,
            "policy": {
                "threshold_lines": int(policy["threshold_lines"]),
                "threshold_funcs": int(policy["threshold_funcs"]),
                "force": bool(policy["force"]),
            },
            "source_count": len(results.get("indexed", []))
            + len(results.get("skipped", [])),
            "source_manifest_sha256": _manifest_hash(results),
        },
        "indexed": sorted(results.get("indexed", []), key=lambda item: item["file"]),
        "skipped": sorted(results.get("skipped", []), key=lambda item: item["file"]),
        "warnings": sorted(results.get("warnings", []), key=lambda item: item["file"]),
    }
    return ordered


def generate_summary_index(results: dict[str, Any], repo: Path | None = None) -> str:
    scan = results.get("scan", {})
    out = [
        "# 自动函数索引汇总 (Auto Index)",
        "",
        f"> code-indexer {GENERATOR_VERSION} | 扫描根: {', '.join(scan.get('roots', ['.']))}",
        f"> Source manifest SHA256: `{scan.get('source_manifest_sha256', '')}`",
        "> **本文件由脚本自动生成，严禁手动编辑。**",
        "",
    ]
    indexed = results.get("indexed", [])
    if indexed:
        out.extend(
            [
                f"## 已索引文件 ({len(indexed)} 个)",
                "",
                "| 文件 | 总行数 | 函数数 | 模块数 | 巨型函数 | @section | 来源 | 索引文件 |",
                "|------|--------|--------|--------|----------|----------|------|----------|",
            ]
        )
        for item in sorted(indexed, key=lambda value: (-value["lines"], value["file"])):
            source_kind = "生成代码" if item.get("generated") else "手写代码"
            index_name = Path(item["index_path"]).name
            out.append(
                f"| `{item['file']}` | {item['lines']} | {item['funcs']} | "
                f"{item.get('module_sections', 0)} | {item.get('mega_funcs', 0)} | "
                f"{item.get('sections', 0)} | "
                f"{source_kind} | [{index_name}]({index_name}) |"
            )
        out.append("")

    warnings = results.get("warnings", [])
    if warnings:
        out.extend([f"## 警告 ({len(warnings)} 个)", ""])
        for warning in warnings:
            out.append(
                f"- **`{warning['file']}`** ({warning['lines']}行): "
                f"{warning['message']}"
            )
        out.append("")

    skipped = results.get("skipped", [])
    if skipped:
        out.extend(
            [
                f"## 未索引文件 ({len(skipped)} 个)",
                "",
                (
                    "未达阈值文件不展开为长表，完整文件、行数、函数数和 Source SHA256 "
                    "保存在 `_meta.json`；可用 `--force` 强制生成。"
                ),
                "",
            ]
        )
    return "\n".join(out)


def _json_text(value: dict[str, Any]) -> str:
    return json.dumps(value, ensure_ascii=False, indent=2) + "\n"


def _safe_read(path: Path, repo: Path, allowed_root: Path) -> str | None:
    if not path.exists():
        return None
    resolved = _resolved_existing(path, repo, f"生成物 {path.name}")
    _ensure_within(allowed_root, resolved, f"生成物 {path.name}")
    if not resolved.is_file():
        raise ValueError(f"生成物不是普通文件: {path}")
    return resolved.read_text(encoding="utf-8", errors="replace")


def _existing_artifact_paths(
    auto_index_dir: Path, repo: Path
) -> set[str]:
    if not auto_index_dir.exists():
        return set()
    allowed_root = auto_index_dir.resolve(strict=True)
    names: set[str] = set()
    for path in auto_index_dir.iterdir():
        resolved = _resolved_existing(path, repo, "auto_index 生成物")
        _ensure_within(allowed_root, resolved, "auto_index 生成物")
        if not resolved.is_file():
            raise ValueError(f"auto_index 不允许子目录或特殊文件: {path}")
        names.add(path.name)
    return names


def _compare_artifact(
    path: Path, expected: str, repo: Path, allowed_root: Path
) -> bool:
    actual = _safe_read(path, repo, allowed_root)
    return actual == expected if actual is not None else False


def _compare_meta(
    path: Path, expected_meta: dict[str, Any], repo: Path, allowed_root: Path
) -> bool:
    """An existing ledger that differs only by a legacy schema id is current."""
    actual = _safe_read(path, repo, allowed_root)
    if actual is None:
        return False
    return any(
        actual == _json_text({**expected_meta, "schema": schema_id})
        for schema_id in ACCEPTED_META_SCHEMA_IDS
    )


def _assert_artifact_names(desired: dict[str, str]) -> None:
    folded: dict[str, str] = {}
    for name in desired:
        if Path(name).name != name or name in ("", ".", ".."):
            raise ValueError(f"非法生成物文件名: {name}")
        key = name.casefold()
        if key in folded:
            raise ValueError(f"生成物文件名碰撞: {folded[key]} / {name}")
        folded[key] = name


def _diagnose_orphan_transactions(rules_dir: Path) -> None:
    if not rules_dir.exists():
        return
    orphans = sorted(
        path.name
        for path in rules_dir.iterdir()
        if path.name.startswith(".auto_index.stage-")
        or path.name.startswith(".auto_index.backup-")
    )
    if orphans:
        raise ValueError(
            "检测到未决索引事务目录，拒绝自动删除或覆盖；请人工核验恢复: "
            + ", ".join(orphans)
        )


def _verify_sources_unchanged(
    repo: Path, expected_meta: dict[str, Any]
) -> None:
    roots, labels = _validate_scan_roots(
        repo, list(expected_meta["scan"]["roots"])
    )
    if labels != list(expected_meta["scan"]["roots"]):
        raise ValueError("swap 前 scan roots realpath 发生变化")
    files = _iter_source_files(repo, roots)
    actual: dict[str, str] = {}
    for filepath in files:
        relative = normalize_rel_path(filepath.relative_to(repo))
        actual[relative] = source_sha256_bytes(filepath.read_bytes())
    expected = {
        item["file"]: item["source_sha256"]
        for item in expected_meta.get("indexed", [])
        + expected_meta.get("skipped", [])
    }
    if actual != expected:
        changed = sorted(
            file_name
            for file_name in set(actual) | set(expected)
            if actual.get(file_name) != expected.get(file_name)
        )
        raise ValueError(
            "prepare→apply source drift，已拒绝 swap: "
            + ", ".join(changed[:20])
        )
    manifest_payload = "\n".join(
        f"{file_name}\0{actual[file_name]}" for file_name in sorted(actual)
    )
    actual_manifest = hashlib.sha256(
        manifest_payload.encode("utf-8")
    ).hexdigest()
    if actual_manifest != expected_meta["scan"]["source_manifest_sha256"]:
        raise ValueError("prepare→apply source manifest drift，已拒绝 swap")


def _restore_windows_acl_inheritance(directory: Path) -> None:
    """Keep a staged directory readable after a Windows directory swap."""

    if os.name != "nt":
        return
    completed = subprocess.run(
        [
            "icacls.exe",
            os.fspath(directory),
            "/inheritance:e",
            "/T",
            "/C",
            "/Q",
        ],
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        check=False,
    )
    if completed.returncode != 0:
        detail = (completed.stderr or completed.stdout).decode(
            errors="replace"
        ).strip()
        raise OSError(
            "Windows auto_index ACL inheritance restore failed"
            + (f": {detail}" if detail else "")
        )


def _transactional_apply(
    repo: Path,
    auto_index_dir: Path,
    desired: dict[str, str],
    expected_meta: dict[str, Any],
) -> None:
    """Stage a complete set, recheck sources, then swap under an exclusive lock."""

    _assert_artifact_names(desired)
    rules_dir = auto_index_dir.parent
    rules_dir.mkdir(parents=True, exist_ok=True)
    _ensure_within(repo, rules_dir.resolve(strict=True), "索引父目录")
    _diagnose_orphan_transactions(rules_dir)
    lock_path = rules_dir / ".auto_index.lock"
    lock_fd: int | None = None
    owns_lock = False
    stage_dir: Path | None = None
    backup_dir: Path | None = None
    main_error: BaseException | None = None
    main_traceback = None
    cleanup_errors: list[str] = []

    try:
        try:
            lock_fd = os.open(
                lock_path,
                os.O_CREAT | os.O_EXCL | os.O_WRONLY,
                0o600,
            )
            owns_lock = True
        except FileExistsError as exc:
            raise ValueError("检测到并发索引事务锁；拒绝混合写入") from exc
        os.write(lock_fd, f"{os.getpid()}\n".encode("ascii"))
        stage_dir = Path(
            tempfile.mkdtemp(prefix=".auto_index.stage-", dir=rules_dir)
        )
        for name, content in sorted(desired.items()):
            (stage_dir / name).write_text(
                content, encoding="utf-8", newline="\n"
            )

        _restore_windows_acl_inheritance(stage_dir)

        # This is intentionally inside the lock and immediately before the
        # directory swap. Any source-set or byte drift aborts with live intact.
        _verify_sources_unchanged(repo, expected_meta)

        backup_dir = rules_dir / f".auto_index.backup-{uuid.uuid4().hex}"
        if auto_index_dir.exists():
            os.replace(auto_index_dir, backup_dir)
        os.replace(stage_dir, auto_index_dir)
        stage_dir = None
    except BaseException as exc:
        main_error = exc
        main_traceback = exc.__traceback__
    finally:
        if backup_dir is not None and backup_dir.exists() and not auto_index_dir.exists():
            try:
                os.replace(backup_dir, auto_index_dir)
                backup_dir = None
            except BaseException as exc:
                cleanup_errors.append(f"rollback 失败: {exc}")
        if stage_dir is not None and stage_dir.exists():
            try:
                shutil.rmtree(stage_dir)
                stage_dir = None
            except BaseException as exc:
                cleanup_errors.append(
                    f"stage 清理失败，已保留供人工核验 {stage_dir.name}: {exc}"
                )
        if backup_dir is not None and backup_dir.exists():
            try:
                shutil.rmtree(backup_dir)
                backup_dir = None
            except BaseException as exc:
                cleanup_errors.append(
                    f"backup 清理失败，已保留供人工核验 {backup_dir.name}: {exc}"
                )
        if lock_fd is not None:
            try:
                os.close(lock_fd)
            except BaseException as exc:
                cleanup_errors.append(f"事务锁 fd 关闭失败: {exc}")
        if owns_lock:
            try:
                lock_path.unlink(missing_ok=True)
            except BaseException as exc:
                cleanup_errors.append(f"事务锁文件删除失败: {exc}")

    if main_error is not None:
        for detail in cleanup_errors:
            try:
                main_error.add_note(detail)
            except AttributeError:
                pass
        raise main_error.with_traceback(main_traceback)
    if cleanup_errors:
        raise RuntimeError(
            "索引 swap 已完成，但事务清理失败；下次运行将 fail closed: "
            + " | ".join(cleanup_errors)
        )


def _scan_files(
    repo: Path,
    files: list[Path],
    policy: dict[str, Any],
) -> tuple[dict[str, Any], dict[str, str]]:
    results = _empty_results()
    artifact_pairs: list[tuple[str, str]] = []
    for filepath in files:
        category, record, artifact = _record_for_file(
            repo,
            filepath,
            int(policy["threshold_lines"]),
            int(policy["threshold_funcs"]),
            bool(policy["force"]),
        )
        results[category].append(record)
        if category == "indexed":
            warning = _warning_for_record(record)
            if warning:
                results["warnings"].append(warning)
            artifact_pairs.append(
                (Path(record["index_path"]).name, artifact or "")
            )
    _assert_unique_records(results)
    artifacts: dict[str, str] = {}
    for name, content in artifact_pairs:
        key = name.casefold()
        if any(existing.casefold() == key for existing in artifacts):
            raise ValueError(f"索引生成物文件名碰撞: {name}")
        artifacts[name] = content
    return results, artifacts


def _read_baseline_artifacts(
    repo: Path,
    auto_index_dir: Path,
    meta: dict[str, Any],
) -> dict[str, str]:
    if not auto_index_dir.exists():
        raise FileNotFoundError("完整基线声明存在，但 auto_index 目录缺失")
    allowed_root = auto_index_dir.resolve(strict=True)
    artifacts: dict[str, str] = {}
    for item in meta["indexed"]:
        name = Path(item["index_path"]).name
        content = _safe_read(auto_index_dir / name, repo, allowed_root)
        if content is None:
            raise FileNotFoundError(f"完整基线生成物缺失: {name}")
        artifacts[name] = content
    if _safe_read(auto_index_dir / "INDEX.md", repo, allowed_root) is None:
        raise FileNotFoundError("完整基线 INDEX.md 缺失")
    return artifacts


def _record_map(meta: dict[str, Any]) -> dict[str, tuple[str, str]]:
    mapped: dict[str, tuple[str, str]] = {}
    for category in ("indexed", "skipped"):
        for item in meta.get(category, []):
            mapped[item["file"]] = (category, item["source_sha256"])
    return mapped


def _non_target_record_drift(
    existing: dict[str, Any],
    expected: dict[str, Any],
    target_rel: str,
) -> list[str]:
    before = _record_map(existing)
    after = _record_map(expected)
    drift: list[str] = []
    for file_name in sorted(set(before) | set(after)):
        if file_name == target_rel:
            continue
        if before.get(file_name) != after.get(file_name):
            drift.append(file_name)
    return drift


def scan_repo(
    repo_path: str | Path,
    line_threshold: int,
    func_threshold: int,
    target_file: str | None = None,
    force: bool = False,
    src_dirs: list[str] | None = None,
    check: bool = False,
) -> dict[str, Any]:
    lexical_repo = Path(repo_path)
    if not lexical_repo.exists():
        raise FileNotFoundError(f"仓库目录不存在: {lexical_repo}")
    repo = lexical_repo.resolve(strict=True)
    if not repo.is_dir():
        raise ValueError(f"仓库路径不是目录: {repo}")
    if target_file and src_dirs:
        raise ValueError("--file 与 --src-dirs 不能同时使用")
    auto_index_dir = _validate_output_location(repo)
    _diagnose_orphan_transactions(auto_index_dir.parent)
    meta_path = auto_index_dir / "_meta.json"
    policy = {
        "threshold_lines": line_threshold,
        "threshold_funcs": func_threshold,
        "force": force,
    }

    if target_file:
        target = _resolve_target(repo, target_file)
        existing_meta = _load_full_meta(
            meta_path, repo, auto_index_dir, verify_artifacts=not check
        )
        baseline_policy = dict(existing_meta["scan"]["policy"])
        roots, scan_roots = _validate_scan_roots(
            repo, list(existing_meta["scan"]["roots"])
        )
        target_key = os.path.normcase(str(target))
        if not any(
            target_key.startswith(os.path.normcase(str(root)) + os.sep)
            or target_key == os.path.normcase(str(root))
            for root in roots
        ):
            raise ValueError("--file 不属于完整基线 scan roots")
        files = _iter_source_files(repo, roots)
        merged, artifacts = _scan_files(repo, files, baseline_policy)
        policy = baseline_policy
    else:
        roots, scan_roots = _validate_scan_roots(repo, src_dirs)
        files = _iter_source_files(repo, roots)
        merged, artifacts = _scan_files(repo, files, policy)

    final_meta = _finalize_meta(
        merged, scan_roots, "full", policy
    )
    _assert_unique_records(final_meta)
    summary = generate_summary_index(final_meta, repo)
    final_meta["root_index_sha256"] = text_sha256(summary)
    desired = {
        **artifacts,
        "INDEX.md": summary,
        "_meta.json": _json_text(final_meta),
    }
    _assert_artifact_names(desired)
    existing_names = _existing_artifact_paths(auto_index_dir, repo)
    allowed_root = auto_index_dir.resolve(strict=False)

    drift: list[str] = []
    for name, content in desired.items():
        if name == "_meta.json":
            current = _compare_meta(
                auto_index_dir / name, final_meta, repo, allowed_root
            )
        else:
            current = _compare_artifact(
                auto_index_dir / name, content, repo, allowed_root
            )
        if not current:
            drift.append(name)
    drift.extend(sorted(existing_names - set(desired)))

    if target_file and not check:
        target_rel = normalize_rel_path(target.relative_to(repo))
        record_drift = _non_target_record_drift(
            existing_meta, final_meta, target_rel
        )
        allowed_artifacts = {
            safe_index_name(target_rel),
            "INDEX.md",
            "_meta.json",
        }
        artifact_drift = [
            name for name in sorted(set(drift)) if name not in allowed_artifacts
        ]
        if record_drift or artifact_drift:
            details = ", ".join(record_drift + artifact_drift)
            raise ValueError(
                "--file 检测到非目标完整基线漂移；请先运行 full rebuild/check: "
                + details
            )

    if check:
        final_meta["check"] = {
            "status": "drift" if drift else "current",
            "drift": sorted(set(drift)),
        }
        return final_meta

    if drift:
        _transactional_apply(
            repo, auto_index_dir, desired, final_meta
        )
    final_meta["check"] = {
        "status": "updated",
        "drift": sorted(set(drift)),
    }
    return final_meta


def _build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description="代码级精准索引生成器：生成函数索引和 @section 映射"
    )
    parser.add_argument("repo", help="仓库本地路径")
    parser.add_argument(
        "--threshold-lines",
        type=int,
        default=DEFAULT_LINE_THRESHOLD,
        help=f"大文件行数阈值 (默认: {DEFAULT_LINE_THRESHOLD})",
    )
    parser.add_argument(
        "--threshold-funcs",
        type=int,
        default=DEFAULT_FUNC_THRESHOLD,
        help=f"大文件函数数阈值 (默认: {DEFAULT_FUNC_THRESHOLD})",
    )
    parser.add_argument(
        "--file",
        dest="target_file",
        default=None,
        help="仅更新指定文件的索引 (相对于仓库根目录)",
    )
    parser.add_argument(
        "--force",
        action="store_true",
        help="强制为所有文件生成索引（忽略阈值）",
    )
    parser.add_argument(
        "--src-dirs",
        nargs="+",
        default=None,
        help="限定扫描源码目录，如 src lib；不指定则扫描全仓库",
    )
    read_only = parser.add_mutually_exclusive_group()
    read_only.add_argument(
        "--check",
        action="store_true",
        help="只读检查索引漂移；当前返回 0，漂移返回 2",
    )
    read_only.add_argument(
        "--dry-run",
        action="store_true",
        help="--check 的兼容别名",
    )
    return parser


def main(argv: list[str] | None = None) -> int:
    parser = _build_parser()
    args = parser.parse_args(argv)
    check = args.check or args.dry_run
    mode = "只读检查" if check else "更新"
    print(f"code-indexer {GENERATOR_VERSION}: {mode} {args.repo}")
    if args.target_file:
        print(f"  单文件: {args.target_file}")
    if args.src_dirs:
        print(f"  扫描根: {', '.join(args.src_dirs)}")

    try:
        results = scan_repo(
            args.repo,
            args.threshold_lines,
            args.threshold_funcs,
            args.target_file,
            args.force,
            args.src_dirs,
            check=check,
        )
    except (FileNotFoundError, ValueError) as exc:
        print(f"错误: {exc}", file=sys.stderr)
        return 1

    print("=== 扫描完成 ===")
    print(f"已索引: {len(results['indexed'])} 个文件")
    print(f"已跳过: {len(results['skipped'])} 个文件")
    print(f"警告:   {len(results['warnings'])} 个")
    state = results.get("check", {})
    if check:
        drift = state.get("drift", [])
        if drift:
            print("检测到索引漂移:")
            for item in drift:
                print(f"  - {item}")
            return 2
        print("索引与源码同步。")
    else:
        print(f"已更新 {len(state.get('drift', []))} 个漂移生成物。")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
