"""Pruebas de la Lambda sin AWS: boto3 se reemplaza por objetos falsos."""
import json
from datetime import date, timedelta
import pathlib
import sys
import types

AQUI = pathlib.Path(__file__).parent
sys.path.insert(0, str(AQUI.parent / "src"))

# ---- boto3 falso ----
class _BedrockFalso:
    respuestas: list[str] = []

    def converse(self, **_):
        r = self.respuestas.pop(0) if self.respuestas else "[]"
        contenido = r if isinstance(r, list) else [{"text": r}]  # lista: bloques de texto y toolUse
        return {"output": {"message": {"content": contenido}}}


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
datos.guardar_ventas = lambda _r, f, items, raro=None, lluvia=False: guardadas.append((f, items, raro)) or len(items)
creados = []
dias_registrados = []


def _crear(_r, plato, nuevos):
    if any(c[0]["id"] == plato["id"] for c in creados):
        raise datos.YaExiste()
    creados.append((plato, nuevos))


datos.crear_plato = _crear
ingredientes_creados, inventario_guardado = [], []
datos.crear_ingrediente = lambda _r, ing: ingredientes_creados.append(ing)
datos.actualizar_inventario = lambda _r, items: inventario_guardado.extend(items)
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


def test_crear_ingrediente_y_cambiar_costo():
    estado, r, _ = llamar("POST", "/inventory", cuerpo={"nombre": "Aguacate Hass", "unidad": "und", "costo": 2500, "stock": 12})
    assert estado == 201, r
    assert r["ingredient"]["id"] == "aguacate-hass" and r["ingredient"]["stock"] == 12 and ingredientes_creados[-1]["costo"] == 2500
    assert llamar("POST", "/inventory", cuerpo={"nombre": "Pollo", "unidad": "g", "costo": 1})[0] == 409  # ya existe
    assert llamar("POST", "/inventory", cuerpo={"nombre": "Ñame", "unidad": "kg", "costo": 1})[0] == 400
    assert llamar("POST", "/inventory", cuerpo={"nombre": "Ñame", "unidad": "g", "costo": -5})[0] == 400
    assert llamar("POST", "/inventory", cuerpo={"unidad": "g", "costo": 5})[0] == 400
    # El costo es opcional en PUT; si viene, se valida y se guarda.
    assert llamar("PUT", "/inventory", cuerpo={"items": [{"id": "pollo", "stock": 1000, "vence_en_dias": 2, "costo": 16000}]})[0] == 200
    assert inventario_guardado[-1]["costo"] == 16000
    assert llamar("PUT", "/inventory", cuerpo={"items": [{"id": "pollo", "stock": 1000, "vence_en_dias": 2, "costo": "caro"}]})[0] == 400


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


def _herr(nombre, entrada):
    return {"toolUse": {"toolUseId": "t1", "name": nombre, "input": entrada}}


def test_chat_propone_cambios_sin_guardarlos():
    inv_antes = [dict(i) for i in INV]
    bedrock.respuestas = [[{"text": "<thinking>sumar pollo</thinking>Te propongo sumarlo al inventario."},
                           _herr("ajustar_inventario", {"ingrediente_id": "pollo", "operacion": "sumar", "cantidad": 5, "unidad": "kg"})]]
    estado, r, _ = llamar("POST", "/chat", cuerpo={"message": "llegaron 5 kg de pollo"})
    assert estado == 200 and r["answer"] == "Te propongo sumarlo al inventario."
    p = r["propuestas"][0]
    assert p["tipo"] == "inventario" and p["datos"] == {"id": "pollo", "antes": 9000, "stock": 14000}
    assert p["texto"] == "Pollo: 9 kg → 14 kg"
    assert [dict(i) for i in INV] == inv_antes  # nada se guardó

    # Solo herramienta, sin texto: la respuesta la pone el código.
    bedrock.respuestas = [[_herr("registrar_ventas", {"items": [{"plato_id": "pollo-asado", "unidades": 30}, {"plato_id": "inventado", "unidades": 3}]})]]
    estado, r, _ = llamar("POST", "/chat", cuerpo={"message": "hoy vendí 30 pollos"})
    assert estado == 200 and r["answer"] == "Te dejo el cambio abajo para que lo confirmes."
    v = r["propuestas"][0]
    assert v["tipo"] == "ventas" and v["datos"]["items"] == [{"plato_id": "pollo-asado", "unidades": 30}]
    assert v["datos"]["fecha"] == app._hoy() and not v["datos"]["lluvia"]

    bedrock.respuestas = [[{"text": "Mira el plan con lluvia."}, _herr("ver_escenario", {"lluvia": True})]]
    estado, r, _ = llamar("POST", "/chat", cuerpo={"message": "¿y si llueve?", "scenario": {"fecha": "2026-12-17"}})
    e = r["propuestas"][0]
    assert e["tipo"] == "escenario" and e["datos"]["lluvia"] is True and e["datos"]["fecha"] == "2026-12-17"


