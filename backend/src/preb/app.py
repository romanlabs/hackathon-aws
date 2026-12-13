"""Lambda detrás de API Gateway: todas las rutas /v1 de PreB."""
from __future__ import annotations

import json
import math
import os
import re
from datetime import datetime, timedelta, timezone

from preb import datos
from preb.plan import calcular_plan, escenario_por_defecto, pronosticar

COLOMBIA = timezone(timedelta(hours=-5))
ORIGEN = os.environ.get("CORS_ORIGEN", "*")
REDACTAR = os.environ.get("REDACTAR_CON_BEDROCK", "true") == "true"
_FECHA = re.compile(r"^\d{4}-\d{2}-\d{2}$")
_cache_redaccion: dict[str, dict] = {}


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

        if recurso == "/dishes" and metodo == "GET":
            return respuesta(200, {"dishes": datos.platos(rest)})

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
            try:
                datos.actualizar_inventario(rest, items)
            except datos._db.meta.client.exceptions.ConditionalCheckFailedException:
                raise ErrorCliente(404, "Algún ingrediente no existe en el inventario") from None
            return respuesta(200, {"actualizados": len(items)})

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
            return respuesta(201, {"guardadas": datos.guardar_ventas(rest, esc["fecha"], items)})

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
            nombres = {p["id"]: p["nombre"] for p in datos.platos(rest)}
            contexto = {
                "fecha": esc["fecha"], "escenario": esc, "totales": plan["totales"],
                "pronostico": [{"plato": nombres.get(p["plato_id"]), "porciones": p["unidades"],
                                "rango": [p["minimo"], p["maximo"]], "motivos": p["motivos"]} for p in plan["pronostico"]],
                "acciones": [{k: a[k] for k in ("que", "cuanto", "por_que")} for a in plan["acciones"]],
                "compras": plan["compras"], "sobrantes": plan["sobrantes"],
                "inventario": [{k: i[k] for k in ("id", "nombre", "unidad", "stock", "vence_en_dias")} for i in inv],
            }
            historial = c.get("history") if isinstance(c.get("history"), list) else []
            try:
                respuesta_chat = responder_chat(pregunta, historial, contexto)
            except Exception as e:  # noqa: BLE001 - Bedrock caído, sin permiso o con límite de uso
                print(f"ERROR Bedrock chat: {e!r}")
                raise ErrorCliente(503, "El asistente no está disponible ahora. Intenta de nuevo en un momento.") from None
            if not respuesta_chat:
                raise ErrorCliente(503, "El asistente no pudo responder. Intenta con otra pregunta.")
            return respuesta(200, {"answer": respuesta_chat})

        return respuesta(404, {"error": f"No existe {metodo} {recurso}"})
    except ErrorCliente as e:
        return respuesta(e.estado, {"error": str(e)})
    except Exception as e:  # noqa: BLE001
        print(f"ERROR {metodo} {recurso}: {e!r}")
        return respuesta(500, {"error": "Error interno"})
