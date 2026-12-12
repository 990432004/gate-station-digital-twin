#!/usr/bin/env python3
"""Maintain a project's Markdown document register and its navigation indexes."""

import argparse
from collections import defaultdict
from dataclasses import dataclass
from datetime import date, datetime, timedelta, timezone
from html import escape
import os
from pathlib import Path
import re
import sys
from tempfile import NamedTemporaryFile
from urllib.parse import quote, unquote


DOCS = Path("01-文档")
DESIGN = DOCS / "01-设计文档"
REGISTER = DOCS / "文档总台账.md"
REFERENCES = Path("00-参考资料")
LOGS = Path("04-日志")
START, END = "<!-- docs:begin -->", "<!-- docs:end -->"
COLUMNS = ["编号", "文档", "分类", "功能模块", "维护人", "状态", "适用版本", "登记或更新日期", "关联迭代"]
FORMATS = set(".md .markdown .txt .rst .pdf .doc .docx .docm .xls .xlsx .xlsm .ppt .pptx .rtf .odt .ods .odp .pages .key .numbers".split())
BUILD_DIRS = {"node_modules", "dist", "build", "target", "Library", "Temp", "Intermediate", "venv", "vendor", "__pycache__"}
ITERATION = re.compile(r"^(I\d{3,})-(\d{4}-\d{2}-\d{2})-(.+)\.md$")


@dataclass
class Record:
    number: int
    module: str
    owner: str
    status: str
    version: str
    changed: str
    iteration: str


def inventory():
    files = set()
    for base, dirs, names in os.walk("."):
        folder = Path(base)
        in_code = folder.parts[:1] == ("02-代码",)
        dirs[:] = [d for d in dirs if not d.startswith(".") and not (folder / d).is_symlink()
                   and not (in_code and d in BUILD_DIRS)]
        packages = {d for d in dirs if Path(d).suffix.lower() in {".pages", ".numbers", ".key"}}
        files.update(folder / d for d in packages)
        dirs[:] = [d for d in dirs if d not in packages]
        files.update(folder / n for n in names if not n.startswith((".", "~$")) and not (folder / n).is_symlink())
    return files


def heading(path):
    if path.suffix.lower() in {".md", ".markdown"}:
        with path.open(encoding="utf-8-sig") as source:
            for line in source:
                if line.startswith("# "):
                    return line[2:].strip()
    return path.stem


def link(index, path, title):
    relative = os.path.relpath(path, index.parent).replace(os.sep, "/")
    url = "".join(quote(c, safe="/") if c.isascii() else c for c in relative)
    label = escape(title).replace("|", "&#124;").replace("[", "&#91;").replace("]", "&#93;")
    return f"[{label}]({url})"


def split_region(path):
    source = path.read_text(encoding="utf-8")
    if source.count(START) != 1 or source.count(END) != 1 or source.index(END) < source.index(START):
        raise ValueError(f"{path} 的索引区域缺少标记或存在重复标记")
    before, rest = source.split(START)
    region, after = rest.split(END)
    return before, region, after


def table(columns, rows):
    lines = [columns, ["---"] * len(columns), *rows]
    return "\n".join("| " + " | ".join(row) + " |" for row in lines)


def read_register(region, files):
    records = {}
    numbers = set()
    for line in region.splitlines():
        if not line.strip():
            continue
        cells = [cell.strip() for cell in line.strip().strip("|").split("|")]
        if cells == COLUMNS or cells == ["---"] * len(COLUMNS):
            continue
        if len(cells) != len(COLUMNS) or not all(cells):
            raise ValueError(f"台账列数或字段有误：{line}")
        code, entry, _, module, owner, state, version, changed, iteration = cells
        iteration_link = re.fullmatch(r"\[(I\d+)\]\([^()]+\)", iteration)
        if iteration_link:
            iteration = iteration_link[1]
        target = re.fullmatch(r"\[.*\]\(([^()]+)\)", entry)
        if not re.fullmatch(r"D\d{3,}", code) or not target:
            raise ValueError(f"台账编号或链接有误：{line}")
        path = Path(os.path.normpath(REGISTER.parent / unquote(target[1])))
        number = int(code[1:])
        if path in records or number in numbers:
            raise ValueError(f"台账编号或路径重复：{code} {path}")
        if path not in files:
            raise ValueError(f"{code} 的路径已失效，请在原行修正改名后的链接或核实移除：{path}")
        date.fromisoformat(changed)
        records[path] = Record(number, module, owner, state, version, changed, iteration)
        numbers.add(number)
    return records


def category(path):
    if path.parts[0] == DOCS.name and len(path.parts) > 2:
        return path.parts[1].partition("-")[2] or path.parts[1]
    if len(path.parts) == 1:
        return "项目入口" if path.name == "README.md" else "项目管理"
    return {"00-参考资料": "参考资料", "01-文档": "文档管理", "02-代码": "技术文档",
            "03-模型": "资产文档", "04-日志": "迭代日志", "05-成果": "交付成果"}.get(path.parts[0], "项目文档")


def index_page(path):
    return path in {REFERENCES / "README.md", LOGS / "README.md"} or (
        path.name == "README.md" and path.parts[0] == DOCS.name
    )


def new_state(path):
    if path.parts[0] == REFERENCES.name and path.name != "README.md":
        return "待核实"
    if index_page(path) or path in {REGISTER, Path("CHANGELOG.md"), Path("README.md")}:
        return "维护中"
    if path.parent == LOGS and ITERATION.fullmatch(path.name):
        return "已记录"
    if path in {Path("AGENTS.md"), LOGS / "模板.md", DOCS / "03-共用规范/文档编写与维护规范.md",
                DOCS / "03-共用规范/项目结构.md"}:
        return "现行"
    return "草稿"


