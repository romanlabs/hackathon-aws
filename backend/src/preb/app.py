"""Lambda detrás de API Gateway: todas las rutas /v1 de PreB."""
from __future__ import annotations

import json
import math
import os
import re
import unicodedata
from datetime import date, datetime, timedelta, timezone

from preb import datos
from preb.plan import (APRENDIZAJE_MAX_DIAS, _round, ajuste_aprendido, calcular_plan, cantidad, es_nuevo,
                       DIAS, _dow, escenario_por_defecto, fecha_larga, pesos, pronosticar, razon_venta)
from preb.propuestas import herramientas
from preb.propuestas import validar as validar_propuestas

COLOMBIA = timezone(timedelta(hours=-5))
ORIGEN = os.environ.get("CORS_ORIGEN", "*")
REDACTAR = os.environ.get("REDACTAR_CON_BEDROCK", "true") == "true"
_FECHA = re.compile(r"^\d{4}-\d{2}-\d{2}$")
_cache_redaccion: dict[str, dict] = {}
CATEGORIAS = ("Plato fuerte", "Sopa", "Bebida", "Postre", "Rápida")
UNIDADES = ("g", "ml", "und")
EFECTOS = ("lluvia", "festivo", "quincena", "fin_de_semana")


class ErrorCliente(Exception):
    def __init__(self, estado: int, mensaje: str):
        super().__init__(mensaje)
        self.estado = estado


def respuesta(estado: int, cuerpo) -> dict:
    return {
        "statusCode": estado,
        "headers": {
            "content-type": "application/json; charset=utf-8",
            "access-control-allow-origin": ORIGEN,
            "access-control-allow-headers": "content-type,x-api-key,authorization",
            "access-control-allow-methods": "GET,POST,PUT,OPTIONS",
        },
        "body": json.dumps(cuerpo, ensure_ascii=False),
    }


def _bool(v, defecto: bool) -> bool:
    if v is None or v == "":
        return defecto
    return str(v).strip().lower() in ("1", "true", "si", "sí", "yes")


def _numero(v) -> bool:
    return isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v) and v >= 0


def _escenario(q: dict) -> dict:
    fecha = q.get("date") or (datetime.now(COLOMBIA).date() + timedelta(days=1)).isoformat()
    if not isinstance(fecha, str) or not _FECHA.match(fecha):
        raise ErrorCliente(400, "date debe tener el formato AAAA-MM-DD")
    try:
        datetime.strptime(fecha, "%Y-%m-%d")
    except ValueError:
        raise ErrorCliente(400, "date no es una fecha válida") from None
    base = escenario_por_defecto(fecha)
    return {
        "fecha": fecha,
        "lluvia": _bool(q.get("lluvia"), base["lluvia"]),
        "festivo": _bool(q.get("festivo"), base["festivo"]),
        "quincena": _bool(q.get("quincena"), base["quincena"]),
    }


def _hoy() -> str:
    return datetime.now(COLOMBIA).date().isoformat()


def _slug(texto: str) -> str:
    """'Ajiaco santafereño' -> 'ajiaco-santafereno'."""
    t = unicodedata.normalize("NFKD", texto).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]+", "-", t).strip("-")[:60].strip("-")


def _texto(v, campo: str, maximo: int = 80) -> str:
    if not isinstance(v, str) or not v.strip() or len(v.strip()) > maximo:
        raise ErrorCliente(400, f"{campo} es obligatorio y tiene máximo {maximo} caracteres")
    return v.strip()


def _cifra(v, campo: str, maximo: float, positivo: bool = False) -> float:
    if not _numero(v) or v > maximo or (positivo and v <= 0):
        raise ErrorCliente(400, f"{campo} debe ser un número {'mayor que 0' if positivo else '>= 0'} y hasta {maximo:g}")
    return v


def efectos_promedio(platos: list[dict], categoria: str) -> dict:
    """Factores de un plato sin historial: el promedio de su categoría (o de todos si la categoría está vacía)."""
    grupo = [p for p in platos if p.get("categoria") == categoria] or platos
    if not grupo:
        return {k: 1.0 for k in EFECTOS}
    # Redondeo a 2 decimales igual que Math.round del portal (no el bancario de Python).
    return {k: _round(sum(p["efectos"][k] for p in grupo) / len(grupo) * 100) / 100 for k in EFECTOS}


