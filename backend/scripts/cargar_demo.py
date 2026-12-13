"""Carga el restaurante de la demo (seed/demo.json) en DynamoDB.

Uso:  python scripts/cargar_demo.py [--region us-east-2] [--perfil preb]
Escribe los platos con su receta en preb-platos y los ingredientes en preb-inventario.
Se puede correr varias veces: sobrescribe los mismos registros.
"""
import argparse
import json
import pathlib
from decimal import Decimal

import boto3

SEED = pathlib.Path(__file__).resolve().parent.parent / "seed" / "demo.json"


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--region", default="us-east-2")
    ap.add_argument("--perfil", default=None)
    ap.add_argument("--tabla-platos", default="preb-platos")
    ap.add_argument("--tabla-inventario", default="preb-inventario")
    a = ap.parse_args()

    demo = json.loads(SEED.read_text(encoding="utf-8"), parse_float=Decimal)
    rest = demo["restaurante"]["id"]
    db = boto3.Session(profile_name=a.perfil, region_name=a.region).resource("dynamodb")

    with db.Table(a.tabla_platos).batch_writer() as w:
        for p in demo["platos"]:
            item = {k: v for k, v in p.items() if k != "id"}
            w.put_item(Item={"restaurante_id": rest, "plato_id": p["id"], **item})
    with db.Table(a.tabla_inventario).batch_writer() as w:
        for i in demo["ingredientes"]:
            item = {k: v for k, v in i.items() if k != "id"}
            w.put_item(Item={"restaurante_id": rest, "ingrediente_id": i["id"], **item})
    print(f"Listo: {len(demo['platos'])} platos y {len(demo['ingredientes'])} ingredientes para {rest}")


if __name__ == "__main__":
    main()
