#!/usr/bin/env python3
"""Раскладывает tests.json по файлам в папку tests/ (обратное действие к build_tests.py).

Нужно, например, когда вы выгрузили tests.json из админки сайта и хотите
обновить исходники:

  python3 scripts/split_tests.py              # берёт ./tests.json
  python3 scripts/split_tests.py путь/к/tests.json

Файлы тестов в tests/ перезаписываются, а те, которых нет во входном файле,
удаляются — папка становится точным слепком входного tests.json.
"""
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
TESTS_DIR = ROOT / "tests"
SPECIAL = {"settings.json", "manifest.json"}
WORDS = {"класс": "klass", "курс": "kurs"}


def grade_dir(grade: str) -> str:
    """«7 класс» → «7-klass», «5 курс» → «5-kurs»."""
    m = re.fullmatch(r"\s*(\d+)\s+(\S+)\s*", grade or "")
    if m and m.group(2).lower() in WORDS:
        return f"{m.group(1)}-{WORDS[m.group(2).lower()]}"
    return "other"


def dump(obj) -> str:
    # indent=1 — как в выгрузке из админки сайта
    return json.dumps(obj, ensure_ascii=False, indent=1) + "\n"


def main() -> None:
    src = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "tests.json"
    try:
        data = json.loads(src.read_text(encoding="utf-8"))
    except json.JSONDecodeError as e:
        sys.exit(f"ОШИБКА: {src} — невалидный JSON: {e}")

    if isinstance(data, list):  # старый формат: просто массив тестов
        data = {"settings": {}, "tests": data}

    TESTS_DIR.mkdir(exist_ok=True)
    order, written = [], set()
    for test in data["tests"]:
        tid = str(test["id"])
        if not re.fullmatch(r"[\w.-]+", tid):
            sys.exit(f"ОШИБКА: id «{tid}» нельзя использовать как имя файла")
        rel = f"{grade_dir(test.get('grade', ''))}/{tid}.json"
        if rel in written:
            sys.exit(f"ОШИБКА: id «{tid}» повторяется")
        written.add(rel)
        path = TESTS_DIR / rel
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(dump(test), encoding="utf-8")
        order.append(rel)

    for p in TESTS_DIR.rglob("*.json"):
        rel = p.relative_to(TESTS_DIR).as_posix()
        if rel not in written and not (p.parent == TESTS_DIR and p.name in SPECIAL):
            p.unlink()
            print(f"— удалён устаревший файл: {rel}")
    for d in sorted(TESTS_DIR.iterdir()):
        if d.is_dir() and not any(d.iterdir()):
            d.rmdir()

    (TESTS_DIR / "settings.json").write_text(dump(data.get("settings", {})), encoding="utf-8")
    (TESTS_DIR / "manifest.json").write_text(dump({"order": order}), encoding="utf-8")
    print(f"Готово: {len(order)} тестов разложено в {TESTS_DIR.relative_to(ROOT)}/")


if __name__ == "__main__":
    main()
