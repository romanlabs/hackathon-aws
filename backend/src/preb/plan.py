"""Cálculo del plan del día (misma lógica que portal/src/lib/plan.ts).

Las cantidades salen siempre de aquí. Bedrock solo redacta el texto con estos números.
"""
from __future__ import annotations

import math
from datetime import date
from decimal import ROUND_HALF_UP, Decimal

FACTOR_DIA = [1.0, 0.85, 0.9, 0.95, 1.0, 1.1, 1.0]  # 0 = domingo
DIAS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"]
MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto",
         "septiembre", "octubre", "noviembre", "diciembre"]
FESTIVOS = {"2026-12-08", "2026-12-25", "2027-01-01", "2027-01-11"}
MARGEN = 1.1
RANGO = 0.15
DIAS_PARA_MODELO = 14  # un plato nuevo usa su venta estimada hasta tener 14 días de ventas
MOTIVO_NUEVO = "plato nuevo: venta estimada"
# Aprendizaje con el uso: cada venta registrada se compara con lo que PreB pronosticó para ese día.
# - Lo reciente pesa más: cada día de antigüedad multiplica el peso por DECAIMIENTO (mitad a las ~3 semanas).
# - General del plato: promedio ponderado de vendido/pronosticado, "encogido" hacia 1 con PRIOR días neutros,
#   para que un solo día raro no mueva mucho el pronóstico.
# - Por día de la semana: los mismos datos, solo de ese día (los sábados con los sábados), encogidos hacia
#   el ajuste general con PRIOR_DIA días. Con pocos sábados manda el general; con varios, el de los sábados.
APRENDIZAJE_PRIOR = 3
APRENDIZAJE_PRIOR_DIA = 2
APRENDIZAJE_MAX_DIAS = 56  # 8 semanas: hasta 8 datos por cada día de la semana
DECAIMIENTO = 0.97
AJUSTE_MIN, AJUSTE_MAX = 0.5, 2.0
RAZON_MIN, RAZON_MAX = 0.25, 4.0
MOTIVO_APRENDIDO = "según tus ventas"


def _dias_entre(a: str, b: str) -> int:
    return (date.fromisoformat(b) - date.fromisoformat(a)).days


def _peso(edad: int) -> float:
    # Multiplicación repetida (no **): el portal hace exactamente las mismas operaciones y da el mismo número.
    w = 1.0
    for _ in range(max(0, edad)):
        w *= DECAIMIENTO
    return w


def _acotar(x: float) -> float:
    return _round(min(AJUSTE_MAX, max(AJUSTE_MIN, x)) * 100) / 100


def ajuste_aprendido(plato: dict, fecha: str | None = None) -> float:
    """Factor que corrige el pronóstico del plato según sus ventas reales (1 = sin corrección).

    Sin fecha: el ajuste general. Con fecha: el del día de la semana de esa fecha.
    """
    a = plato.get("aprendizaje") or {}
    fechas = sorted(a)[-APRENDIZAJE_MAX_DIAS:]
    if not fechas:
        return 1.0
    ultima = fechas[-1]
    suma = pesos = 0.0
    suma_d = pesos_d = 0.0
    dia = _dow(fecha) if fecha else None
    for f in fechas:  # en orden de fecha: el portal suma igual y el redondeo coincide
        w = _peso(_dias_entre(f, ultima))
        r = float(a[f])
        suma += w * r
        pesos += w
        if dia is not None and _dow(f) == dia:
            suma_d += w * r
            pesos_d += w
    general = (suma + APRENDIZAJE_PRIOR) / (pesos + APRENDIZAJE_PRIOR)
    if dia is None:
        return _acotar(general)
    return _acotar((suma_d + APRENDIZAJE_PRIOR_DIA * general) / (pesos_d + APRENDIZAJE_PRIOR_DIA))


