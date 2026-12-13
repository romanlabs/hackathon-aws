"""El plan en Python debe dar lo mismo que el del portal (casos_plan.json sale de portal/src/lib/plan.ts)."""
import json
import math
import pathlib
import sys

AQUI = pathlib.Path(__file__).parent
sys.path.insert(0, str(AQUI.parent / "src"))

from preb.plan import calcular_plan  # noqa: E402

DEMO = json.loads((AQUI.parent / "seed" / "demo.json").read_text(encoding="utf-8"))
CASOS = json.loads((AQUI / "casos_plan.json").read_text(encoding="utf-8"))


def iguales(a, b, ruta="plan"):
    if isinstance(a, dict):
        assert set(a) == set(b), f"{ruta}: claves {set(a) ^ set(b)}"
        for k in a:
            iguales(a[k], b[k], f"{ruta}.{k}")
    elif isinstance(a, list):
        assert len(a) == len(b), f"{ruta}: {len(a)} != {len(b)}"
        for i, (x, y) in enumerate(zip(a, b)):
            iguales(x, y, f"{ruta}[{i}]")
    elif isinstance(a, (int, float)) and not isinstance(a, bool):
        assert math.isclose(a, b, rel_tol=1e-9, abs_tol=1e-6), f"{ruta}: {a} != {b}"
    else:
        assert a == b, f"{ruta}: {a!r} != {b!r}"


def test_plan_igual_al_del_portal():
    for caso in CASOS:
        plan = calcular_plan(DEMO["platos"], DEMO["ingredientes"], caso["escenario"])
        iguales(plan, caso["plan"])


def test_maximo_cinco_acciones():
    for caso in CASOS:
        assert len(calcular_plan(DEMO["platos"], DEMO["ingredientes"], caso["escenario"])["acciones"]) <= 5


if __name__ == "__main__":
    test_plan_igual_al_del_portal()
    test_maximo_cinco_acciones()
    print(f"OK: {len(CASOS)} escenarios iguales al portal")