def _ingrediente_nuevo(n: dict, inv_ids: set) -> dict:
    """Valida un ingrediente nuevo. costo es por kg, litro o unidad; stock y compra_minima en g, ml o und."""
    nom = _texto(n.get("nombre"), "nombre del ingrediente nuevo")
    ing_id = _slug(nom)
    if not ing_id:
        raise ErrorCliente(400, "El ingrediente nuevo necesita letras o números en el nombre")
    if ing_id in inv_ids:
        raise ErrorCliente(409, f"El ingrediente {ing_id} ya existe: elígelo de la lista")
    if n.get("unidad") not in UNIDADES:
        raise ErrorCliente(400, "unidad del ingrediente nuevo debe ser g, ml o und")
    return {
        "id": ing_id, "nombre": nom, "unidad": n["unidad"],
        "costo": _cifra(n.get("costo"), "costo del ingrediente", 10_000_000),
        "compra_minima": _cifra(n.get("compra_minima", 1), "compra_minima", 1_000_000, positivo=True),
        "stock": _cifra(n.get("stock", 0), "stock del ingrediente", 10_000_000),
        "vence_en_dias": int(_cifra(n.get("vence_en_dias", 99), "vence_en_dias", 3650)),
    }


def _nuevo_plato(c: dict, platos: list[dict], inventario: list[dict]) -> tuple[dict, list[dict]]:
    """Valida el cuerpo de POST /dishes. Devuelve (plato, ingredientes nuevos)."""
    nombre = _texto(c.get("nombre"), "nombre")
    plato_id = _slug(nombre)
    if not plato_id:
        raise ErrorCliente(400, "nombre debe tener letras o números")
    if plato_id in {p["id"] for p in platos}:
        raise ErrorCliente(409, f"Ya existe un plato con el id {plato_id}")
    categoria = c.get("categoria") or "Plato fuerte"
    if categoria not in CATEGORIAS:
        raise ErrorCliente(400, f"categoria debe ser una de: {', '.join(CATEGORIAS)}")
    precio = _cifra(c.get("precio"), "precio", 10_000_000)
    estimada = _cifra(c.get("venta_estimada"), "venta_estimada", 10_000)

    receta_in = c.get("receta")
    if not isinstance(receta_in, list) or not 1 <= len(receta_in) <= 30:
        raise ErrorCliente(400, "receta debe tener entre 1 y 30 ingredientes")
    inv_ids = {i["id"] for i in inventario}
    receta, nuevos = [], []
    for linea in receta_in:
        if not isinstance(linea, dict):
            raise ErrorCliente(400, "Cada línea de receta es {ingrediente_id, cantidad} o {nuevo: {...}, cantidad}")
        cant = _cifra(linea.get("cantidad"), "cantidad por porción", 100_000, positivo=True)
        if isinstance(linea.get("nuevo"), dict):
            ing = _ingrediente_nuevo(linea["nuevo"], inv_ids)
            ing_id = ing["id"]
            nuevos.append(ing)
            inv_ids.add(ing_id)
        elif isinstance(linea.get("ingrediente_id"), str) and linea["ingrediente_id"] in inv_ids:
            ing_id = linea["ingrediente_id"]
        else:
            raise ErrorCliente(400, f"El ingrediente {linea.get('ingrediente_id')!r} no está en el inventario")
        if any(l["ingrediente_id"] == ing_id for l in receta):
            raise ErrorCliente(400, f"El ingrediente {ing_id} está repetido en la receta")
        receta.append({"ingrediente_id": ing_id, "cantidad": cant})

    plato = {
        "id": plato_id, "nombre": nombre, "categoria": categoria, "precio": precio,
        "base": estimada, "venta_estimada": estimada, "creado": _hoy(), "dias_con_venta": 0,
        "efectos": efectos_promedio(platos, categoria), "receta": receta,
    }
    return plato, nuevos