def razon_venta(vendidas: float, pronosticadas: float) -> float | None:
    """vendido / pronosticado, acotado. None si el pronóstico era casi 0 (no hay con qué comparar)."""
    if pronosticadas < 1:
        return None
    return _round(min(RAZON_MAX, max(RAZON_MIN, vendidas / pronosticadas)) * 1000) / 1000


def es_nuevo(plato: dict) -> bool:
    """Plato creado con POST /dishes que todavía no tiene 14 días de ventas registradas."""
    return "venta_estimada" in plato and plato.get("dias_con_venta", 0) < DIAS_PARA_MODELO


def _dow(fecha: str) -> int:
    # Python: lunes = 0; aquí domingo = 0, como en JavaScript.
    return (date.fromisoformat(fecha).weekday() + 1) % 7


def fecha_larga(fecha: str) -> str:
    d = date.fromisoformat(fecha)
    return f"{DIAS[_dow(fecha)]} {d.day} de {MESES[d.month - 1]}"


def es_quincena(fecha: str) -> bool:
    return date.fromisoformat(fecha).day in (14, 15, 16, 29, 30, 31, 1)


def escenario_por_defecto(fecha: str) -> dict:
    return {"fecha": fecha, "lluvia": False, "festivo": fecha in FESTIVOS, "quincena": es_quincena(fecha)}


def _pct(f: float) -> str:
    v = _round((f - 1) * 100)
    return f"{'+' if v >= 0 else '−'}{abs(v)}%"


def _round(x: float) -> int:
    # Igual que Math.round de JavaScript (no el redondeo bancario de Python).
    return math.floor(x + 0.5)


def pronosticar(platos: list[dict], esc: dict, base_modelo: dict[str, float] | None = None,
                aprender: bool = True) -> list[dict]:
    """Pronóstico por plato.

    base_modelo: si existe la predicción de SageMaker para esa fecha ({plato_id: unidades}),
    se usa como venta normal del día en lugar de base × factor del día.
    aprender: aplica el ajuste aprendido de las ventas reales (False para medir el error del pronóstico).
    """
    dia = _dow(esc["fecha"])
    finde = dia in (0, 6)
    salida = []
    for p in platos:
        motivos: list[str] = []
        nuevo = es_nuevo(p)
        if nuevo:
            motivos.append(MOTIVO_NUEVO)
        if not nuevo and base_modelo and p["id"] in base_modelo:
            normal = max(0.0, float(base_modelo[p["id"]]))
            motivos.append("modelo SageMaker")
        else:
            # Plato nuevo: base = venta_estimada (lo guarda POST /dishes).
            normal = p["base"] * FACTOR_DIA[dia]
            if FACTOR_DIA[dia] != 1:
                motivos.append(f"{DIAS[dia]} {_pct(FACTOR_DIA[dia])}")
            if finde:
                normal *= p["efectos"]["fin_de_semana"]
                if p["efectos"]["fin_de_semana"] != 1:
                    motivos.append(f"fin de semana {_pct(p['efectos']['fin_de_semana'])}")
        ajuste = ajuste_aprendido(p, esc["fecha"]) if aprender else 1.0
        if ajuste != 1:
            normal *= ajuste
            motivos.append(f"{MOTIVO_APRENDIDO} {_pct(ajuste)}")
        f = 1.0
        for clave, nombre in (("festivo", "festivo"), ("quincena", "quincena"), ("lluvia", "lluvia")):
            factor = p["efectos"][clave]
            if esc.get(clave) and factor != 1:
                f *= factor
                motivos.append(f"{nombre} {_pct(factor)}")
        unidades = _round(normal * f)
        salida.append({
            "plato_id": p["id"],
            "unidades": unidades,
            "minimo": max(0, math.floor(unidades * (1 - RANGO))),
            "maximo": math.ceil(unidades * (1 + RANGO)),
            "normal": _round(normal),
            "motivos": motivos,
        })
    return salida


def porciones(n: int) -> str:
    return f"{n} {'porción' if n == 1 else 'porciones'}"


