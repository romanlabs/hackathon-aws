"""Amazon Bedrock: redacta las acciones y responde el chat SIN inventar cantidades.

El plan (números) lo calcula plan.py. Aquí Bedrock solo reescribe el texto, y se valida que
cada número que escriba ya exista en el plan. Si no cumple, se reintenta una vez y luego se
deja el texto de plantilla.
"""
from __future__ import annotations

import json
import os
import re

import boto3

MODELO = os.environ.get("MODELO_BEDROCK", "us.amazon.nova-lite-v1:0")
_bedrock = boto3.client("bedrock-runtime")

_NUM = re.compile(r"\d+(?:[.,]\d+)*")

SISTEMA_ACCIONES = (
    "Eres PreB, el copiloto de un restaurante pequeño en Colombia. Recibes acciones ya calculadas "
    "con sus cantidades. Reescribe 'que' y 'por_que' de cada acción en español sencillo, cálido y "
    "directo, como le hablarías al dueño a las 6 de la mañana. Reglas: no cambies, agregues ni "
    "calcules números; usa solo los que vienen en la acción. 'que' máximo 8 palabras, 'por_que' "
    "máximo 25 palabras. Háblale siempre de tú al dueño (tienes, necesitas, vendes), nunca en "
    "plural ni 'nosotros'. 'que' empieza con verbo en imperativo (Compra, Prepara, Ofrece). Frases "
    "cortas y naturales; no uses pronombres pegados como 'promuévelas' ni 'promovénoslas'. Responde SOLO un arreglo JSON con objetos {\"ref\", \"que\", \"por_que\"} en "
    "el mismo orden."
)

SISTEMA_CHAT = (
    "Eres PreB, el copiloto de demanda de un restaurante pequeño en Colombia. Respondes en español "
    "sencillo, en máximo 4 frases, hablándole de tú al dueño. Usa SOLO los números del plan y del inventario que vienen en el "
    "contexto; si te preguntan algo que no está ahí, dilo. No inventes cantidades ni precios. "
    "Si sugieres una promoción, explica qué ingrediente aprovecha."
)


def _conversar(sistema: str, mensajes: list[dict], max_tokens: int = 600) -> str:
    r = _bedrock.converse(
        modelId=MODELO,
        system=[{"text": sistema}],
        messages=mensajes,
        inferenceConfig={"maxTokens": max_tokens, "temperature": 0.3},
    )
    return "".join(b.get("text", "") for b in r["output"]["message"]["content"])


_MILES = re.compile(r"^\d{1,3}(\.\d{3})+(,\d+)?$")


def _normal(n: str) -> str:
    """'1.500' (miles) → '1500'; '1,5' y '1.5' (decimales) → '1.5'; '60' → '60'."""
    if _MILES.match(n):
        return n.replace(".", "").replace(",", ".")
    return n.replace(",", ".")


def _numeros(texto: str) -> set[str]:
    return {_normal(n) for n in _NUM.findall(texto)}


def _extraer_json(texto: str):
    inicio, fin = texto.find("["), texto.rfind("]")
    if inicio < 0 or fin < 0:
        raise ValueError("sin JSON")
    return json.loads(texto[inicio:fin + 1])


def _valida(originales: list[dict], nuevas) -> bool:
    if not isinstance(nuevas, list) or len(nuevas) != len(originales):
        return False
    for o, n in zip(originales, nuevas):
        if not isinstance(n, dict) or n.get("ref") != o["ref"]:
            return False
        if not isinstance(n.get("que"), str) or not isinstance(n.get("por_que"), str):
            return False
        if not n["que"].strip() or not n["por_que"].strip() or len(n["que"]) > 200 or len(n["por_que"]) > 500:
            return False
        permitidos = _numeros(o["que"] + " " + o["por_que"] + " " + o["cuanto"])
        if not _numeros(n["que"] + " " + n["por_que"]) <= permitidos:
            return False  # inventó un número
    return True


def redactar_acciones(plan: dict) -> dict:
    acciones = plan["acciones"]
    if not acciones:
        return plan
    entrada = json.dumps([{k: a[k] for k in ("ref", "tipo", "que", "cuanto", "por_que")} for a in acciones],
                         ensure_ascii=False)
    mensajes = [{"role": "user", "content": [{"text": entrada}]}]
    for _ in range(2):  # un intento y un reintento
        try:
            nuevas = _extraer_json(_conversar(SISTEMA_ACCIONES, mensajes))
        except Exception:  # noqa: BLE001 - Bedrock caído o JSON inválido: se reintenta
            continue
        if _valida(acciones, nuevas):
            plan["acciones"] = [{**o, "que": n["que"].strip(), "por_que": n["por_que"].strip()}
                                for o, n in zip(acciones, nuevas)]
            plan["redactado_por"] = "bedrock"
            return plan
    return plan  # queda el texto de plantilla


def responder_chat(pregunta: str, historial: list[dict], contexto: dict) -> str:
    previos = [m for m in historial[-7:] if isinstance(m, dict) and isinstance(m.get("texto"), str)
               and m["texto"].strip() and m.get("rol") in ("usuario", "copiloto")]
    # El portal manda la pregunta actual como último mensaje del historial: no se repite.
    if previos and previos[-1]["rol"] == "usuario" and previos[-1]["texto"].strip() == pregunta.strip():
        previos = previos[:-1]
    mensajes = []
    for m in previos[-6:]:
        rol = "user" if m["rol"] == "usuario" else "assistant"
        if mensajes and mensajes[-1]["role"] == rol:
            continue
        mensajes.append({"role": rol, "content": [{"text": m["texto"][:1000]}]})
    if mensajes and mensajes[0]["role"] != "user":
        mensajes = mensajes[1:]
    if mensajes and mensajes[-1]["role"] == "user":
        mensajes = mensajes[:-1]
    texto = f"Contexto (JSON):\n{json.dumps(contexto, ensure_ascii=False)}\n\nPregunta: {pregunta[:1000]}"
    mensajes.append({"role": "user", "content": [{"text": texto}]})
    return _conversar(SISTEMA_CHAT, mensajes, max_tokens=400).strip()
