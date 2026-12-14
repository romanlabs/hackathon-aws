"""Acceso a DynamoDB. Esquema en docs/datos.md."""
from __future__ import annotations

import os
from decimal import Decimal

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


_clientes: dict[str, str] = {}


def restaurante_de_clave(api_key_id: str | None) -> str:
    """Cada clave de API pertenece a un restaurante (tabla preb-clientes). Sin registro: el de la demo.

    Solo se guarda en memoria la respuesta que salió de la tabla; si DynamoDB falló un momento
    no se recuerda el restaurante de la demo para esa clave.
    """
    if not api_key_id:
        return RESTAURANTE_DEMO
    if api_key_id in _clientes:
        return _clientes[api_key_id]
    try:
        item = _db.Table(T_CLIENTES).get_item(Key={"api_key_id": api_key_id}).get("Item")
    except Exception:  # noqa: BLE001 - si la tabla no existe se usa la demo
        return RESTAURANTE_DEMO
    rest = item["restaurante_id"] if item else RESTAURANTE_DEMO
    if len(_clientes) < 256:
        _clientes[api_key_id] = rest
    return rest


def _num(v, defecto: float) -> float:
    return v if isinstance(v, (int, float)) and not isinstance(v, bool) and v == v else defecto


def platos(restaurante_id: str) -> list[dict]:
    salida = []
    for it in _consultar(T_PLATOS, restaurante_id):
        if "receta" not in it:  # registros de prueba sin receta (p. ej. el de Explore AWS)
            continue
        it["id"] = it.pop("plato_id")
        it.pop("restaurante_id", None)
        # Valores por defecto para que un registro incompleto no tumbe el plan.
        it.setdefault("nombre", it["id"])
        it["precio"] = _num(it.get("precio"), 0)
        it["base"] = _num(it.get("base"), 0)
        efectos = it.get("efectos") if isinstance(it.get("efectos"), dict) else {}
        it["efectos"] = {k: _num(efectos.get(k), 1) for k in ("lluvia", "festivo", "quincena", "fin_de_semana")}
        # Platos creados con POST /dishes: el string set dias_venta se entrega como conteo.
        dias = it.pop("dias_venta", None)
        if "venta_estimada" in it:
            it["venta_estimada"] = _num(it["venta_estimada"], it["base"])
            it["dias_con_venta"] = len(dias) if isinstance(dias, (set, list)) else 0
        # Aprendizaje con el uso: {fecha: vendido/pronosticado}. Se descartan valores que no son números.
        apr = it.get("aprendizaje")
        apr = {str(f): _num(r, 1) for f, r in apr.items()} if isinstance(apr, dict) else {}
        if apr:
            it["aprendizaje"] = apr
        else:
            it.pop("aprendizaje", None)
        it["receta"] = [{"ingrediente_id": l["ingrediente_id"], "cantidad": _num(l.get("cantidad"), 0)}
                        for l in (it["receta"] if isinstance(it["receta"], list) else [])
                        if isinstance(l, dict) and "ingrediente_id" in l]
        salida.append(it)
    return sorted(salida, key=lambda p: (-p["base"], p["id"]))


def inventario(restaurante_id: str) -> list[dict]:
    salida = []
    for it in _consultar(T_INVENTARIO, restaurante_id):
        it["id"] = it.pop("ingrediente_id")
        it.pop("restaurante_id", None)
        it.setdefault("nombre", it["id"])
        if it.get("unidad") not in ("g", "ml", "und"):
            it["unidad"] = "und"
        it["stock"] = max(0, _num(it.get("stock"), 0))
        it["vence_en_dias"] = _num(it.get("vence_en_dias"), 99)
        it["costo"] = _num(it.get("costo"), 0)
        it["compra_minima"] = _num(it.get("compra_minima"), 1) or 1
        salida.append(it)
    return sorted(salida, key=lambda i: (i["nombre"], i["id"]))


def actualizar_inventario(restaurante_id: str, cambios: list[dict]) -> None:
    t = _db.Table(T_INVENTARIO)
    for c in cambios:
        valores = {":s": a_dynamo(c["stock"]), ":v": int(c["vence_en_dias"])}
        expr = "SET stock = :s, vence_en_dias = :v"
        if "costo" in c:  # el precio del proveedor cambia: se puede actualizar
            valores[":c"] = a_dynamo(c["costo"])
            expr += ", costo = :c"
        t.update_item(
            Key={"restaurante_id": restaurante_id, "ingrediente_id": c["id"]},
            UpdateExpression=expr,
            ConditionExpression="attribute_exists(ingrediente_id)",
            ExpressionAttributeValues=valores,
        )


def crear_ingrediente(restaurante_id: str, ing: dict) -> None:
    t = _db.Table(T_INVENTARIO)
    try:
        t.put_item(
            Item=a_dynamo({**{k: v for k, v in ing.items() if k != "id"}, "restaurante_id": restaurante_id, "ingrediente_id": ing["id"]}),
            ConditionExpression="attribute_not_exists(ingrediente_id)",
        )
    except t.meta.client.exceptions.ConditionalCheckFailedException:
        raise YaExiste() from None