def test_chat_descarta_propuestas_invalidas():
    from preb.propuestas import validar
    inv = [dict(i) for i in INV]
    pls = [dict(p) for p in DEMO["platos"]]
    esc = {"fecha": "2026-12-17", "lluvia": False, "festivo": False, "quincena": False}
    malas = [
        {"name": "ajustar_inventario", "input": {"ingrediente_id": "mojarra", "operacion": "sumar", "cantidad": 2, "unidad": "kg"}},  # se cuenta por unidad
        {"name": "ajustar_inventario", "input": {"ingrediente_id": "pollo", "operacion": "restar", "cantidad": 50, "unidad": "kg"}},  # queda negativo
        {"name": "ajustar_inventario", "input": {"ingrediente_id": "caviar", "operacion": "sumar", "cantidad": 1, "unidad": "kg"}},
        {"name": "ajustar_inventario", "input": {"ingrediente_id": "pollo", "operacion": "sumar", "cantidad": True, "unidad": "kg"}},
        {"name": "registrar_ventas", "input": {"fecha": "2099-01-01", "items": [{"plato_id": "pollo-asado", "unidades": 3}]}},
        {"name": "registrar_ventas", "input": {"items": [{"plato_id": "pollo-asado", "unidades": -3}]}},
        {"name": "ver_escenario", "input": {}},  # igual al actual
        {"name": "borrar_todo", "input": {}},
    ]
    assert validar(malas, pls, inv, esc, "2026-12-14") == []
    # Una pregunta no cambia datos; con ventas no se cuela un escenario.
    sumar = {"name": "ajustar_inventario", "input": {"ingrediente_id": "pollo", "operacion": "sumar", "cantidad": 1, "unidad": "kg"}}
    lluvia = {"name": "ver_escenario", "input": {"lluvia": True}}
    venta = {"name": "registrar_ventas", "input": {"items": [{"plato_id": "pollo-asado", "unidades": 3}]}}
    assert validar([sumar], pls, inv, esc, "2026-12-14", "¿Qué tengo que comprar?") == []
    assert [p["tipo"] for p in validar([sumar, lluvia], pls, inv, esc, "2026-12-14", "¿y si llueve?")] == ["escenario"]
    restar = {"name": "ajustar_inventario", "input": {"ingrediente_id": "pollo", "operacion": "restar", "cantidad": 1, "unidad": "kg"}}
    r = validar([venta, lluvia, restar], pls, inv, esc, "2026-12-14", "vendí 3 pollos, llovió")
    assert [p["tipo"] for p in r] == ["ventas"] and r[0]["datos"]["lluvia"] is True
    fijar = validar([{"name": "ajustar_inventario", "input": {"ingrediente_id": "mojarra", "operacion": "fijar", "cantidad": n, "unidad": "und"}}
                     for n in (10, 10, 11, 12, 13, 14)], pls, inv, esc, "2026-12-14")
    assert [p["datos"]["stock"] for p in fijar] == [10, 11, 12]  # sin repetidas y máximo 3 propuestas


