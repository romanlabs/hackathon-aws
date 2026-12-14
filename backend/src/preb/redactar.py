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
    "sencillo, en máximo 4 frases, hablándole de tú al dueño. Usa SOLO los números del contexto "
    "(plan, inventario, recetas, precios y lo aprendido de sus ventas); si te preguntan algo que no está ahí, dilo. "
    "No inventes cantidades ni precios y no hagas cuentas nuevas. Si sugieres una promoción, explica qué ingrediente aprovecha. "
    "Herramientas: úsalas SOLO cuando el dueño cuente algo que YA pasó: ajustar_inventario si llegó mercancía, "
    "se dañó o gastó algo, o contó lo que hay; registrar_ventas si dice lo que vendió. Si solo pregunta "
    "(¿qué compro?, ¿cuánto preparo?, ¿cuánto gano?), responde con texto y NO uses herramientas. "
    "Usa ver_escenario solo si pregunta '¿y si…?' o pide ver otro día. Una herramienta por cada cosa que contó, sin extras. "
    "Cuando uses una herramienta, escribe también una frase corta, por ejemplo 'Anoto la llegada del pollo; confírmalo abajo.' "
    "Nunca digas que ya lo guardaste: el dueño lo confirma en una tarjeta. Si el ingrediente o el plato no está en la lista, dilo."
)


def _conversar_con_herramientas(sistema: str, mensajes: list[dict], herramientas: list[dict] | None,
                                max_tokens: int = 500) -> tuple[str, list[dict]]:
    """Devuelve (texto, llamadas a herramientas). Las llamadas NO se ejecutan aquí: son propuestas."""
    args = {"modelId": MODELO, "system": [{"text": sistema}], "messages": mensajes,
            "inferenceConfig": {"maxTokens": max_tokens, "temperature": 0.3}}
    if herramientas:
        args["toolConfig"] = {"tools": herramientas, "toolChoice": {"auto": {}}}
    r = _bedrock.converse(**args)
    texto, llamadas = [], []
    for b in r["output"]["message"]["content"]:
        if "text" in b:
            texto.append(b["text"])
        elif "toolUse" in b:
            llamadas.append({"name": b["toolUse"].get("name"), "input": b["toolUse"].get("input") or {}})
    # Nova escribe a veces su razonamiento entre <thinking>…</thinking>: no es para el dueño.
    limpio = re.sub(r"<thinking>.*?(</thinking>|$)", "", "".join(texto), flags=re.S).strip()
    return limpio, llamadas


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


def _permitidos(*fuentes) -> set[str]:
    """Números que el chat puede escribir: los del contexto y la conversación, también en kg/L y pocos enteros."""
    from preb.plan import cantidad

    nums: set[str] = {str(i) for i in range(11)}  # "2 días", "1 vez": conteos pequeños sin riesgo
    def recorrer(v):
        if isinstance(v, bool):
            return
        if isinstance(v, (int, float)):
            nums.update(_numeros(repr(v)))
            if v >= 100:  # 6000 g también se dice "6 kg"
                nums.update(_numeros(cantidad(v, "g")))
                nums.update(_numeros(str(round(v / 1000, 1))))
        elif isinstance(v, str):
            nums.update(_numeros(v))
        elif isinstance(v, dict):
            for x in v.values():
                recorrer(x)
        elif isinstance(v, (list, tuple)):
            for x in v:
                recorrer(x)
    for f in fuentes:
        recorrer(f)
    return nums


def _inventados(texto: str, permitidos: set[str]) -> set[str]:
    return {n for n in _numeros(texto) if n not in permitidos and n.rstrip("0").rstrip(".") not in permitidos}


def _quitar_frases_con(texto: str, malos: set[str]) -> str:
    frases = re.split(r"(?<=[.!?])\s+", texto)
    return " ".join(f for f in frases if not (_numeros(f) & malos)).strip()


def responder_chat(pregunta: str, historial: list[dict], contexto: dict,
                   herramientas: list[dict] | None = None) -> tuple[str, list[dict]]:
    """Responde con los números del contexto y devuelve también las acciones que propone (sin ejecutarlas)."""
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

    permitidos = _permitidos(contexto, pregunta, [m["texto"] for m in previos])
    respuesta, llamadas = _conversar_con_herramientas(SISTEMA_CHAT, mensajes, herramientas)
    malos = _inventados(respuesta, permitidos)
    if malos:  # inventó un número: un reintento pidiéndole que use solo los del contexto
        aviso = {"role": "user", "content": [{"text": (
            f"Usaste números que no están en el contexto ({', '.join(sorted(malos))}). "
            "Responde otra vez usando solo números que aparecen en el contexto.")}]}
        try:
            otra, otras_llamadas = _conversar_con_herramientas(
                SISTEMA_CHAT, mensajes + [{"role": "assistant", "content": [{"text": respuesta or "…"}]}, aviso], herramientas)
            respuesta, llamadas = otra, (otras_llamadas or llamadas)
        except Exception:  # noqa: BLE001 - si el reintento falla, se limpia la primera respuesta
            pass
        malos = _inventados(respuesta, permitidos)
        if malos:
            print(f"Chat: se quitaron frases con números inventados {sorted(malos)}")
            respuesta = _quitar_frases_con(respuesta, malos)
    return respuesta, llamadas