def cantidad(valor: float, unidad: str) -> str:
    def n(x: float, dec: int = 1) -> str:
        # Como Intl de JavaScript: redondeo hacia arriba sobre el decimal más corto (13,35 → 13,4).
        x = float(Decimal(repr(x)).quantize(Decimal(1).scaleb(-dec), rounding=ROUND_HALF_UP))
        s = f"{x:,.{dec}f}".replace(",", "X").replace(".", ",").replace("X", ".")
        if "," in s:
            s = s.rstrip("0").rstrip(",")
        return s

    grande = _round(valor) >= 1000  # 999,6 g se muestra como 1 kg, no como "1.000 g"
    if unidad == "g":
        return f"{n(valor / 1000)} kg" if grande else f"{n(valor, 0)} g"
    if unidad == "ml":
        return f"{n(valor / 1000)} L" if grande else f"{n(valor, 0)} ml"
    u = math.ceil(valor)
    return f"{u} {'unidad' if u == 1 else 'unidades'}"


def pesos(v: float) -> str:
    return "$" + f"{_round(v):,}".replace(",", ".")


def _costo(ing: dict, cant: float) -> float:
    return cant * ing["costo"] if ing["unidad"] == "und" else cant / 1000 * ing["costo"]


def _cant_por(plato: dict, ing_id: str) -> float:
    return next((l["cantidad"] for l in plato["receta"] if l["ingrediente_id"] == ing_id), 0)


def _lista(nombres: list[str]) -> str:
    if len(nombres) <= 1:
        return "".join(nombres)
    return f"{', '.join(nombres[:-1])} y {nombres[-1]}"