def test_chat_no_deja_numeros_inventados():
    # Primer intento inventa 937; el reintento usa números del contexto.
    bedrock.respuestas = ["Compra 937 kg de pollo.", "Compra lo de la lista de compras."]
    estado, r, _ = llamar("POST", "/chat", cuerpo={"message": "¿qué compro?"})
    assert estado == 200 and r["answer"] == "Compra lo de la lista de compras."
    # Si insiste, se quita la frase con el número inventado.
    bedrock.respuestas = ["Mañana vendes bien. Vas a ganar $987.654 extra.", "Mañana vendes bien. Vas a ganar $987.654 extra."]
    estado, r, _ = llamar("POST", "/chat", cuerpo={"message": "¿cuánto gano?"})
    assert estado == 200 and r["answer"] == "Mañana vendes bien."
    # Los números del contexto sí pasan, también en kg: el inventario tiene 9000 g de pollo.
    bedrock.respuestas = ["Tienes 9 kg de pollo."]
    assert llamar("POST", "/chat", cuerpo={"message": "¿cuánto pollo hay?"})[1]["answer"] == "Tienes 9 kg de pollo."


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
        # 2026-12-10 fue jueves: el jueves siguiente sube más (+50%) que un viernes (+25%, el ajuste general).
        estado, f, _ = llamar("GET", "/forecast", {"date": "2026-12-17"})
        pollo = next(p for p in f["forecast"] if p["plato_id"] == "pollo-asado")
        assert "según tus ventas +50%" in pollo["motivos"]
        sin = next(p for p in pronosticar(DEMO["platos"], escenario_por_defecto("2026-12-17")) if p["plato_id"] == "pollo-asado")
        assert abs(pollo["unidades"] - sin["unidades"] * 1.5) <= 1
        estado, f, _ = llamar("GET", "/forecast", {"date": "2026-12-18"})
        assert "según tus ventas +25%" in next(p for p in f["forecast"] if p["plato_id"] == "pollo-asado")["motivos"]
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
    assert ajuste_aprendido({}) == 1.0 and ajuste_aprendido({}, "2026-12-19") == 1.0


def test_dia_raro_no_ensena():
    original = datos.platos
    datos.platos = lambda _r: [dict(p, aprendizaje={"2026-12-10": 2.0, "2026-12-09": 1.2}) if p["id"] == "pollo-asado" else dict(p)
                               for p in DEMO["platos"]]
    aprendizajes.clear()
    try:
        estado, r, _ = llamar("POST", "/sales", cuerpo={"date": "2026-12-10", "dia_raro": "Partido de Colombia",
                                                        "items": [{"plato_id": "pollo-asado", "unidades": 3}]})
        assert estado == 201 and r["aprendizaje"] == [] and r["dia_raro"] == "Partido de Colombia"
        assert guardadas[-1][2] == "Partido de Colombia"            # la venta sí se guarda, marcada
        assert aprendizajes["pollo-asado"] == {"2026-12-09": 1.2}  # y ese día deja de enseñar
        assert llamar("POST", "/sales", cuerpo={"date": "2026-12-10", "dia_raro": 5, "items": [{"plato_id": "pollo-asado", "unidades": 3}]})[0] == 400
        assert llamar("POST", "/sales", cuerpo={"date": "2026-12-10", "dia_raro": True, "items": [{"plato_id": "pollo-asado", "unidades": 3}]})[1]["dia_raro"] == "día raro"
    finally:
        datos.platos = original


