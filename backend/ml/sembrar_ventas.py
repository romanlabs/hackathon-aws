"""Carga ventas SIMULADAS de las últimas semanas del restaurante demo, para que la página de
Estadísticas tenga datos en la demo del hackathon.

Usa el mismo generador del entrenamiento (patrones de Bogotá: día de la semana, quincena,
festivos, lluvia y temporada) con otra semilla. Cada fila queda marcada simulado=true y el
portal lo dice en la página. No reemplaza ventas reales: si ese día y plato ya tienen una
venta, se deja.

    python ml/sembrar_ventas.py --perfil preb --dias 42
"""
from __future__ import annotations

import argparse
import json
import sys
from datetime import date, timedelta, timezone, datetime
from pathlib import Path

AQUI = Path(__file__).resolve().parent
sys.path.insert(0, str(AQUI))

from entrenar import FESTIVOS, LLUVIA_MES, generar  # noqa: E402

COLOMBIA = timezone(timedelta(hours=-5))


def filas_simuladas(platos: list[dict], hoy: date, dias: int, semilla: int = 11) -> list[dict]:
    """Ventas por día y plato desde hoy-dias hasta ayer, con la lluvia de cada día."""
    crudas = generar(platos, hasta=hoy, dias=dias, semilla=semilla)
    inicio = hoy - timedelta(days=dias)
    salida = []
    for n, fila in enumerate(crudas):
        d = inicio + timedelta(days=n // len(platos))
        p = platos[n % len(platos)]
        salida.append({"fecha": d.isoformat(), "plato_id": p["id"], "unidades": int(fila[0]), "lluvia": bool(fila[-1])})
    return salida


def main() -> None:
    import boto3

    ap = argparse.ArgumentParser()
    ap.add_argument("--perfil", default=None)
    ap.add_argument("--region", default="us-east-2")
    ap.add_argument("--tabla", default="preb-ventas")
    ap.add_argument("--dias", type=int, default=42)
    a = ap.parse_args()

    demo = json.loads((AQUI.parent / "seed" / "demo.json").read_text(encoding="utf-8"))
    rest, platos = demo["restaurante"]["id"], demo["platos"]
    hoy = datetime.now(COLOMBIA).date()
    filas = filas_simuladas(platos, hoy, a.dias)

    tabla = boto3.Session(profile_name=a.perfil, region_name=a.region).resource("dynamodb").Table(a.tabla)
    existentes, kw = set(), {"KeyConditionExpression": boto3.dynamodb.conditions.Key("restaurante_id").eq(rest)}
    while True:
        r = tabla.query(ProjectionExpression="sk", **kw)
        existentes |= {i["sk"] for i in r["Items"]}
        if "LastEvaluatedKey" not in r:
            break
        kw["ExclusiveStartKey"] = r["LastEvaluatedKey"]

    nuevas = 0
    with tabla.batch_writer() as w:
        for f in filas:
            sk = f"{f['fecha']}#{f['plato_id']}"
            if sk in existentes:
                continue
            w.put_item(Item={"restaurante_id": rest, "sk": sk, "fecha": f["fecha"], "plato_id": f["plato_id"],
                             "unidades": f["unidades"], "lluvia": f["lluvia"], "simulado": True})
            nuevas += 1
    print(f"{nuevas} ventas simuladas cargadas ({len(filas) - nuevas} ya existían) del "
          f"{filas[0]['fecha']} al {filas[-1]['fecha']}")


if __name__ == "__main__":
    main()


__all__ = ["filas_simuladas", "FESTIVOS", "LLUVIA_MES"]