def _aprender(rest: str, fecha: str, llovio: bool, items: list[dict], platos: dict[str, dict]) -> list[dict]:
    """Aprende de las ventas reales: compara lo vendido con lo que PreB pronosticaba para ese día.

    El pronóstico de comparación es el del modelo sin ajuste (aprender=False), con el calendario
    de ese día y la lluvia que informe el dueño. La razón vendido/pronosticado se guarda por fecha,
    así que registrar dos veces el mismo día reemplaza el dato en lugar de contarlo doble.
    """
    esc = {**escenario_por_defecto(fecha), "lluvia": llovio}
    pron = {p["plato_id"]: p["unidades"]
            for p in pronosticar(list(platos.values()), esc, datos.predicciones(rest, fecha), aprender=False)}
    vendidas = {i["plato_id"]: i["unidades"] for i in items}  # si un plato viene dos veces, gana el último
    salida = []
    for pid, u in vendidas.items():
        razon = razon_venta(u, pron[pid])
        if razon is None:
            continue
        apr = {**(platos[pid].get("aprendizaje") or {}), fecha: razon}
        apr = {f: apr[f] for f in sorted(apr)[-APRENDIZAJE_MAX_DIAS:]}
        datos.guardar_aprendizaje(rest, pid, apr)
        salida.append({"plato_id": pid, "vendidas": u, "pronostico": pron[pid],
                       "ajuste": ajuste_aprendido({"aprendizaje": apr}), "dias": len(apr)})
    return salida


def _estadisticas(rest: str, dias: int) -> dict:
    """Ventas de los últimos días: lo que llega por POST /sales (del portal o de un sistema de caja).

    Cada día trae lo vendido, los ingresos y lo que pronosticaba el modelo (sin el ajuste aprendido,
    para medir honestamente al modelo). La precisión excluye los días raros.
    """
    hasta = date.fromisoformat(_hoy())
    desde = hasta - timedelta(days=dias - 1)
    ventas = datos.ventas_entre(rest, desde.isoformat(), hasta.isoformat())
    platos = {p["id"]: p for p in datos.platos(rest)}
    por_dia: dict[str, dict] = {}
    por_plato: dict[str, dict] = {}
    for v in ventas:
        p = platos.get(v["plato_id"])
        if not p:
            continue
        u = int(v["unidades"])
        d = por_dia.setdefault(v["fecha"], {"porciones": 0, "ingresos": 0.0, "vendidos": {}, "dia_raro": None,
                                            "simulado": False, "lluvia": False})
        d["lluvia"] = d["lluvia"] or v.get("lluvia") is True
        d["porciones"] += u
        d["ingresos"] += u * p["precio"]
        d["vendidos"][v["plato_id"]] = u
        d["dia_raro"] = d["dia_raro"] or v.get("dia_raro")
        d["simulado"] = d["simulado"] or bool(v.get("simulado"))
        pp = por_plato.setdefault(v["plato_id"], {"plato_id": v["plato_id"], "nombre": p["nombre"], "porciones": 0, "ingresos": 0.0})
        pp["porciones"] += u
        pp["ingresos"] += u * p["precio"]

    salida_dias, error_abs, base = [], 0.0, 0.0
    semana = [[0, 0] for _ in range(7)]  # [porciones, días] por día de la semana (0 = domingo)
    for f in sorted(por_dia):
        d = por_dia[f]
        lista = [platos[pid] for pid in d["vendidos"]]
        esc_f = {**escenario_por_defecto(f), "lluvia": d["lluvia"]}
        pron = pronosticar(lista, esc_f, datos.predicciones(rest, f), aprender=False)
        esperado = sum(x["unidades"] for x in pron)
        if not d["dia_raro"]:
            error_abs += sum(abs(d["vendidos"][x["plato_id"]] - x["unidades"]) for x in pron)
            base += esperado
            semana[_dow(f)][0] += d["porciones"]
            semana[_dow(f)][1] += 1
        salida_dias.append({"fecha": f, "porciones": d["porciones"], "ingresos": _round(d["ingresos"]),
                            "pronostico": esperado, "lluvia": d["lluvia"], "dia_raro": d["dia_raro"]})
    total_p = sum(d["porciones"] for d in salida_dias)
    total_i = sum(d["ingresos"] for d in salida_dias)
    orden = [1, 2, 3, 4, 5, 6, 0]  # de lunes a domingo
    return {
        "desde": desde.isoformat(), "hasta": hasta.isoformat(),
        "simulado": any(d["simulado"] for d in por_dia.values()),
        "totales": {"porciones": total_p, "ingresos": total_i, "dias_con_ventas": len(salida_dias),
                    "promedio_diario": _round(total_p / len(salida_dias)) if salida_dias else 0},
        "precision": ({"acierto_pct": max(0, _round((1 - error_abs / base) * 100)), "dias": sum(1 for d in salida_dias if not d["dia_raro"])}
                      if base else None),
        "dias": salida_dias,
        "platos": sorted(({**p, "ingresos": _round(p["ingresos"])} for p in por_plato.values()),
                         key=lambda p: (-p["porciones"], p["plato_id"])),
        "semana": [{"dia": DIAS[i], "promedio": _round(semana[i][0] / semana[i][1]) if semana[i][1] else None} for i in orden],
    }


