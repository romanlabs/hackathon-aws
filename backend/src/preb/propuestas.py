"""Acciones que el chat puede PROPONER. Bedrock elige la herramienta; aquí se valida y se calcula.

El copiloto nunca cambia datos por sí mismo: devuelve propuestas con el antes y el después
calculados por el código, y el portal solo las guarda si el dueño toca "Confirmar"
(con PUT /inventory, POST /sales o el simulador, que validan otra vez).
"""
from __future__ import annotations

import re
from datetime import date

from preb.plan import cantidad, fecha_larga, porciones

MAX_PROPUESTAS = 3
_A_BASE = {"g": ("g", 1), "kg": ("g", 1000), "ml": ("ml", 1), "l": ("ml", 1000), "und": ("und", 1)}


def herramientas(platos: list[dict], inventario: list[dict]) -> list[dict]:
    """toolSpec de Bedrock Converse. Los id van como enum para que el modelo no invente platos ni ingredientes."""
    ings = [i["id"] for i in inventario] or ["-"]
    pls = [p["id"] for p in platos] or ["-"]
    return [
        {"toolSpec": {
            "name": "ajustar_inventario",
            "description": "Proponer un cambio en el inventario cuando el dueño cuenta que llegó mercancía, que "
                           "se gastó o se dañó algo, o que contó lo que hay. El dueño lo confirma antes de guardarlo.",
            "inputSchema": {"json": {
                "type": "object",
                "properties": {
                    "ingrediente_id": {"type": "string", "enum": ings},
                    "operacion": {"type": "string", "enum": ["sumar", "restar", "fijar"],
                                  "description": "sumar: llegó; restar: se gastó o se dañó; fijar: contó lo que hay"},
                    "cantidad": {"type": "number", "description": "Cantidad tal como la dijo el dueño"},
                    "unidad": {"type": "string", "enum": ["g", "kg", "ml", "l", "und"]},
                },
                "required": ["ingrediente_id", "operacion", "cantidad", "unidad"],
            }},
        }},
        {"toolSpec": {
            "name": "registrar_ventas",
            "description": "Proponer registrar las porciones vendidas cuando el dueño cuenta lo que vendió. "
                           "Sin fecha se usa hoy. El dueño lo confirma antes de guardarlo.",
            "inputSchema": {"json": {
                "type": "object",
                "properties": {
                    "fecha": {"type": "string", "description": "AAAA-MM-DD; omítela si es hoy"},
                    "lluvia": {"type": "boolean", "description": "true si el dueño dice que ese día llovió"},
                    "dia_raro": {"type": "string", "description": "Motivo si fue un día fuera de lo normal (paro, partido, "
                                                                  "evento, cerró temprano); así no se aprende de ese día"},
                    "items": {"type": "array", "items": {
                        "type": "object",
                        "properties": {"plato_id": {"type": "string", "enum": pls}, "unidades": {"type": "integer"}},
                        "required": ["plato_id", "unidades"],
                    }},
                },
                "required": ["items"],
            }},
        }},
        {"toolSpec": {
            "name": "ver_escenario",
            "description": "Mostrar el plan con otro escenario cuando el dueño pregunta '¿y si llueve?', "
                           "'¿y si es festivo?' o por otra fecha. No guarda nada.",
            "inputSchema": {"json": {
                "type": "object",
                "properties": {
                    "fecha": {"type": "string", "description": "AAAA-MM-DD; omítela para la misma fecha"},
                    "lluvia": {"type": "boolean"}, "festivo": {"type": "boolean"}, "quincena": {"type": "boolean"},
                },
            }},
        }},
    ]


def _fecha_valida(f) -> bool:
    try:
        date.fromisoformat(f)
        return isinstance(f, str) and len(f) == 10
    except (TypeError, ValueError):
        return False


def es_pregunta(texto: str) -> bool:
    t = texto.strip().lower()
    return t.endswith("?") or t.startswith(("¿", "qué ", "que ", "cuánto", "cuanto", "cómo", "como ", "cuál", "cual "))


