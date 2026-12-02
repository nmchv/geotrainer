#!/usr/bin/env python3
"""Собирает tests.json из папки tests/.

Запуск из корня репозитория:  python3 scripts/build_tests.py

Структура исходников:
  tests/settings.json              настройки (adminHash, scale)
  tests/manifest.json              порядок тестов на сайте
  tests/<класс>/<id>.json          один файл = один тест

Порядок тестов берётся из manifest.json. Новый файл, которого в манифесте
ещё нет, добавляется в конец и записывается в манифест. Файл, который
удалён, но остался в манифесте, из манифеста убирается.

Скрипт завершается с ошибкой, если какой-то файл — невалидный JSON или в
тесте нет обязательных полей. Так сломанный tests.json не попадёт на сайт.
"""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
TESTS_DIR = ROOT / "tests"
OUT = ROOT / "tests.json"
SPECIAL = {"settings.json", "manifest.json"}
REQUIRED = ("id", "title", "grade", "map", "items")


def read_json(path: Path):
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except json.JSONDecodeError as e:
        sys.exit(f"ОШИБКА: {path.relative_to(ROOT)} — невалидный JSON: {e}")


def main() -> None:
    files = {
        p.relative_to(TESTS_DIR).as_posix(): p
        for p in sorted(TESTS_DIR.rglob("*.json"))
        if not (p.parent == TESTS_DIR and p.name in SPECIAL)
    }

    manifest_path = TESTS_DIR / "manifest.json"
    order = read_json(manifest_path).get("order", []) if manifest_path.exists() else []

    kept = [rel for rel in order if rel in files]
    for rel in order:
        if rel not in files:
            print(f"— убран из манифеста (файла нет): {rel}")
    new = [rel for rel in files if rel not in set(kept)]
    for rel in new:
        print(f"+ новый тест добавлен в конец: {rel}")
    final_order = kept + new

    tests, seen = [], {}
    for rel in final_order:
        test = read_json(files[rel])
        if not isinstance(test, dict):
            sys.exit(f"ОШИБКА: {rel} — ожидается объект с полями теста")
        missing = [k for k in REQUIRED if k not in test]
        if missing:
            sys.exit(f"ОШИБКА: {rel} — нет обязательных полей: {', '.join(missing)}")
        if not isinstance(test["items"], list) or not test["items"]:
            sys.exit(f"ОШИБКА: {rel} — items должен быть непустым списком")
        if test["id"] in seen:
            sys.exit(f"ОШИБКА: id «{test['id']}» повторяется: {seen[test['id']]} и {rel}")
        seen[test["id"]] = rel
        if Path(rel).stem != test["id"]:
            print(f"! предупреждение: имя файла {rel} не совпадает с id «{test['id']}»")
        tests.append(test)

    settings = read_json(TESTS_DIR / "settings.json")

    manifest_path.write_text(
        json.dumps({"order": final_order}, ensure_ascii=False, indent=1) + "\n",
        encoding="utf-8",
    )
    OUT.write_text(
        json.dumps({"settings": settings, "tests": tests}, ensure_ascii=False, separators=(",", ":")) + "\n",
        encoding="utf-8",
    )
    print(f"Готово: {len(tests)} тестов → {OUT.name} ({OUT.stat().st_size // 1024} КБ)")


if __name__ == "__main__":
    main()