def calcular_plan(platos: list[dict], ingredientes: list[dict], esc: dict,
                  base_modelo: dict[str, float] | None = None) -> dict:
    pronostico = pronosticar(platos, esc, base_modelo)
    por_plato = {p["plato_id"]: p for p in pronostico}
    ing_por_id = {i["id"]: i for i in ingredientes}
    plato_por_id = {p["id"]: p for p in platos}

    necesidad: dict[str, float] = {}
    usado_por: dict[str, list[tuple[dict, float]]] = {}
    for p in platos:
        u = por_plato[p["id"]]["unidades"]
        for l in p["receta"]:
            necesidad[l["ingrediente_id"]] = necesidad.get(l["ingrediente_id"], 0) + u * l["cantidad"]
            usado_por.setdefault(l["ingrediente_id"], []).append((p, u * l["cantidad"]))

    compras, sobrantes = [], []
    for ing in ingredientes:
        nec = necesidad.get(ing["id"], 0)
        falta = nec * MARGEN - ing["stock"]
        if falta > 0:
            paso = ing["compra_minima"] if ing["compra_minima"] > 0 else 1
            comprar = math.ceil(falta / paso) * paso
            compras.append({"ingrediente_id": ing["id"], "necesita": nec, "tiene": ing["stock"],
                            "comprar": comprar, "costo": _costo(ing, comprar)})
        elif ing["vence_en_dias"] <= 2 and ing["stock"] - nec > 0:
            sobra = ing["stock"] - nec
            candidatos = sorted((p for p in platos if _cant_por(p, ing["id"]) > 0),
                                key=lambda p: -_cant_por(p, ing["id"]))
            if candidatos and sobra / _cant_por(candidatos[0], ing["id"]) >= 3:
                sobrantes.append({"ingrediente_id": ing["id"], "sobra": sobra,
                                  "vence_en_dias": ing["vence_en_dias"], "plato_sugerido": candidatos[0]["id"]})
    compras.sort(key=lambda c: -c["costo"])
    sobrantes.sort(key=lambda s: -_costo(ing_por_id[s["ingrediente_id"]], s["sobra"]))

    dia = DIAS[_dow(esc["fecha"])]
    comprar_acc = []
    for c in compras[:3]:
        ing = ing_por_id[c["ingrediente_id"]]
        usan = [p["nombre"].lower() for p, _ in sorted(usado_por.get(ing["id"], []), key=lambda x: -x[1])[:3]]
        comprar_acc.append({
            "tipo": "comprar", "ref": ing["id"],
            "que": f"Compra {ing['nombre'].lower()}",
            "cuanto": f"{cantidad(c['comprar'], ing['unidad'])} · {pesos(c['costo'])}",
            "por_que": f"Para {_lista(usan)} necesitas {cantidad(c['necesita'], ing['unidad'])} "
                       f"y tienes {cantidad(c['tiene'], ing['unidad'])}.",
        })
    promo_acc = []
    for s in sobrantes[:2]:
        ing = ing_por_id[s["ingrediente_id"]]
        plato = plato_por_id.get(s["plato_sugerido"]) if s["plato_sugerido"] else None
        extra = math.floor(s["sobra"] / _cant_por(plato, ing["id"])) if plato else 0
        vence = ("se daña hoy" if s["vence_en_dias"] <= 0 else "se daña mañana" if s["vence_en_dias"] == 1
                 else f"se daña en {s['vence_en_dias']} días")
        promo_acc.append({
            "tipo": "promocionar", "ref": plato["id"] if plato else ing["id"],
            "que": f"Ofrece {plato['nombre'].lower()} como plato del día" if plato else f"Aprovecha {ing['nombre'].lower()}",
            "cuanto": f"{extra} {'porción extra' if extra == 1 else 'porciones extra'}" if plato else cantidad(s["sobra"], ing["unidad"]),
            "por_que": f"Te sobran {cantidad(s['sobra'], ing['unidad'])} de {ing['nombre'].lower()} y {vence}.",
        })

    cambios = sorted(
        ({"p": p, "r": p["unidades"] / p["normal"],
          "plata": (p["unidades"] - p["normal"]) * plato_por_id[p["plato_id"]]["precio"]}
         for p in pronostico if p["normal"] > 0),
        key=lambda c: -c["plata"])
    prep_acc = []

    def motivos_sin_dia(p: dict) -> str:
        return ", ".join(m for m in p["motivos"] if not m.startswith(dia) and m not in ("modelo SageMaker", MOTIVO_NUEVO)
                         and not m.startswith(MOTIVO_APRENDIDO))

    subida = next((c for c in cambios if c["r"] >= 1.2), None)
    if subida:
        pl = plato_por_id[subida["p"]["plato_id"]]
        prep_acc.append({
            "tipo": "preparar", "ref": pl["id"],
            "que": f"Prepara más {pl['nombre'].lower()}",
            "cuanto": porciones(subida['p']['unidades']),
            "por_que": f"Un {dia} normal se venden {subida['p']['normal']}; {motivos_sin_dia(subida['p'])}.",
        })
    bajada = next((c for c in reversed(cambios) if c["r"] <= 0.8), None)
    if bajada:
        pl = plato_por_id[bajada["p"]["plato_id"]]
        prep_acc.append({
            "tipo": "alerta", "ref": pl["id"],
            "que": f"Prepara menos {pl['nombre'].lower()}",
            "cuanto": porciones(bajada['p']['unidades']),
            "por_que": f"Un {dia} normal se venden {bajada['p']['normal']}; {motivos_sin_dia(bajada['p'])}.",
        })

    def en(lista: list, i: int):
        return lista[i] if i < len(lista) else None

    orden = [en(comprar_acc, 0), en(promo_acc, 0), en(prep_acc, 0), en(comprar_acc, 1),
             en(prep_acc, 1), en(promo_acc, 1), en(comprar_acc, 2)]
    acciones = [a for a in orden if a][:5]

    return {
        "escenario": esc,
        "pronostico": pronostico,
        "compras": compras,
        "sobrantes": sobrantes,
        "acciones": acciones,
        "totales": {
            "porciones": sum(p["unidades"] for p in pronostico),
            "ingresos": sum(p["unidades"] * plato_por_id[p["plato_id"]]["precio"] for p in pronostico),
            "costo_compras": sum(c["costo"] for c in compras),
        },
        "redactado_por": "plantilla",
    }
