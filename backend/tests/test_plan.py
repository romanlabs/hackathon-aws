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


def _platos(caso):
    """platos_extra: creados con POST /dishes (regla de los 14 días); aprendizaje: {plato_id: {fecha: razón}}."""
    apr = caso.get("aprendizaje", {})
    return [dict(p, aprendizaje=apr[p["id"]]) if p["id"] in apr else p for p in DEMO["platos"]] + caso.get("platos_extra", [])


def test_plan_igual_al_del_portal():
    for caso in CASOS:
        iguales(calcular_plan(_platos(caso), DEMO["ingredientes"], caso["escenario"]), caso["plan"])


def test_maximo_cinco_acciones():
    for caso in CASOS:
        assert len(calcular_plan(_platos(caso), DEMO["ingredientes"], caso["escenario"])["acciones"]) <= 5


def test_casos_borde_y_gramatica():
    from preb.plan import cantidad, porciones, calcular_plan as cp, _pct

    assert porciones(1) == "1 porción" and porciones(2) == "2 porciones" and porciones(0) == "0 porciones"
    assert cantidad(999.6, "g") == "1 kg" and cantidad(999.4, "g") == "999 g" and cantidad(1, "und") == "1 unidad"
    assert _pct(1.0) == "+0%" and _pct(0.85) == "−15%" and _pct(0.875) == "−12%"
    platos = [{"id": "a", "nombre": "Plato A", "precio": 1000, "base": 10, "efectos": {"lluvia": 1, "festivo": 1, "quincena": 1, "fin_de_semana": 1},
               "receta": [{"ingrediente_id": "x", "cantidad": 100}, {"ingrediente_id": "fantasma", "cantidad": 5}]},
              {"id": "sin-receta", "nombre": "Vacío", "precio": 1, "base": 0, "efectos": {"lluvia": 1, "festivo": 1, "quincena": 1, "fin_de_semana": 1}, "receta": []}]
    ing = [{"id": "x", "nombre": "X", "unidad": "g", "stock": 0, "vence_en_dias": 9, "costo": 1000, "compra_minima": 0}]
    esc = {"fecha": "2026-12-31", "lluvia": False, "festivo": False, "quincena": True}
    plan = cp(platos, ing, esc)  # stock 0, compra_minima 0, ingrediente que no está en el inventario, plato sin receta
    assert plan["compras"][0]["comprar"] == 1100 and len(plan["acciones"]) <= 5
    assert plan["pronostico"][1]["unidades"] == 0


if __name__ == "__main__":
    test_casos_borde_y_gramatica()
    test_plan_igual_al_del_portal()
    test_maximo_cinco_acciones()
    print(f"OK: {len(CASOS)} escenarios iguales al portal")
