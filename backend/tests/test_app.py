"""Pruebas de la Lambda sin AWS: boto3 se reemplaza por objetos falsos."""
import json
import pathlib
import sys
import types

AQUI = pathlib.Path(__file__).parent
sys.path.insert(0, str(AQUI.parent / "src"))

# ---- boto3 falso ----
class _BedrockFalso:
    respuestas: list[str] = []

    def converse(self, **_):
        texto = self.respuestas.pop(0) if self.respuestas else "[]"
        return {"output": {"message": {"content": [{"text": texto}]}}}


bedrock = _BedrockFalso()
boto3_falso = types.ModuleType("boto3")
boto3_falso.resource = lambda *_a, **_k: types.SimpleNamespace(meta=None, Table=None)
boto3_falso.client = lambda *_a, **_k: bedrock
cond = types.ModuleType("boto3.dynamodb.conditions")
cond.Key = lambda *_a, **_k: None
sys.modules.update({"boto3": boto3_falso, "boto3.dynamodb": types.ModuleType("boto3.dynamodb"),
                    "boto3.dynamodb.conditions": cond})

from preb import app, datos, redactar  # noqa: E402

DEMO = json.loads((AQUI.parent / "seed" / "demo.json").read_text(encoding="utf-8"))
INV = [dict(i) for i in DEMO["ingredientes"]]
datos.platos = lambda _r: [dict(p) for p in DEMO["platos"]]
datos.inventario = lambda _r: [dict(i) for i in INV]
datos.predicciones = lambda _r, _f: {}
datos.restaurante_de_clave = lambda _k: "rest-001"
guardadas = []
datos.guardar_ventas = lambda _r, f, items: guardadas.append((f, items)) or len(items)


def llamar(metodo, recurso, q=None, cuerpo=None):
    r = app.manejar({"httpMethod": metodo, "resource": recurso, "queryStringParameters": q,
                     "body": json.dumps(cuerpo) if cuerpo is not None else None,
                     "requestContext": {"identity": {"apiKeyId": "k1"}}})
    return r["statusCode"], json.loads(r["body"]), r["headers"]


def test_forecast_con_lluvia_sube_el_sancocho():
    _, seco, _ = llamar("GET", "/forecast", {"date": "2026-12-14", "lluvia": "false"})
    _, lluvia, h = llamar("GET", "/forecast", {"date": "2026-12-14", "lluvia": "true"})
    u = lambda r, pid: next(p["unidades"] for p in r["forecast"] if p["plato_id"] == pid)  # noqa: E731
    assert u(lluvia, "sancocho") > u(seco, "sancocho")
    assert seco["escenario"]["quincena"] is True  # el 14 es quincena por defecto
    assert h["access-control-allow-origin"]


def test_fecha_invalida():
    assert llamar("GET", "/forecast", {"date": "14/12/2026"})[0] == 400
    assert llamar("GET", "/forecast", {"date": "2026-02-30"})[0] == 400


def test_recomendaciones_redactadas_por_bedrock():
    _, plan, _ = llamar("GET", "/recommendations", {"date": "2026-12-14", "redactar": "false"})
    nuevas = [{"ref": a["ref"], "que": "Hoy toca: " + a["que"], "por_que": a["por_que"]} for a in plan["acciones"]]
    bedrock.respuestas = ["Aquí va:\n" + json.dumps(nuevas)]
    _, plan2, _ = llamar("GET", "/recommendations", {"date": "2026-12-14"})
    assert plan2["redactado_por"] == "bedrock"
    assert plan2["acciones"][0]["que"].startswith("Hoy toca")
    assert plan2["acciones"][0]["cuanto"] == plan["acciones"][0]["cuanto"]  # la cantidad no la toca la IA


