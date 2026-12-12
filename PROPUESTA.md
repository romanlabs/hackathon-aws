# Redacta API: versión mejorada para el hackatón

Basada en la idea de Sergio. Nombre provisional. Entrega: 14 de diciembre de 2026, 23:59 (UTC-6).

**La API que te dice qué se rompe en tu propuesta cuando el cliente cambia de idea.**

La API es el producto; el mini CRM solo la demuestra.

## Problema
Una empresa de software cotiza y luego escribe a mano la propuesta y el alcance. Cuando cambia el plazo o el precio, alguien corrige un documento y olvida el otro. Pedirle todo de nuevo a una IA tampoco lo resuelve: reescribe partes que ya estaban aprobadas y puede alterar cifras.

Es una hipótesis: falta confirmarla con 3 equipos que vendan proyectos.

## El momento estrella
El cliente escribe: *"quitemos la app y agreguemos pagos"*. Antes de tocar un documento, Redacta muestra:

- **Conflicto:** las notificaciones push necesitan la app, y el alcance aún las promete.
- **En cadena:** las campañas automáticas necesitan las notificaciones.
- **Aviso:** cambiaron los módulos, pero nadie confirmó el plazo.
- **Efecto:** en el ejemplo, se reescriben 2 de 7 secciones; el total se recalcula por código.

El cambio no se aplica hasta resolver los conflictos. La IA interpreta el mensaje y propone los cambios; la persona los confirma y el código calcula las consecuencias.

## El resultado: un documento que se firma
- **Antes de firmar:** la propuesta y el alcance se actualizan.
- **Después de firmar:** el acuerdo no se reescribe. Redacta genera una **orden de cambio** de una página con lo que sale, lo que entra, lo que cae por dependencia, el nuevo total, el nuevo plazo y las firmas.

Cliente objetivo: empresas con proyectos medianos. No apunta a trabajos de una página ni a proyectos gigantes, que ya usan herramientas de requisitos.

## La idea técnica: compilar documentos
El proyecto se trata como código fuente y los documentos como su resultado.

1. **Ficha:** única fuente de datos. Cada dato guarda su valor, la cita de la cotización y si fue confirmado.
2. **La IA no escribe datos.** Redacta con marcadores: `El proyecto se entregará en {{plazo}}`. El código pone el valor.
3. **Cada sección declara de qué datos depende.**
4. **Al cambiar un dato, el código decide:**

| Caso | Ejemplo | Qué pasa | Llamadas a la IA |
|---|---|---|---|
| Solo valor | Plazo de 8 a 10 semanas | Se reemplaza el marcador | 0 |
| Cambia el sentido | Se agrega un módulo de pagos | Se reescriben solo las secciones que dependen de los módulos | Solo esas |
| No depende | Presentación de la empresa | No se toca | 0 |

5. **Revisor sin IA:** si el texto trae una cifra, fecha o monto fuera de un marcador, la sección se rechaza y se reintenta.
6. **Lo que falta se pregunta.** Un dato sin fuente sale como "Por definir".

## Frente a las alternativas
| Opción | Límite |
|---|---|
| Plantillas (PandaDoc, Docupilot, DocuGenerate) | Necesitan los datos ya ordenados y no redactan |
| Pedirlo directo a un modelo | Puede cambiar cifras y reescribe todo en cada ajuste |
| **Redacta** | Redacta, fija los datos por código y actualiza solo lo necesario |

## Cómo responde a cada criterio
| Criterio | Evidencia que verá el jurado |
|---|---|
| Impacto, 25 % | Caso real de un proyecto que cambió y prueba de 10 minutos con una agencia o freelancer |
| Innovación, 25 % | Conflictos en cadena, cero IA en cambios simples y tabla comparativa medida |
| AWS, 35 % | Flujo visible en Step Functions, infraestructura como código con SAM, permisos mínimos, límites de uso y costo por cambio en CloudWatch |
| Funcional, 15 % | Demo pública con proyecto precargado, pruebas automáticas, README y video de 4:30 |

## Estado
- [x] Mapa interactivo y orden de cambio en el navegador (`npm run web`). Interpretación por reglas, sin IA.
- [x] Núcleo: consecuencias, marcadores y revisor (`npm test`, `npm run demo`). El redactor es simulado.
- [ ] Extracción, interpretación del mensaje y redacción con Bedrock.
- [ ] API e infraestructura en AWS.
- [ ] Mini CRM y Word.
- [ ] Comparación medida.
- [ ] Prueba con una persona externa.