def test_estadisticas():
    hoy = date.fromisoformat(app._hoy())
    f1, f2, f3 = ((hoy - timedelta(days=n)).isoformat() for n in (1, 2, 3))
    filas = [{"fecha": f1, "plato_id": "pollo-asado", "unidades": 30}, {"fecha": f1, "plato_id": "limonada-coco", "unidades": 10},
             {"fecha": f2, "plato_id": "pollo-asado", "unidades": 20},
             {"fecha": f3, "plato_id": "pollo-asado", "unidades": 2, "dia_raro": "Paro"},
             {"fecha": f3, "plato_id": "no-existe", "unidades": 99}]
    consultas = []
    original = datos.ventas_entre
    datos.ventas_entre = lambda _r, d, h: consultas.append((d, h)) or [dict(f) for f in filas]
    try:
        estado, r, _ = llamar("GET", "/stats", {"days": "7"})
        assert estado == 200 and consultas[-1] == ((hoy - timedelta(days=6)).isoformat(), hoy.isoformat())
        precio = {p["id"]: p["precio"] for p in DEMO["platos"]}
        assert r["totales"]["porciones"] == 62 and r["totales"]["dias_con_ventas"] == 3
        assert r["totales"]["ingresos"] == 52 * precio["pollo-asado"] + 10 * precio["limonada-coco"]
        assert [d["fecha"] for d in r["dias"]] == [f3, f2, f1] and r["dias"][0]["dia_raro"] == "Paro"
        assert r["platos"][0] == {"plato_id": "pollo-asado", "nombre": next(p["nombre"] for p in DEMO["platos"] if p["id"] == "pollo-asado"),
                                  "porciones": 52, "ingresos": 52 * precio["pollo-asado"]}
        assert r["precision"]["dias"] == 2 and 0 <= r["precision"]["acierto_pct"] <= 100  # el día raro no cuenta
        assert len(r["semana"]) == 7 and r["semana"][0]["dia"] == "lunes"
        assert llamar("GET", "/stats", {"days": "3"})[0] == 400 and llamar("GET", "/stats", {"days": "x"})[0] == 400
        datos.ventas_entre = lambda *_: []
        estado, r, _ = llamar("GET", "/stats")
        assert estado == 200 and r["dias"] == [] and r["precision"] is None and r["totales"]["promedio_diario"] == 0
    finally:
        datos.ventas_entre = original


def test_aprendizaje_por_dia_y_reciente():
    from preb.plan import ajuste_aprendido
    # 4 semanas: los sábados se vende 40% más de lo esperado y los lunes 20% menos; el resto, lo esperado.
    apr = {}
    for semana in range(4):
        for d in range(7):
            f = date(2026, 11, 2) + timedelta(days=semana * 7 + d)  # 2 de noviembre fue lunes
            apr[f.isoformat()] = 1.4 if f.weekday() == 5 else 0.8 if f.weekday() == 0 else 1.0
    plato = {"aprendizaje": apr}
    sabado, lunes, miercoles = ajuste_aprendido(plato, "2026-12-05"), ajuste_aprendido(plato, "2026-11-30"), ajuste_aprendido(plato, "2026-12-02")
    assert sabado >= 1.22 and lunes <= 0.9 and 0.97 <= miercoles <= 1.03, (sabado, lunes, miercoles)
    # Lo reciente pesa más: una racha nueva mueve más que la misma racha hace un mes.
    viejo = {f"2026-11-{d:02d}": (1.5 if d <= 7 else 1.0) for d in range(1, 29)}
    nuevo = {f"2026-11-{d:02d}": (1.5 if d >= 22 else 1.0) for d in range(1, 29)}
    assert ajuste_aprendido({"aprendizaje": nuevo}) > ajuste_aprendido({"aprendizaje": viejo})
    # Solo cuenta lo último: con más de 56 días, los más viejos se olvidan.
    largo = {(date(2026, 9, 1) + timedelta(days=i)).isoformat(): (3.0 if i < 30 else 1.0) for i in range(90)}
    assert ajuste_aprendido({"aprendizaje": largo}) == 1.0


def test_ruta_inexistente_y_options():
    assert llamar("GET", "/nada")[0] == 404
    assert llamar("OPTIONS", "/forecast")[0] == 204


if __name__ == "__main__":
    pruebas = [v for k, v in dict(globals()).items() if k.startswith("test_")]
    for t in pruebas:
        t()
    print(f"OK: {len(pruebas)} pruebas de la API")
