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
PLATOS_REAL, CREAR_REAL = datos.platos, datos.crear_plato
datos.platos = lambda _r: [dict(p) for p in DEMO["platos"]]
datos.inventario = lambda _r: [dict(i) for i in INV]
datos.predicciones = lambda _r, _f: {}
datos.restaurante_de_clave = lambda _k: "rest-001"
guardadas = []
datos.guardar_ventas = lambda _r, f, items: guardadas.append((f, items)) or len(items)
creados = []
dias_registrados = []


def _crear(_r, plato, nuevos):
    if any(c[0]["id"] == plato["id"] for c in creados):
        raise datos.YaExiste()
    creados.append((plato, nuevos))


datos.crear_plato = _crear
datos.registrar_dia_venta = lambda _r, pid, f: dias_registrados.append((pid, f))
aprendizajes = {}
datos.guardar_aprendizaje = lambda _r, pid, a: aprendizajes.__setitem__(pid, a)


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


PLATO_NUEVO = {"nombre": "Ajiaco santafereño", "categoria": "Sopa", "precio": 22000, "venta_estimada": 12,
               "receta": [{"ingrediente_id": "papa", "cantidad": 250},
                          {"nuevo": {"nombre": "Guascas", "unidad": "g", "costo": 30000, "compra_minima": 100}, "cantidad": 2}]}


def test_crear_plato():
    estado, r, _ = llamar("POST", "/dishes", cuerpo=PLATO_NUEVO)
    assert estado == 201, r
    p = r["dish"]
    assert p["id"] == "ajiaco-santafereno" and p["base"] == 12 and p["venta_estimada"] == 12
    sopas = [x for x in DEMO["platos"] if x["categoria"] == "Sopa"]
    assert abs(p["efectos"]["lluvia"] - sum(x["efectos"]["lluvia"] for x in sopas) / len(sopas)) <= 0.005
    assert r["ingredientes_nuevos"][0]["id"] == "guascas" and r["ingredientes_nuevos"][0]["stock"] == 0
    assert p["receta"][1] == {"ingrediente_id": "guascas", "cantidad": 2}


def test_crear_plato_valida():
    malo = lambda **k: llamar("POST", "/dishes", cuerpo={**PLATO_NUEVO, **k})[0]  # noqa: E731
    assert llamar("POST", "/dishes", cuerpo={**PLATO_NUEVO, "nombre": "Pollo asado"})[0] == 409  # ya existe
    assert malo(nombre="") == 400 and malo(nombre="¡¡!!") == 400
    assert malo(precio=-1) == 400 and malo(venta_estimada="mucha") == 400 and malo(categoria="Sushi") == 400
    assert malo(nombre="Otro", receta=[]) == 400
    assert malo(nombre="Otro", receta=[{"ingrediente_id": "caviar", "cantidad": 10}]) == 400  # no está en el inventario
    assert malo(nombre="Otro", receta=[{"ingrediente_id": "papa", "cantidad": 0}]) == 400
    assert malo(nombre="Otro", receta=[{"nuevo": {"nombre": "Pollo", "unidad": "g", "costo": 1}, "cantidad": 1}]) == 409
    assert malo(nombre="Otro", receta=[{"nuevo": {"nombre": "Ñame", "unidad": "kg", "costo": 1}, "cantidad": 1}]) == 400
    assert malo(nombre="Otro", receta=[{"ingrediente_id": "papa", "cantidad": 1}, {"ingrediente_id": "papa", "cantidad": 2}]) == 400


def test_ventas_de_platos_que_no_existen_o_futuras():
    assert llamar("POST", "/sales", cuerpo={"date": "2026-12-12", "items": [{"plato_id": "fantasma", "unidades": 3}]})[0] == 400
    assert llamar("POST", "/sales", cuerpo={"date": "2099-01-01", "items": [{"plato_id": "pollo-asado", "unidades": 3}]})[0] == 400


def test_ventas_de_plato_nuevo_cuentan_dias():
    nuevo = {**DEMO["platos"][0], "id": "nuevo", "venta_estimada": 10, "dias_con_venta": 3}
    original = datos.platos
    datos.platos = lambda _r: [dict(p) for p in DEMO["platos"]] + [dict(nuevo)]
    try:
        dias_registrados.clear()
        items = [{"plato_id": "nuevo", "unidades": 9}, {"plato_id": "pollo-asado", "unidades": 20}]
        assert llamar("POST", "/sales", cuerpo={"date": "2026-12-12", "items": items})[0] == 201
        assert dias_registrados == [("nuevo", "2026-12-12")]  # los platos de la demo no se tocan
    finally:
        datos.platos = original


def test_plato_nuevo_ignora_sagemaker_hasta_14_dias():
    nuevo = {**DEMO["platos"][0], "id": "nuevo", "base": 10, "venta_estimada": 10, "dias_con_venta": 13}
    original_p, original_pred = datos.platos, datos.predicciones
    datos.platos = lambda _r: [dict(p) for p in DEMO["platos"]] + [dict(nuevo)]
    datos.predicciones = lambda _r, _f: {"nuevo": 99, "pollo-asado": 40}
    try:
        _, r, _ = llamar("GET", "/forecast", {"date": "2026-12-17", "quincena": "false"})  # jueves: factor 1
        f = {p["plato_id"]: p for p in r["forecast"]}
        assert f["nuevo"]["unidades"] == 10 and "plato nuevo: venta estimada" in f["nuevo"]["motivos"]
        assert f["pollo-asado"]["unidades"] == 40  # la demo sigue usando SageMaker
        nuevo["dias_con_venta"] = 14
        _, r, _ = llamar("GET", "/forecast", {"date": "2026-12-17", "quincena": "false"})
        assert next(p for p in r["forecast"] if p["plato_id"] == "nuevo")["unidades"] == 99
    finally:
        datos.platos, datos.predicciones = original_p, original_pred


