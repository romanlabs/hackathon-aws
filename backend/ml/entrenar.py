"""Pronóstico de demanda de PreB con Amazon SageMaker (XGBoost integrado).

Pasos (todo en la cuenta de AWS del perfil indicado, nada queda encendido al terminar):
  1. Genera un año de ventas simuladas del restaurante demo con patrones reales de Bogotá:
     día de la semana, fin de semana, quincena, festivos de Colombia, lluvia, temporada de
     diciembre y "cuesta de enero".
  2. Entrena un modelo XGBoost en SageMaker (training job, contenedor integrado de AWS).
  3. Predice con SageMaker Batch Transform la venta normal de cada plato para los próximos días
     (sin lluvia, festivo ni quincena: esos efectos los aplica la API como simulador encima).
  4. Guarda las predicciones en la tabla preb-predicciones, que la API ya consulta.

Uso:  python ml/entrenar.py --perfil preb [--dias 60]
"""
from __future__ import annotations

import argparse
import csv
import io
import json
import math
import random
import sys
import time
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal
from pathlib import Path

import boto3

AQUI = Path(__file__).resolve().parent
SEMILLA = AQUI.parent / "seed" / "demo.json"
REGION = "us-east-2"
IMAGEN = "257758044811.dkr.ecr.us-east-2.amazonaws.com/sagemaker-xgboost:1.7-1"
ROL = "preb-sagemaker"
FACTOR_DIA = [1.0, 0.85, 0.9, 0.95, 1.0, 1.1, 1.0]  # 0 = domingo, igual que plan.py
QUINCENA = {14, 15, 16, 29, 30, 31, 1}
FESTIVOS = {  # Colombia (Ley Emiliani)
    "2025-12-08", "2025-12-25", "2026-01-01", "2026-01-12", "2026-03-23", "2026-04-02", "2026-04-03",
    "2026-05-01", "2026-05-18", "2026-06-08", "2026-06-15", "2026-06-29", "2026-07-20", "2026-08-07",
    "2026-08-17", "2026-10-12", "2026-11-02", "2026-11-16", "2026-12-08", "2026-12-25",
    "2027-01-01", "2027-01-11",
}
LLUVIA_MES = {1: .25, 2: .3, 3: .45, 4: .6, 5: .6, 6: .4, 7: .35, 8: .35, 9: .45, 10: .6, 11: .6, 12: .35}


def temporada(d: date) -> float:
    """Bogotá se vacía en fiestas: alta en la primera quincena de diciembre, baja hasta mediados de enero."""
    if d.month == 12 and d.day <= 20:
        return 1.08
    if (d.month == 12 and d.day >= 24) or (d.month == 1 and d.day <= 12):
        return 0.78
    if d.month == 1:
        return 0.9
    return 1.0


def rasgos(i_plato: int, plato: dict, d: date, festivo: int, quincena: int, lluvia: int) -> list[float]:
    # Sin un contador de días: con fechas futuras el árbol las confundiría con las últimas del historial.
    dow = (d.weekday() + 1) % 7
    return [i_plato, plato["base"], dow, int(dow in (0, 6)), d.month, d.day, festivo, quincena, lluvia]


def generar(platos: list[dict], hasta: date, dias: int = 365, semilla: int = 7) -> list[list[float]]:
    rnd = random.Random(semilla)
    filas = []
    inicio = hasta - timedelta(days=dias)
    for n in range(dias):
        d = inicio + timedelta(days=n)
        dow = (d.weekday() + 1) % 7
        fest = int(d.isoformat() in FESTIVOS)
        quin = int(d.day in QUINCENA)
        lluv = int(rnd.random() < LLUVIA_MES[d.month])
        for i, p in enumerate(platos):
            e = p["efectos"]
            m = p["base"] * FACTOR_DIA[dow] * temporada(d)
            if dow in (0, 6):
                m *= e["fin_de_semana"]
            if fest:
                m *= e["festivo"]
            if quin:
                m *= e["quincena"]
            if lluv:
                m *= e["lluvia"]
            y = max(0, round(rnd.gauss(m, math.sqrt(m) * 1.1)))
            filas.append([y, *rasgos(i, p, d, fest, quin, lluv)])
    return filas


def a_csv(filas: list[list[float]]) -> bytes:
    b = io.StringIO()
    csv.writer(b, lineterminator="\n").writerows(filas)
    return b.getvalue().encode()


def asegurar_rol(iam, cuenta: str) -> str:
    try:
        return iam.get_role(RoleName=ROL)["Role"]["Arn"]
    except iam.exceptions.NoSuchEntityException:
        pass
    confianza = {"Version": "2012-10-17", "Statement": [
        {"Effect": "Allow", "Principal": {"Service": "sagemaker.amazonaws.com"}, "Action": "sts:AssumeRole"}]}
    arn = iam.create_role(RoleName=ROL, AssumeRolePolicyDocument=json.dumps(confianza),
                          Description="PreB: entrenamiento y batch transform de SageMaker")["Role"]["Arn"]
    iam.attach_role_policy(RoleName=ROL, PolicyArn="arn:aws:iam::aws:policy/AmazonSageMakerFullAccess")
    print("Rol creado; esperando a que IAM lo propague…")
    time.sleep(15)
    return arn


