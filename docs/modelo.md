# Modelo de pronóstico

PreB predice cuántas porciones de cada plato se venden en un día. El entrenamiento y la predicción los hace [`backend/ml/entrenar.py`](../backend/ml/entrenar.py) en la cuenta de AWS del perfil indicado.

## Datos simulados

No hay ventas reales de un restaurante: el script genera **365 días** para los 15 platos del restaurante demo (`rest-001`, definido en [`backend/seed/demo.json`](../backend/seed/demo.json)), con semilla fija (7). La venta de cada día es `base × día de la semana × temporada` y se multiplica por los efectos del plato cuando aplican (fin de semana, festivo, quincena, lluvia). Luego se agrega ruido gaussiano.

Patrones incluidos: día de la semana, quincena, festivos de Colombia, lluvia según el mes de Bogotá, temporada alta en la primera quincena de diciembre y "cuesta de enero".

Como los datos son sintéticos, **el modelo aprende las reglas que escribimos nosotros**. Sirve para demostrar el flujo completo, no para afirmar precisión sobre un restaurante real.

## Rasgos (9)

Índice del plato, `base` del plato, día de la semana, si es fin de semana, mes, día del mes, festivo, quincena y lluvia. No se usa un contador de días: con fechas futuras el árbol las confundiría con las últimas del historial.

## Entrenamiento

- Contenedor integrado de SageMaker: XGBoost `1.7-1` (`sagemaker-xgboost:1.7-1`, us-east-2).
- Instancia `ml.m5.xlarge`, tope de 30 minutos.
- Hiperparámetros: `reg:squarederror`, 400 rondas, `max_depth` 6, `eta` 0,08, `subsample` 0,9, `colsample_bytree` 0,9, `early_stopping_rounds` 30.
- Los últimos 30 días van a validación; el resto a entrenamiento. Los datos se guardan en `s3://sagemaker-preb-<cuenta>-us-east-2/datos/`.
- Rol de IAM `preb-sagemaker`: el script lo crea si no existe.

## Predicción por lotes

Con **Batch Transform** (`ml.m5.large`) se predice la venta normal de cada plato para los próximos 60 días (`--dias`), **sin** lluvia, festivo ni quincena. Esos efectos los aplica la API encima, para que el simulador "¿Y si…?" funcione. Las predicciones se guardan en `preb-predicciones` con `modelo` y `expira` (90 días). Ver [ADR 0002](decisiones/0002-sagemaker-por-lotes.md).

## Métricas

**MAE de validación: 4,07 porciones** (error absoluto medio sobre los últimos 30 días simulados).

## Limitaciones

- Datos simulados: la métrica mide qué tan bien se recuperan las reglas del simulador, no la demanda real.
- Un solo restaurante; el índice del plato solo vale para los platos del `demo.json`.
- No incluye clima real, eventos ni promociones propias.
- La tabla de festivos está fija en el código hasta enero de 2027.
- Las predicciones cubren 60 días; después la API vuelve a `base × factor del día`.

## Aprendizaje con el uso

El modelo de SageMaker se entrena con datos simulados, así que no conoce cada restaurante. Para corregirlo sin reentrenar, cada venta que se registra en `POST /sales` se compara con el pronóstico de ese día:

```
razón_d   = vendido / pronosticado                    (acotada entre 0,25 y 4; últimas 8 semanas)
peso_d    = 0,97 ^ (días desde la venta más reciente)  (lo de hace 3 semanas pesa la mitad)
general   = (Σ peso·razón + 3) / (Σ peso + 3)          (3 días neutros)
del_día   = (Σ peso·razón de ese día de la semana + 2·general) / (Σ peso de ese día + 2)
pronóstico = venta normal × del_día × lluvia × festivo × quincena     (ajuste acotado entre 0,5 y 2)
```

- **Días buenos y malos de cada restaurante:** si los sábados vende 40% más de lo esperado y los lunes 20% menos, PreB aprende los dos por separado. Con pocos sábados registrados manda el ajuste general; con más sábados, el de los sábados.
- **Un día aislado mueve poco:** un jueves que vende el doble sube el siguiente jueves 50% y los demás días 25%; una racha de varias semanas mueve más.
- **Lo reciente pesa más**, así que PreB se adapta si el restaurante cambia (nuevo menú, nueva competencia, temporada).
- **Días raros:** el dueño marca "día raro" (paro, partido, evento, cerró temprano). La venta se guarda marcada, pero no enseña.
- **La lluvia** se informa al registrar, para no confundir "vendí más sopa porque llovió" con "vendo más sopa".

La lógica está en `ajuste_aprendido` (`backend/src/preb/plan.py`) y en `ajusteAprendido` (`portal/src/lib/plan.ts`); `backend/tests/casos_plan.json` comprueba que den lo mismo. Con meses de ventas reales, el paso siguiente es reentrenar el modelo con ellas (abajo).

## Cómo reentrenar

```bash
cd backend
python ml/entrenar.py --perfil preb --dias 60
```

Necesita `boto3` y credenciales con permisos de S3, IAM, SageMaker y DynamoDB. Tarda varios minutos y cobra por los jobs; al terminar no queda nada encendido. Para otros restaurantes hay que reemplazar el simulador por sus ventas reales (tabla `preb-ventas`) y revisar los rasgos.