def test_si_bedrock_inventa_un_numero_queda_la_plantilla():
    _, plan, _ = llamar("GET", "/recommendations", {"date": "2026-12-15", "redactar": "false"})
    malas = [{"ref": a["ref"], "que": a["que"] + " (unos 999)", "por_que": a["por_que"]} for a in plan["acciones"]]
    bedrock.respuestas = [json.dumps(malas), json.dumps(malas)]
    _, plan2, _ = llamar("GET", "/recommendations", {"date": "2026-12-15"})
    assert plan2["redactado_por"] == "plantilla"
    assert plan2["acciones"] == plan["acciones"]


def test_inventario_valida_entrada():
    assert llamar("PUT", "/inventory", cuerpo={"items": [{"id": "pollo", "stock": -1, "vence_en_dias": 1}]})[0] == 400
    assert llamar("PUT", "/inventory", cuerpo={})[0] == 400


def test_ventas():
    estado, r, _ = llamar("POST", "/sales", cuerpo={"date": "2026-12-13", "items": [{"plato_id": "pollo-asado", "unidades": 25}]})
    assert estado == 201 and r["guardadas"] == 1 and guardadas[-1][0] == "2026-12-13"
    assert llamar("POST", "/sales", cuerpo={"date": "2026-12-13", "items": [{"plato_id": "x", "unidades": "mucho"}]})[0] == 400


def test_chat_usa_bedrock():
    bedrock.respuestas = ["Compra 8 kg de pollo."]
    estado, r, _ = llamar("POST", "/chat", cuerpo={"message": "¿qué compro?", "history": [{"rol": "usuario", "texto": "¿qué compro?"}],
                                                   "scenario": {"fecha": "2026-12-14", "lluvia": True}})
    assert estado == 200 and r["answer"] == "Compra 8 kg de pollo."
    assert llamar("POST", "/chat", cuerpo={"message": ""})[0] == 400


def test_entradas_raras_no_revientan():
    assert llamar("PUT", "/inventory", cuerpo={"items": [{"id": "pollo", "stock": float("inf"), "vence_en_dias": 1}]})[0] == 400
    assert llamar("PUT", "/inventory", cuerpo={"items": [{"id": "pollo", "stock": True, "vence_en_dias": 1}]})[0] == 400
    assert llamar("POST", "/sales", cuerpo={"items": [{"plato_id": "pollo-asado", "unidades": 3}]})[0] == 400  # sin date
    assert llamar("POST", "/sales", cuerpo={"date": "2026-12-13", "items": [{"plato_id": "a", "unidades": True}]})[0] == 400
    bedrock.respuestas = ["ok"]
    assert llamar("POST", "/chat", cuerpo={"message": "hola", "scenario": "raro", "history": ["x", None, 3, {"rol": "copiloto"}]})[0] == 200


def test_chat_si_bedrock_falla_da_503():
    def falla(**_):
        raise RuntimeError("sin cuota")
    original, bedrock.converse = bedrock.converse, falla
    try:
        assert llamar("POST", "/chat", cuerpo={"message": "hola"})[0] == 503
    finally:
        bedrock.converse = original


def test_validacion_de_numeros_acepta_porcentajes_y_rechaza_inventados():
    o = [{"ref": "x", "que": "Compra pollo", "cuanto": "8 kg · $112.000", "por_que": "Con lluvia +5% necesitas 7,5 kg."}]
    bien = [{"ref": "x", "que": "Compra pollo", "por_que": "Sube 5% por lluvia: necesitas 7.5 kg."}]
    assert redactar._valida(o, bien)
    assert not redactar._valida(o, [{**bien[0], "por_que": "Sube 6% por lluvia."}])
    assert not redactar._valida(o, [{**bien[0], "por_que": ""}])


def test_ruta_inexistente_y_options():
    assert llamar("GET", "/nada")[0] == 404
    assert llamar("OPTIONS", "/forecast")[0] == 204


if __name__ == "__main__":
    pruebas = [v for k, v in dict(globals()).items() if k.startswith("test_")]
    for t in pruebas:
        t()
    print(f"OK: {len(pruebas)} pruebas de la API")