def esperar(fn, nombre: str, campo: str) -> dict:
    while True:
        r = fn()
        estado = r[campo]
        if estado in ("Completed", "Failed", "Stopped"):
            if estado != "Completed":
                sys.exit(f"{nombre}: {estado} · {r.get('FailureReason', '')}")
            return r
        print(f"  {nombre}: {estado}…")
        time.sleep(30)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--perfil", default=None)
    ap.add_argument("--dias", type=int, default=60, help="días a predecir desde mañana")
    ap.add_argument("--tabla", default="preb-predicciones")
    a = ap.parse_args()

    demo = json.loads(SEMILLA.read_text(encoding="utf-8"))
    rest, platos = demo["restaurante"]["id"], demo["platos"]
    ses = boto3.Session(profile_name=a.perfil, region_name=REGION)
    cuenta = ses.client("sts").get_caller_identity()["Account"]
    s3, sm = ses.client("s3"), ses.client("sagemaker")
    cubeta = f"sagemaker-preb-{cuenta}-{REGION}"
    try:
        s3.head_bucket(Bucket=cubeta)
    except Exception:  # noqa: BLE001
        s3.create_bucket(Bucket=cubeta, CreateBucketConfiguration={"LocationConstraint": REGION})
    rol = asegurar_rol(ses.client("iam"), cuenta)

    # 1. Datos: un año hasta hoy (hora de Colombia); últimos 30 días para validar.
    hoy = (datetime.now(timezone.utc) - timedelta(hours=5)).date()
    filas = generar(platos, hoy)
    corte = len(filas) - 30 * len(platos)
    s3.put_object(Bucket=cubeta, Key="datos/train/train.csv", Body=a_csv(filas[:corte]))
    s3.put_object(Bucket=cubeta, Key="datos/validation/validation.csv", Body=a_csv(filas[corte:]))
    print(f"Datos: {len(filas)} filas ({len(platos)} platos × 365 días) en s3://{cubeta}/datos/")

    # 2. Entrenamiento
    sello = datetime.now(timezone.utc).strftime("%Y%m%d-%H%M%S")
    trabajo = f"preb-xgb-{sello}"
    canal = lambda nombre: {"ChannelName": nombre, "ContentType": "text/csv", "DataSource": {"S3DataSource": {
        "S3DataType": "S3Prefix", "S3Uri": f"s3://{cubeta}/datos/{nombre}/", "S3DataDistributionType": "FullyReplicated"}}}
    sm.create_training_job(
        TrainingJobName=trabajo, RoleArn=rol,
        AlgorithmSpecification={"TrainingImage": IMAGEN, "TrainingInputMode": "File"},
        HyperParameters={"objective": "reg:squarederror", "num_round": "400", "max_depth": "6", "eta": "0.08",
                         "subsample": "0.9", "colsample_bytree": "0.9", "eval_metric": "mae", "early_stopping_rounds": "30"},
        InputDataConfig=[canal("train"), canal("validation")],
        OutputDataConfig={"S3OutputPath": f"s3://{cubeta}/modelos/"},
        ResourceConfig={"InstanceType": "ml.m5.xlarge", "InstanceCount": 1, "VolumeSizeInGB": 5},
        StoppingCondition={"MaxRuntimeInSeconds": 1800},
        Tags=[{"Key": "proyecto", "Value": "preb"}],
    )
    print(f"Entrenando {trabajo} en SageMaker…")
    r = esperar(lambda: sm.describe_training_job(TrainingJobName=trabajo), "entrenamiento", "TrainingJobStatus")
    metricas = {m["MetricName"]: round(m["Value"], 2) for m in r.get("FinalMetricDataList", [])}
    print("Métricas:", metricas)

    # 3. Batch Transform: venta normal de cada plato para los próximos días
    sm.create_model(ModelName=trabajo, ExecutionRoleArn=rol,
                    PrimaryContainer={"Image": IMAGEN, "ModelDataUrl": r["ModelArtifacts"]["S3ModelArtifacts"]})
    futuro, claves = [], []
    for k in range(1, a.dias + 1):
        d = hoy + timedelta(days=k)
        for i, p in enumerate(platos):
            futuro.append(rasgos(i, p, d, 0, 0, 0))
            claves.append((d.isoformat(), p["id"]))
    s3.put_object(Bucket=cubeta, Key=f"prediccion/{trabajo}/entrada.csv", Body=a_csv(futuro))
    sm.create_transform_job(
        TransformJobName=trabajo, ModelName=trabajo,
        TransformInput={"DataSource": {"S3DataSource": {"S3DataType": "S3Prefix",
                        "S3Uri": f"s3://{cubeta}/prediccion/{trabajo}/entrada.csv"}},
                        "ContentType": "text/csv", "SplitType": "Line"},
        TransformOutput={"S3OutputPath": f"s3://{cubeta}/prediccion/{trabajo}/salida/", "AssembleWith": "Line"},
        TransformResources={"InstanceType": "ml.m5.large", "InstanceCount": 1},
        Tags=[{"Key": "proyecto", "Value": "preb"}],
    )
    print("Prediciendo con Batch Transform…")
    esperar(lambda: sm.describe_transform_job(TransformJobName=trabajo), "batch transform", "TransformJobStatus")
    salida = s3.get_object(Bucket=cubeta, Key=f"prediccion/{trabajo}/salida/entrada.csv.out")["Body"].read().decode()
    valores = [float(x) for x in salida.replace(",", "\n").split()]
    assert len(valores) == len(claves), (len(valores), len(claves))

    # 4. DynamoDB
    expira = int(time.time()) + 90 * 86400
    tabla = ses.resource("dynamodb").Table(a.tabla)
    with tabla.batch_writer(overwrite_by_pkeys=["restaurante_id", "sk"]) as w:
        for (f, pid), v in zip(claves, valores):
            w.put_item(Item={"restaurante_id": rest, "sk": f"{f}#{pid}", "plato_id": pid, "fecha": f,
                             "unidades": Decimal(str(round(max(0.0, v), 2))), "modelo": trabajo, "expira": expira})
    print(f"Listo: {len(valores)} predicciones ({a.dias} días) en {a.tabla}. Modelo: {trabajo}. MAE validación: {metricas.get('validation:mae')}")


if __name__ == "__main__":
    main()