def validar(llamadas: list[dict], platos: list[dict], inventario: list[dict], esc: dict, hoy: str,
            mensaje: str = "") -> list[dict]:
    """Convierte las llamadas de Bedrock en propuestas seguras. Descarta en silencio lo que no cuadre.

    Una pregunta nunca produce cambios de datos (solo ver_escenario), y si el dueño registra ventas
    no se agrega un escenario que no pidió.
    """
    inv = {i["id"]: i for i in inventario}
    pls = {p["id"]: p for p in platos}
    nombres = [ll.get("name") for ll in llamadas]
    if es_pregunta(mensaje):
        llamadas = [ll for ll in llamadas if ll.get("name") == "ver_escenario"]
    elif any(n in ("ajustar_inventario", "registrar_ventas") for n in nombres):
        llamadas = [ll for ll in llamadas if ll.get("name") != "ver_escenario"]
    if "registrar_ventas" in nombres:
        # Al contar ventas el modelo a veces "descuenta" ingredientes por su cuenta: solo se acepta
        # un ajuste de inventario si el dueño lo dijo (llegó algo o contó lo que hay).
        llamadas = [ll for ll in llamadas if not (ll.get("name") == "ajustar_inventario"
                                                  and (ll.get("input") or {}).get("operacion") == "restar")]
        if re.search(r"llov|lluvia|llueve", mensaje.lower()):
            llamadas = [{**ll, "input": {**(ll.get("input") or {}), "lluvia": True}} if ll.get("name") == "registrar_ventas" else ll
                        for ll in llamadas]
    salida: list[dict] = []
    vistos: set[str] = set()
    for ll in llamadas:
        if len(salida) >= MAX_PROPUESTAS:
            break
        nombre, d = ll.get("name"), ll.get("input") if isinstance(ll.get("input"), dict) else {}
        if nombre == "ajustar_inventario":
            p = _inventario(d, inv)
        elif nombre == "registrar_ventas":
            p = _ventas(d, pls, hoy)
        elif nombre == "ver_escenario":
            p = _escenario(d, esc)
        else:
            p = None
        if p and p["texto"] not in vistos:
            vistos.add(p["texto"])
            salida.append(p)
    return salida


def _numero(v) -> bool:
    return isinstance(v, (int, float)) and not isinstance(v, bool) and v == v and abs(v) != float("inf")


def _inventario(d: dict, inv: dict) -> dict | None:
    ing = inv.get(d.get("ingrediente_id"))
    unidad = str(d.get("unidad", "")).lower()
    if not ing or unidad not in _A_BASE or not _numero(d.get("cantidad")) or d["cantidad"] < 0:
        return None
    base, factor = _A_BASE[unidad]
    if base != ing["unidad"]:
        return None  # p. ej. "5 kg" de huevos, que se cuentan por unidad
    cant = d["cantidad"] * factor
    op = d.get("operacion")
    if op == "sumar":
        despues = ing["stock"] + cant
    elif op == "restar":
        despues = ing["stock"] - cant
    elif op == "fijar":
        despues = cant
    else:
        return None
    if despues < 0 or despues > 10_000_000 or (op != "fijar" and cant == 0):
        return None
    despues = round(despues, 3)
    return {
        "tipo": "inventario",
        "texto": f"{ing['nombre']}: {cantidad(ing['stock'], ing['unidad'])} → {cantidad(despues, ing['unidad'])}",
        "datos": {"id": ing["id"], "antes": ing["stock"], "stock": despues},
    }


def _ventas(d: dict, pls: dict, hoy: str) -> dict | None:
    fecha = d.get("fecha") or hoy
    if not _fecha_valida(fecha) or fecha > hoy:
        return None
    items = {}
    for it in d.get("items") if isinstance(d.get("items"), list) else []:
        if not isinstance(it, dict) or it.get("plato_id") not in pls:
            continue
        u = it.get("unidades")
        if isinstance(u, float) and u.is_integer():
            u = int(u)
        if isinstance(u, int) and not isinstance(u, bool) and 0 <= u <= 100_000:
            items[it["plato_id"]] = u
    if not items:
        return None
    lluvia = d.get("lluvia") is True
    raro = d.get("dia_raro").strip()[:80] if isinstance(d.get("dia_raro"), str) and d["dia_raro"].strip() else None
    lista = ", ".join(f"{porciones(u)} de {pls[pid]['nombre'].lower()}" for pid, u in items.items())
    return {
        "tipo": "ventas",
        "texto": f"Ventas del {fecha_larga(fecha)}{' (llovió)' if lluvia else ''}{f' · día raro: {raro}' if raro else ''}: {lista}",
        "datos": {"fecha": fecha, "lluvia": lluvia, "dia_raro": raro,
                  "items": [{"plato_id": k, "unidades": v} for k, v in items.items()]},
    }


def _escenario(d: dict, esc: dict) -> dict | None:
    from preb.plan import escenario_por_defecto

    fecha = d.get("fecha") or esc["fecha"]
    if not _fecha_valida(fecha):
        return None
    nuevo = escenario_por_defecto(fecha) if fecha != esc["fecha"] else dict(esc)
    for k in ("lluvia", "festivo", "quincena"):
        if isinstance(d.get(k), bool):
            nuevo[k] = d[k]
    if nuevo == esc:
        return None
    extras = [n for k, n in (("lluvia", "con lluvia"), ("festivo", "festivo"), ("quincena", "en quincena")) if nuevo[k]]
    return {
        "tipo": "escenario",
        "texto": f"Ver el plan del {fecha_larga(fecha)}{' ' + ', '.join(extras) if extras else ''}",
        "datos": nuevo,
    }
