"""Acceso a DynamoDB. Esquema en docs/datos.md."""
from __future__ import annotations

import os
from decimal import Decimal
from functools import lru_cache

import boto3
from boto3.dynamodb.conditions import Key

_db = boto3.resource("dynamodb")

T_PLATOS = os.environ.get("TABLA_PLATOS", "preb-platos")
T_INVENTARIO = os.environ.get("TABLA_INVENTARIO", "preb-inventario")
T_PREDICCIONES = os.environ.get("TABLA_PREDICCIONES", "preb-predicciones")
T_VENTAS = os.environ.get("TABLA_VENTAS", "preb-ventas")
T_CLIENTES = os.environ.get("TABLA_CLIENTES", "preb-clientes")
RESTAURANTE_DEMO = os.environ.get("RESTAURANTE_DEMO", "rest-001")


def a_python(v):
    """DynamoDB devuelve Decimal; el resto del código trabaja con int y float."""
    if isinstance(v, list):
        return [a_python(x) for x in v]
    if isinstance(v, dict):
        return {k: a_python(x) for k, x in v.items()}
    if isinstance(v, Decimal):
        return int(v) if v == v.to_integral_value() else float(v)
    return v


def a_dynamo(v):
    if isinstance(v, list):
        return [a_dynamo(x) for x in v]
    if isinstance(v, dict):
        return {k: a_dynamo(x) for k, x in v.items()}
    if isinstance(v, float):
        return Decimal(str(v))
    return v


def _consultar(tabla: str, restaurante_id: str, prefijo: str | None = None) -> list[dict]:
    cond = Key("restaurante_id").eq(restaurante_id)
    if prefijo:
        cond = cond & Key("sk").begins_with(prefijo)
    t = _db.Table(tabla)
    items, kwargs = [], {"KeyConditionExpression": cond}
    while True:
        r = t.query(**kwargs)
        items += r["Items"]
        if "LastEvaluatedKey" not in r:
            return a_python(items)
        kwargs["ExclusiveStartKey"] = r["LastEvaluatedKey"]


@lru_cache(maxsize=256)
def restaurante_de_clave(api_key_id: str | None) -> str:
    """Cada clave de API pertenece a un restaurante (tabla preb-clientes). Sin registro: el de la demo."""
    if not api_key_id:
        return RESTAURANTE_DEMO
    try:
        item = _db.Table(T_CLIENTES).get_item(Key={"api_key_id": api_key_id}).get("Item")
    except Exception:  # noqa: BLE001 - si la tabla no existe se usa la demo
        item = None
    return item["restaurante_id"] if item else RESTAURANTE_DEMO


def platos(restaurante_id: str) -> list[dict]:
    salida = []
    for it in _consultar(T_PLATOS, restaurante_id):
        if "receta" not in it:  # registros de prueba sin receta (p. ej. el de Explore AWS)
            continue
        it["id"] = it.pop("plato_id")
        it.pop("restaurante_id", None)
        salida.append(it)
    return sorted(salida, key=lambda p: -p.get("base", 0))


def inventario(restaurante_id: str) -> list[dict]:
    salida = []
    for it in _consultar(T_INVENTARIO, restaurante_id):
        it["id"] = it.pop("ingrediente_id")
        it.pop("restaurante_id", None)
        salida.append(it)
    return sorted(salida, key=lambda i: i["nombre"])


def actualizar_inventario(restaurante_id: str, cambios: list[dict]) -> None:
    t = _db.Table(T_INVENTARIO)
    for c in cambios:
        t.update_item(
            Key={"restaurante_id": restaurante_id, "ingrediente_id": c["id"]},
            UpdateExpression="SET stock = :s, vence_en_dias = :v",
            ConditionExpression="attribute_exists(ingrediente_id)",
            ExpressionAttributeValues={":s": a_dynamo(c["stock"]), ":v": int(c["vence_en_dias"])},
        )


def predicciones(restaurante_id: str, fecha: str) -> dict[str, float]:
    """Predicción de SageMaker guardada por el proceso nocturno: {plato_id: unidades}."""
    try:
        items = _consultar(T_PREDICCIONES, restaurante_id, f"{fecha}#")
    except Exception:  # noqa: BLE001 - todavía no hay predicciones: se usa el modelo base
        return {}
    return {it["plato_id"]: it["unidades"] for it in items}


def guardar_ventas(restaurante_id: str, fecha: str, items: list[dict]) -> int:
    with _db.Table(T_VENTAS).batch_writer() as w:
        for it in items:
            w.put_item(Item={
                "restaurante_id": restaurante_id, "sk": f"{fecha}#{it['plato_id']}",
                "fecha": fecha, "plato_id": it["plato_id"], "unidades": int(it["unidades"]),
            })
    return len(items)