def test_datos_convierte_dias_y_usa_transaccion():
    from decimal import Decimal
    fila = {"restaurante_id": "r", "plato_id": "nuevo", "nombre": "N", "base": Decimal(10), "venta_estimada": Decimal(10),
            "dias_venta": {"2026-12-01", "2026-12-02"}, "efectos": {}, "receta": []}
    original = datos._consultar
    datos._consultar = lambda _t, _r: [dict(fila)]
    try:
        p = PLATOS_REAL("r")[0]
        assert p["dias_con_venta"] == 2 and "dias_venta" not in p and json.dumps(p)  # el set no llega al JSON
    finally:
        datos._consultar = original

    class _Cancelada(Exception):
        response = {"CancellationReasons": [{"Code": "None"}, {"Code": "ConditionalCheckFailed"}]}

    llamadas = []

    def transact(**k):
        llamadas.append(k["TransactItems"])
        if len(llamadas) > 1:
            raise _Cancelada()

    cliente = types.SimpleNamespace(transact_write_items=transact,
                                    exceptions=types.SimpleNamespace(TransactionCanceledException=_Cancelada))
    db_original, datos._db = datos._db, types.SimpleNamespace(meta=types.SimpleNamespace(client=cliente))
    try:
        plato = {"id": "x", "nombre": "X", "precio": 1.5, "dias_con_venta": 0}
        CREAR_REAL("r", plato, [{"id": "guascas", "nombre": "Guascas", "unidad": "g"}])
        put_plato, put_ing = (a["Put"] for a in llamadas[0])
        assert put_plato["Item"]["plato_id"] == "x" and put_plato["Item"]["precio"] == Decimal("1.5")
        assert "dias_con_venta" not in put_plato["Item"] and put_ing["Item"]["ingrediente_id"] == "guascas"
        try:
            CREAR_REAL("r", plato, [])
            raise AssertionError("debía fallar")
        except datos.YaExiste:
            pass
    finally:
        datos._db = db_original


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


def test_aprende_de_las_ventas():
    from preb.plan import ajuste_aprendido, pronosticar, escenario_por_defecto
    fecha = "2026-12-10"
    platos = {p["id"]: p for p in DEMO["platos"]}
    esperado = {p["plato_id"]: p["unidades"] for p in pronosticar(list(platos.values()), escenario_por_defecto(fecha))}
    pron = esperado["pollo-asado"]
    estado, r, _ = llamar("POST", "/sales", cuerpo={"date": fecha, "items": [{"plato_id": "pollo-asado", "unidades": pron * 2}]})
    assert estado == 201
    a = r["aprendizaje"][0]
    # vendió el doble: razón 2; con 3 días "neutros" de prior el ajuste es (2 + 3) / 4 = 1.25
    assert a["plato_id"] == "pollo-asado" and a["pronostico"] == pron and a["ajuste"] == 1.25 and a["dias"] == 1
    assert aprendizajes["pollo-asado"] == {fecha: 2.0}

    # El pronóstico siguiente ya trae el ajuste y lo explica.
    original = datos.platos
    datos.platos = lambda _r: [dict(p, aprendizaje={fecha: 2.0}) if p["id"] == "pollo-asado" else dict(p) for p in DEMO["platos"]]
    try:
        estado, f, _ = llamar("GET", "/forecast", {"date": "2026-12-17"})
        pollo = next(p for p in f["forecast"] if p["plato_id"] == "pollo-asado")
        assert "según tus ventas +25%" in pollo["motivos"]
        sin = next(p for p in pronosticar(DEMO["platos"], escenario_por_defecto("2026-12-17")) if p["plato_id"] == "pollo-asado")
        assert pollo["unidades"] == round(sin["unidades"] * 1.25) or abs(pollo["unidades"] - sin["unidades"] * 1.25) <= 1
        # Registrar otra vez el mismo día reemplaza la razón: no cuenta doble.
        estado, r, _ = llamar("POST", "/sales", cuerpo={"date": fecha, "items": [{"plato_id": "pollo-asado", "unidades": pron}]})
        assert aprendizajes["pollo-asado"] == {fecha: 1.0} and r["aprendizaje"][0]["ajuste"] == 1.0
    finally:
        datos.platos = original

    assert llamar("POST", "/sales", cuerpo={"date": fecha, "lluvia": "sí", "items": [{"plato_id": "pollo-asado", "unidades": 3}]})[0] == 400
    # Acotado: una venta absurda no dispara el pronóstico, y nunca baja de la mitad.
    assert ajuste_aprendido({"aprendizaje": {fecha: 4.0}}) == 1.75
    assert ajuste_aprendido({"aprendizaje": {f"2026-11-{d:02d}": 4.0 for d in range(1, 31)}}) == 2.0
    assert ajuste_aprendido({"aprendizaje": {f"2026-11-{d:02d}": 0.25 for d in range(1, 31)}}) == 0.5
    assert ajuste_aprendido({}) == 1.0


def test_ruta_inexistente_y_options():
    assert llamar("GET", "/nada")[0] == 404
    assert llamar("OPTIONS", "/forecast")[0] == 204


if __name__ == "__main__":
    pruebas = [v for k, v in dict(globals()).items() if k.startswith("test_")]
    for t in pruebas:
        t()
    print(f"OK: {len(pruebas)} pruebas de la API")