def _olvidar_dia(rest: str, fecha: str, items: list[dict], platos: dict[str, dict]) -> None:
    """Si ese día ya había enseñado algo (se registró antes como normal), se quita del aprendizaje."""
    for pid in {i["plato_id"] for i in items}:
        apr = platos[pid].get("aprendizaje") or {}
        if fecha in apr:
            datos.guardar_aprendizaje(rest, pid, {f: r for f, r in apr.items() if f != fecha})


def _contexto_chat(esc: dict, plan: dict, platos: list[dict], inv: list[dict]) -> dict:
    """Lo que el chat puede saber: plan del día, inventario, recetas con costo y margen, y lo aprendido."""
    ings = {i["id"]: i for i in inv}
    nombres = {p["id"]: p["nombre"] for p in platos}

    def costo(p: dict) -> float:
        total = 0.0
        for l in p["receta"]:
            i = ings.get(l["ingrediente_id"])
            if i:
                total += l["cantidad"] * i["costo"] if i["unidad"] == "und" else l["cantidad"] / 1000 * i["costo"]
        return total

    recetas = []
    for p in platos:
        c = _round(costo(p))
        r = {"id": p["id"], "plato": p["nombre"], "categoria": p.get("categoria"), "precio": pesos(p["precio"]),
             "costo_ingredientes_por_porcion": pesos(c), "ganancia_por_porcion": pesos(p["precio"] - c),
             "ingredientes_por_porcion": [
                 f"{ings[l['ingrediente_id']]['nombre']}: {cantidad(l['cantidad'], ings[l['ingrediente_id']]['unidad'])}"
                 for l in p["receta"] if l["ingrediente_id"] in ings]}
        if p.get("aprendizaje"):
            a, ad = ajuste_aprendido(p), ajuste_aprendido(p, esc["fecha"])
            r["aprendido_de_sus_ventas"] = (
                f"{len(p['aprendizaje'])} días registrados: en general vende {_round((a - 1) * 100):+d}% frente al modelo; "
                f"los {DIAS[_dow(esc['fecha'])]} {_round((ad - 1) * 100):+d}%")
        recetas.append(r)
    return {
        "hoy": _hoy(), "fecha_del_plan": esc["fecha"], "dia_del_plan": fecha_larga(esc["fecha"]), "escenario": esc,
        "totales": plan["totales"],
        "pronostico": [{"plato": nombres.get(p["plato_id"]), "porciones": p["unidades"], "dia_normal": p["normal"],
                        "rango": [p["minimo"], p["maximo"]], "motivos": p["motivos"]} for p in plan["pronostico"]],
        "acciones": [{k: a[k] for k in ("que", "cuanto", "por_que")} for a in plan["acciones"]],
        "compras": plan["compras"], "sobrantes": plan["sobrantes"],
        "inventario": [{"id": i["id"], "nombre": i["nombre"], "hay": cantidad(i["stock"], i["unidad"]),
                        "stock": i["stock"], "unidad": i["unidad"], "vence_en_dias": i["vence_en_dias"]} for i in inv],
        "recetas": recetas,
    }


def _cuerpo(evento: dict) -> dict:
    try:
        c = json.loads(evento.get("body") or "{}")
    except json.JSONDecodeError:
        raise ErrorCliente(400, "El cuerpo debe ser JSON") from None
    if not isinstance(c, dict):
        raise ErrorCliente(400, "El cuerpo debe ser un objeto JSON")
    return c