## Qué entra
- Mensaje del cliente convertido en cambios que la persona confirma.
- Cotización en texto o PDF digital.
- Ficha editable con preguntas de huecos y cita de origen.
- Dos documentos: propuesta y alcance, en pantalla y en Word.
- Vista previa del cambio, con conflictos y avisos.
- Mini CRM de ejemplo que consume la API.
- Contrato OpenAPI.

Qué no entra: webhooks, plantillas por empresa, portal, cobro, WAF, PDF escaneado, otros documentos.

## API
| Ruta | Qué hace |
|---|---|
| `POST /v1/projects` | Recibe la cotización e inicia la extracción |
| `GET /v1/projects/{id}` | Estado, ficha y preguntas |
| `POST /v1/projects/{id}/interpret` | Convierte el mensaje del cliente en cambios propuestos, sin aplicarlos |
| `PATCH /v1/projects/{id}` | Cambia datos; con `?preview=true` solo muestra qué se afectaría |
| `POST /v1/projects/{id}/documents` | Genera los documentos |
| `GET /v1/projects/{id}/documents` | Secciones, versiones y enlace al Word |

## Arquitectura en AWS
| Servicio | Para qué |
|---|---|
| Amplify Hosting | Mini CRM |
| API Gateway | API con llaves y límites de uso |
| Lambda | Endpoints, mapa de dependencias, revisor y Word |
| Step Functions | Extraer, validar y redactar secciones en paralelo con reintentos |
| Bedrock | Leer la cotización y redactar con marcadores |
| DynamoDB | Fichas, secciones y versiones |
| S3 | Cotizaciones y documentos |
| CloudWatch | Tokens y tiempo por operación: de aquí sale la tabla comparativa |

## La prueba para el video
3 cotizaciones ficticias y 10 cambios, 5 de ellos con conflictos preparados. Se compara Redacta contra pedirle al mismo modelo que regenere todo:
- tokens y segundos por cambio;
- secciones modificadas que no debían cambiar;
- cifras que no coinciden con la ficha;
- conflictos encontrados, omitidos y falsas alarmas.

Se publican los resultados que salgan, también los malos.

## Video (máximo 5 minutos; apuntar a 4:30)
1. 0:00 "Este cliente canceló la app. La propuesta todavía se la promete."
2. 0:20 La cotización se convierte en ficha y documentos; Step Functions en vivo.
3. 1:15 El cliente escribe: "quitemos la app y agreguemos pagos".
4. 1:35 Aparecen los conflictos en cadena; se resuelven y solo cambian las secciones afectadas.
5. 2:35 Cambio de plazo: se actualiza sin llamar a la IA.
6. 2:55 Tabla comparativa con resultados reales.
7. 3:25 Arquitectura en AWS, una llamada a la API y costo por cambio.
8. 4:10 Opinión de quien la probó y cierre.

## Reparto propuesto
| Día | Roman | Sergio |
|---|---|---|
| 12 | Bedrock probado, extracción e interpretación del mensaje | Repo, API base desplegada, web en Amplify |
| 13 | Redacción con Bedrock y Step Functions | Pantallas de ficha, documentos y vista previa; Word |
| 14 mañana | Prueba comparativa y correcciones | OpenAPI, README y diagrama |
| 14 tarde | Pruebas finales y repo público | Video y entrega |

Sin funciones nuevas desde el mediodía del 14. Si hay retraso se recorta en este orden: PDF (queda texto), OpenAPI interactivo, preguntas de huecos. Los conflictos, los marcadores y el revisor no se tocan.

## Riesgos
| Riesgo | Respuesta |
|---|---|
| Sin acceso a Bedrock | Comprobarlo hoy, antes de programar |
| Los marcadores dejan frases raras | El valor incluye la unidad ("10 semanas") y se revisan los textos de prueba |
| Una sección no declara bien su dependencia | Las dependencias se deducen de los marcadores usados y se completan con una lista fija por sección |
| El sistema no conoce una dependencia | La IA propone las dependencias al crear la ficha y la persona las confirma; la prueba mide las omitidas |
| La IA menciona algo con un sinónimo | Cada elemento guarda alias; un sinónimo no registrado puede pasar, y se dice en el README |
| Parecido con "Reunión en vivo" | Código, prompts y esquemas nuevos; preguntar en Discord si hay duda |

## Por confirmar
- [ ] Sergio aprueba esta versión.
- [ ] Acceso a Bedrock y alerta de presupuesto.
- [ ] Inscribirlo en el reto Copilotos inteligentes.