def predicciones(restaurante_id: str, fecha: str) -> dict[str, float]:
    """Predicción de SageMaker guardada por el proceso nocturno: {plato_id: unidades}."""
    try:
        items = _consultar(T_PREDICCIONES, restaurante_id, f"{fecha}#")
    except Exception:  # noqa: BLE001 - todavía no hay predicciones: se usa el modelo base
        return {}
    return {it["plato_id"]: max(0, it["unidades"]) for it in items
            if isinstance(it.get("unidades"), (int, float)) and "plato_id" in it}


def guardar_ventas(restaurante_id: str, fecha: str, items: list[dict], dia_raro: str | None = None,
                   lluvia: bool = False) -> int:
    # overwrite_by_pkeys: si el mismo plato viene dos veces en la tanda, gana el último (DynamoDB lo rechazaría).
    # dia_raro queda en la venta para que un reentrenamiento futuro también pueda excluir ese día.
    with _db.Table(T_VENTAS).batch_writer(overwrite_by_pkeys=["restaurante_id", "sk"]) as w:
        for it in items:
            fila = {"restaurante_id": restaurante_id, "sk": f"{fecha}#{it['plato_id']}",
                    "fecha": fecha, "plato_id": it["plato_id"], "unidades": int(it["unidades"])}
            if dia_raro:
                fila["dia_raro"] = dia_raro
            if lluvia:
                fila["lluvia"] = True
            w.put_item(Item=fila)
    return len(items)


def ventas_entre(restaurante_id: str, desde: str, hasta: str) -> list[dict]:
    """Ventas registradas entre dos fechas (incluidas): [{fecha, plato_id, unidades, dia_raro?, lluvia?}]."""
    cond = Key("restaurante_id").eq(restaurante_id) & Key("sk").between(f"{desde}#", f"{hasta}#\uffff")
    t = _db.Table(T_VENTAS)
    items, kwargs = [], {"KeyConditionExpression": cond}
    while True:
        r = t.query(**kwargs)
        items += r["Items"]
        if "LastEvaluatedKey" not in r:
            break
        kwargs["ExclusiveStartKey"] = r["LastEvaluatedKey"]
    return [v for v in a_python(items) if isinstance(v.get("unidades"), (int, float)) and "plato_id" in v and "fecha" in v]


class YaExiste(Exception):
    """El plato o un ingrediente nuevo ya estaba en la tabla (condición de la transacción)."""


def crear_plato(restaurante_id: str, plato: dict, ingredientes_nuevos: list[dict]) -> None:
    """Guarda el plato y sus ingredientes nuevos en una sola transacción: o entran todos o ninguno."""
    p = {k: v for k, v in plato.items() if k not in ("id", "dias_con_venta")}
    acciones = [{"Put": {
        "TableName": T_PLATOS,
        "Item": a_dynamo({**p, "restaurante_id": restaurante_id, "plato_id": plato["id"]}),
        "ConditionExpression": "attribute_not_exists(plato_id)",
    }}]
    for ing in ingredientes_nuevos:
        i = {k: v for k, v in ing.items() if k != "id"}
        acciones.append({"Put": {
            "TableName": T_INVENTARIO,
            "Item": a_dynamo({**i, "restaurante_id": restaurante_id, "ingrediente_id": ing["id"]}),
            "ConditionExpression": "attribute_not_exists(ingrediente_id)",
        }})
    cliente = _db.meta.client  # el cliente del recurso acepta tipos de Python (serializa solo)
    try:
        cliente.transact_write_items(TransactItems=acciones)
    except cliente.exceptions.TransactionCanceledException as e:
        if any(r.get("Code") == "ConditionalCheckFailed" for r in e.response.get("CancellationReasons", [])):
            raise YaExiste() from None
        raise


def registrar_dia_venta(restaurante_id: str, plato_id: str, fecha: str) -> None:
    """Suma la fecha al set dias_venta del plato. Un set: registrar dos veces el mismo día no cuenta doble."""
    _db.Table(T_PLATOS).update_item(
        Key={"restaurante_id": restaurante_id, "plato_id": plato_id},
        UpdateExpression="ADD dias_venta :d",
        ConditionExpression="attribute_exists(plato_id)",
        ExpressionAttributeValues={":d": {fecha}},
    )


def guardar_aprendizaje(restaurante_id: str, plato_id: str, aprendizaje: dict[str, float]) -> None:
    """Reemplaza el mapa {fecha: vendido/pronosticado} del plato (ya recortado a los últimos días)."""
    _db.Table(T_PLATOS).update_item(
        Key={"restaurante_id": restaurante_id, "plato_id": plato_id},
        UpdateExpression="SET aprendizaje = :a",
        ConditionExpression="attribute_exists(plato_id)",
        ExpressionAttributeValues={":a": a_dynamo(aprendizaje)},
    )