def _plan(rest: str, esc: dict, redactar: bool) -> dict:
    platos = datos.platos(rest)
    if not platos:
        raise ErrorCliente(404, "Este restaurante no tiene platos cargados")
    inv = datos.inventario(rest)
    plan = calcular_plan(platos, inv, esc, datos.predicciones(rest, esc["fecha"]))
    if redactar and REDACTAR:
        from preb.redactar import redactar_acciones  # import tardío: /forecast no necesita Bedrock

        clave = json.dumps([rest, plan["acciones"]], sort_keys=True, ensure_ascii=False)
        if clave in _cache_redaccion:
            plan["acciones"] = _cache_redaccion[clave]
            plan["redactado_por"] = "bedrock"
        else:
            plan = redactar_acciones(plan)
            if plan["redactado_por"] == "bedrock":
                if len(_cache_redaccion) >= 200:
                    _cache_redaccion.clear()
                _cache_redaccion[clave] = plan["acciones"]
    return plan


def manejar(evento: dict, _contexto=None) -> dict:
    metodo = evento.get("httpMethod", "GET")
    recurso = evento.get("resource") or evento.get("path", "")
    q = evento.get("queryStringParameters") or {}
    if metodo == "OPTIONS":
        return respuesta(204, {})
    rest = datos.restaurante_de_clave((evento.get("requestContext") or {}).get("identity", {}).get("apiKeyId"))

    try:
        if recurso == "/forecast" and metodo == "GET":
            esc = _escenario(q)
            platos = datos.platos(rest)
            return respuesta(200, {"escenario": esc,
                                   "forecast": pronosticar(platos, esc, datos.predicciones(rest, esc["fecha"]))})

        if recurso == "/recommendations" and metodo == "GET":
            return respuesta(200, _plan(rest, _escenario(q), _bool(q.get("redactar"), True)))

        if recurso == "/stats" and metodo == "GET":
            dias = q.get("days", "30")
            if not str(dias).isdigit() or not 7 <= int(dias) <= 90:
                raise ErrorCliente(400, "days debe ser un número entre 7 y 90")
            return respuesta(200, _estadisticas(rest, int(dias)))

        if recurso == "/dishes" and metodo == "GET":
            return respuesta(200, {"dishes": datos.platos(rest)})

        if recurso == "/dishes" and metodo == "POST":
            plato, nuevos = _nuevo_plato(_cuerpo(evento), datos.platos(rest), datos.inventario(rest))
            try:
                datos.crear_plato(rest, plato, nuevos)
            except datos.YaExiste:
                raise ErrorCliente(409, "El plato o alguno de los ingredientes nuevos ya existe") from None
            return respuesta(201, {"dish": plato, "ingredientes_nuevos": nuevos})

        if recurso == "/inventory" and metodo == "GET":
            return respuesta(200, {"inventory": datos.inventario(rest)})

        if recurso == "/inventory" and metodo == "PUT":
            items = _cuerpo(evento).get("items")
            if not isinstance(items, list) or not items:
                raise ErrorCliente(400, "Envía items: [{id, stock, vence_en_dias}]")
            if len(items) > 200:
                raise ErrorCliente(400, "Máximo 200 items por solicitud")
            for it in items:
                if not (isinstance(it, dict) and isinstance(it.get("id"), str) and it["id"]
                        and _numero(it.get("stock")) and _numero(it.get("vence_en_dias"))):
                    raise ErrorCliente(400, "Cada item necesita id, stock >= 0 y vence_en_dias >= 0")
                if "costo" in it:
                    it["costo"] = _cifra(it["costo"], "costo del ingrediente", 10_000_000)
            try:
                datos.actualizar_inventario(rest, items)
            except datos._db.meta.client.exceptions.ConditionalCheckFailedException:
                raise ErrorCliente(404, "Algún ingrediente no existe en el inventario") from None
            return respuesta(200, {"actualizados": len(items)})

        if recurso == "/inventory" and metodo == "POST":
            inv = datos.inventario(rest)
            ing = _ingrediente_nuevo(_cuerpo(evento), {i["id"] for i in inv})
            try:
                datos.crear_ingrediente(rest, ing)
            except datos.YaExiste:
                raise ErrorCliente(409, f"El ingrediente {ing['id']} ya existe") from None
            return respuesta(201, {"ingredient": ing})

        if recurso == "/sales" and metodo == "POST":
            c = _cuerpo(evento)
            if not c.get("date"):
                raise ErrorCliente(400, "Envía date (AAAA-MM-DD): las ventas se guardan en un día concreto")
            esc = _escenario({"date": c.get("date")})
            items = c.get("items")
            if not isinstance(items, list) or not items or len(items) > 200 or not all(
                    isinstance(i, dict) and isinstance(i.get("plato_id"), str) and i["plato_id"]
                    and isinstance(i.get("unidades"), int) and not isinstance(i["unidades"], bool)
                    and 0 <= i["unidades"] <= 100000 for i in items):
                raise ErrorCliente(400, "Envía date y items: [{plato_id, unidades}]")
            if esc["fecha"] > _hoy():
                raise ErrorCliente(400, "No se pueden registrar ventas de una fecha futura")
            platos = {p["id"]: p for p in datos.platos(rest)}
            desconocidos = sorted({i["plato_id"] for i in items} - set(platos))
            if desconocidos:
                raise ErrorCliente(400, f"Platos que no existen: {', '.join(desconocidos[:5])}")
            llovio = c.get("lluvia")
            if llovio is not None and not isinstance(llovio, bool):
                raise ErrorCliente(400, "lluvia debe ser true o false")
            raro = c.get("dia_raro")
            if raro is not None and not (isinstance(raro, bool) or (isinstance(raro, str) and len(raro.strip()) <= 80)):
                raise ErrorCliente(400, "dia_raro debe ser true, false o un motivo corto")
            raro = (raro.strip() or "día raro") if isinstance(raro, str) else ("día raro" if raro else None)
            guardadas = datos.guardar_ventas(rest, esc["fecha"], items, raro, bool(llovio))
            # Platos nuevos: cuentan días con ventas hasta llegar a 14 (ver plan.DIAS_PARA_MODELO).
            for pid in {i["plato_id"] for i in items}:
                if es_nuevo(platos[pid]):
                    datos.registrar_dia_venta(rest, pid, esc["fecha"])
            if raro:
                # Un paro, un partido o un día que cerró temprano no enseña: se guarda la venta, no el aprendizaje.
                _olvidar_dia(rest, esc["fecha"], items, platos)
                return respuesta(201, {"guardadas": guardadas, "aprendizaje": [], "dia_raro": raro})
            aprendido = _aprender(rest, esc["fecha"], bool(llovio), items, platos)
            return respuesta(201, {"guardadas": guardadas, "aprendizaje": aprendido})

        if recurso == "/chat" and metodo == "POST":
            from preb.redactar import responder_chat

            c = _cuerpo(evento)
            pregunta = c.get("message")
            if not isinstance(pregunta, str) or not pregunta.strip():
                raise ErrorCliente(400, "Envía message con la pregunta")
            esc_in = c.get("scenario") if isinstance(c.get("scenario"), dict) else {}
            esc = _escenario({"date": esc_in.get("fecha"), **{k: str(esc_in[k]).lower()
                                                               for k in ("lluvia", "festivo", "quincena") if k in esc_in}})
            plan = _plan(rest, esc, redactar=False)
            inv = datos.inventario(rest)
            platos = datos.platos(rest)
            contexto = _contexto_chat(esc, plan, platos, inv)
            historial = c.get("history") if isinstance(c.get("history"), list) else []
            try:
                texto, llamadas = responder_chat(pregunta, historial, contexto, herramientas(platos, inv))
            except Exception as e:  # noqa: BLE001 - Bedrock caído, sin permiso o con límite de uso
                print(f"ERROR Bedrock chat: {e!r}")
                raise ErrorCliente(503, "El asistente no está disponible ahora. Intenta de nuevo en un momento.") from None
            propuestas = validar_propuestas(llamadas, platos, inv, esc, _hoy(), pregunta)
            if not texto and propuestas:
                texto = "Te dejo los cambios abajo para que los confirmes." if len(propuestas) > 1 else (
                    "Te dejo el cambio abajo para que lo confirmes." if propuestas[0]["tipo"] != "escenario"
                    else "Mira cómo cambia el plan:")
            if not texto:
                raise ErrorCliente(503, "El asistente no pudo responder. Intenta con otra pregunta.")
            return respuesta(200, {"answer": texto, "propuestas": propuestas})

        return respuesta(404, {"error": f"No existe {metodo} {recurso}"})
    except ErrorCliente as e:
        return respuesta(e.estado, {"error": str(e)})
    except Exception as e:  # noqa: BLE001
        print(f"ERROR {metodo} {recurso}: {e!r}")
        return respuesta(500, {"error": "Error interno"})