def index_content(index, children, titles, references):
    if index == LOGS / "README.md":
        rows = []
        for path in children:
            match = ITERATION.fullmatch(path.name)
            if match:
                rows.append((int(match[1][1:]), [match[1], match[2], link(index, path, match[3])]))
        output = table(["编号", "日期", "迭代"], [r for _, r in sorted(rows, reverse=True)])
        children = [p for p in children if not ITERATION.fullmatch(p.name) and p.name != "模板.md"]
    else:
        output = ""
    items = [link(index, p, titles[p]) for p in sorted(children)]
    if index == REFERENCES / "README.md":
        items.extend(link(index, p, p.name) for p in references)
    if items:
        output += ("\n\n" if output else "") + "\n".join("- " + item for item in items)
    return output or "本目录暂无其他登记文件。"


def atomic_write(path, text):
    with NamedTemporaryFile("w", encoding="utf-8", dir=path.parent, delete=False) as handle:
        temporary = Path(handle.name)
        try:
            handle.write(text)
            handle.flush()
            temporary.chmod(path.stat().st_mode)
        except BaseException:
            temporary.unlink()
            raise
    try:
        temporary.replace(path)
    finally:
        if temporary.exists():
            temporary.unlink()


def maintain(args):
    files = inventory()
    register_parts = split_region(REGISTER)
    records = read_register(register_parts[1], files)
    documents = {p for p in files if p.suffix.lower() in FORMATS} | records.keys()
    titles = {p: heading(p) for p in documents}
    indexes = {p for p in documents if index_page(p)}
    for folder in [DOCS, REFERENCES, LOGS, *(p for p in DOCS.iterdir() if p.is_dir() and not p.name.startswith("."))]:
        if folder / "README.md" not in indexes:
            raise ValueError(f"缺少分类入口：{folder}/README.md")

    iterations = {}
    for path in documents:
        match = ITERATION.fullmatch(path.name) if path.parent == LOGS else None
        if match:
            if match[1] in iterations:
                raise ValueError(f"迭代编号重复：{match[1]}")
            iterations[match[1]] = path
    latest = args.iteration or max(iterations, key=lambda s: int(s[1:]), default="—")
    serial = max((r.number for r in records.values()), default=0)
    children = defaultdict(list)
    for path in sorted(documents):
        if path.parent == DESIGN and path.name != "README.md":
            raise ValueError(f"设计文档需要放入功能模块目录：{path}")
        is_module = path.parts[:2] == DESIGN.parts and len(path.parts) >= 4
        if is_module and DESIGN / path.parts[2] / "README.md" not in indexes:
            raise ValueError(f"设计模块缺少 README.md 索引：{path.parts[2]}")
        if path not in records:
            serial += 1
            historical = ITERATION.fullmatch(path.name) if path.parent == LOGS else None
            changed, iteration = (historical[2], historical[1]) if historical else (args.date.isoformat(), latest)
            version = "待核实" if path.parts[0] == REFERENCES.name and path.name != "README.md" else "未发布"
            records[path] = Record(serial, "全项目", "待分配", new_state(path), version, changed, iteration)
        if is_module:
            records[path].module = path.parts[2].replace("|", "&#124;")
        for parent in path.parents:
            index = parent / "README.md"
            if index != path and index in indexes:
                children[index].append(path)
                break

    rows = []
    for path, record in sorted(records.items(), key=lambda item: item[1].number):
        iteration = record.iteration
        if iteration != "—":
            if iteration not in iterations:
                raise ValueError(f"{path} 的关联迭代不存在：{iteration}")
            iteration = link(REGISTER, iterations[iteration], iteration)
        rows.append([f"D{record.number:03d}", link(REGISTER, path, titles[path]), category(path).replace("|", "&#124;"),
                     record.module, record.owner, record.status, record.version, record.changed, iteration])
    blocks = {REGISTER: table(COLUMNS, rows)}
    media = sorted(p for p in files - documents if p.parts[0] == REFERENCES.name)
    blocks.update({p: index_content(p, children[p], titles, media) for p in sorted(indexes)})
    changes = {}
    for path, block in blocks.items():
        before, existing, after = register_parts if path == REGISTER else split_region(path)
        expected = "\n\n" + block + "\n\n"
        if existing != expected:
            changes[path] = (before + START + existing + END + after, before + START + expected + END + after)
    if changes and not args.write:
        raise ValueError("以下文件需要同步：\n" + "\n".join(map(str, changes)))
    for path, (original, content) in changes.items():
        if path.read_text(encoding="utf-8") != original:
            raise ValueError(f"{path} 已被其他编辑更新，请重新运行")
        atomic_write(path, content)
    print(f"{len(documents)} 份登记文档，{len(indexes)} 份目录索引，更新 {len(changes)} 份文件。")


def main():
    parser = argparse.ArgumentParser(description="检查或同步项目文档台账与目录索引")
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--write", action="store_true", help="登记新增文档并刷新索引")
    mode.add_argument("--check", action="store_true", help="只读检查台账和索引（默认）")
    parser.add_argument("--date", type=date.fromisoformat, default=datetime.now(timezone(timedelta(hours=8))).date())
    parser.add_argument("--iteration", help="新增文档关联的迭代，默认采用最近的本地迭代记录")
    args = parser.parse_args()
    os.chdir(Path(__file__).resolve().parents[2])
    try:
        maintain(args)
    except (OSError, ValueError) as error:
        sys.exit(str(error))


if __name__ == "__main__":
    main()
