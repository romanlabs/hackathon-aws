# Redacta: ¿es buena idea, existe, es legal?

Consulta: 12-dic-2026. **[H]** hecho con fuente · **[I]** inferencia nuestra · **[N]** no encontrado. No es asesoría legal.

**Respuesta corta:** para el hackatón, sí, con otro mensaje. Como negocio, hoy no hay prueba. Ya existe casi todo, salvo la cadena de dependencias, que no vimos en ninguna herramienta para agencias. Es legal entre empresas si se corrige la orden de cambio.

## 1. Demanda: el problema existe, el tamaño no está probado
- **[H]** PMI 2018: 52 % de los proyectos tuvo cambios de alcance sin control ([PMI](https://www.pmi.org/learning/library/scope-creep-rising-11308)). Muestra: 4.455 profesionales, 447 ejecutivos y 800 directores de PMO, encuestados en oct-2017 ([informe](https://zephrcf.leaddev.com/wp-content/uploads/2020/12/pulse-of-the-profession-2018.pdf)). Es viejo, no es de agencias pequeñas y PMI vende formación. (Leído en extractos; la página bloqueó el acceso.)
- **[H]** Ignition, 22-may-2025, 273 directivos de agencias: 57 % dice perder US$1.000-5.000 al mes y 78 % rara vez o solo a veces cobra lo extra ([fuente](https://www.ignitionapp.com/news/2025-agency-pricing-cashflow-report)). Es EE. UU., autodeclarado, y **Ignition vende facturación para agencias**.
- **[H] En contra:** Jørgensen (Simula, 2018, 70 profesionales): en proyectos ágiles, los que cambiaron más del 30 % de los requisitos tuvieron *más* éxito (31 % frente a 15 %). En no ágiles cayó de 25 % a 0 %, pero con solo 4 casos ([PDF](https://cms.simula.no/sites/default/files/publications/files/promac-2018-mj.pdf)).
- **[I]** Las encuestas hablan de *no cobrar* lo extra, no de *olvidar una dependencia*. Ese dolor es una suposición de Redacta.
- **[N]** Datos de Colombia o Latinoamérica.

## 2. Competencia: el mercado está lleno
| Herramienta | Qué hace | Precio (USD) | ¿Cadena? | ¿Orden desde un mensaje? |
|---|---|---|---|---|
| [Apropo](https://apropo.io/blog/best-proposal-estimation-tools-agencies/) (jul-2026) | Cotiza software por módulos con IA; el cliente quita o pone y cambian precio y plazo; flujo de cambios | [0 / 49 / 99 / 149 al mes](https://apropo.io/pricing) | No lo dice | No lo dice |
| [LimesWorth](https://limesworth.com/) (antes ScopeGuard Pro, 2026) | Compara la solicitud con el acuerdo; calcula precio y plazo; aprobación | 0 / 19 / 29 / 59 al mes | No la menciona | Sí (correo, Slack) |
| [ScopeAuditor](https://dev.to/stephen_sebastian_c85ea2b/stop-working-for-free-i-built-an-ai-that-catches-scope-creep-before-you-do-245m) (jun-2026) | Cita la cláusula; PDF con firma | No publicado; lista de espera | No la menciona | Sí |
| [Kivo](https://github.com/Txxjasss/Kivo), [ScopeLeak](https://github.com/mridul12-cat/ScopeLeak) (oct-2026) | Código abierto: la IA detecta, **el código calcula el precio** | Gratis | No la mencionan | Sí |
| [Salesforce CPQ](https://trailhead.salesforce.com/content/learn/modules/contract-amendments-with-salesforce-cpq/learn-about-pricing-and-bundling-considerations) | Reglas entre productos que siguen vigentes al modificar el contrato | [Desde 150 por usuario](https://www.salesforce.com/sales/revenue-lifecycle-management/pricing/) | **Reglas sí**, manuales | No |

- **[H]** También existen [OverScope](https://www.producthunt.com/products/overscope?launch=overscope), [ScopeGuard](https://scopeguard-pearl.vercel.app/) y al menos cinco repositorios parecidos de ago-nov 2026, alguno de [otro hackatón](https://github.com/joinarun/ChangeOrder).
- **[I]** "Mensaje → orden de cambio" y "la IA no toca las cifras" **ya no son novedad**. Lo distinto es mostrar qué se rompe al *quitar* algo y ajustar propuesta y orden. Es una ventaja estrecha y copiable.
- **[N]** Un producto en español igual, ni uno para agencias que documente la cadena. No los probamos por dentro: que su web no lo diga no es prueba.

## 3. Legal en Colombia
**Entre empresas o profesionales: sí vale.**
- **[H]** Los comerciantes pueden obligarse por escrito, de palabra o por cualquier modo inequívoco, salvo que la ley exija una formalidad ([C. Comercio, art. 824](http://www.secretariasenado.gov.co/senado/basedoc/codigo_comercio_pr025.html)). El contrato solo se cambia por mutuo acuerdo o causa legal ([C. Civil, art. 1602](http://www.secretariasenado.gov.co/senado/basedoc/codigo_civil_pr049.html)).
- **[H]** No se niega validez a un acuerdo por ser electrónico ([Ley 527 de 1999, arts. 5, 14 y 15](http://www.secretariasenado.gov.co/senado/basedoc/ley_0527_1999.html)).
- **[I]** Si el contrato original exige una forma para modificarlo, hay que cumplirla.

**Firmas, de menor a mayor respaldo [I]:**
1. **Imagen escaneada en un PDF.** La Corte Suprema (16-dic-2010, exp. 2004-01074) la admite como firma electrónica, si es confiable y apropiada ([citada en Concepto ICBF 31 de 2020](https://www.icbf.gov.co/sites/default/files/normas/CONCEPTO%2031%20DE%202020.docx)). Es la más fácil de discutir.
2. **Firma a mano y escaneo.** El documento se presume auténtico mientras no lo tachen de falso o lo desconozcan ([CGP, art. 244](http://www.secretariasenado.gov.co/senado/basedoc/ley_1564_2012_pr008.html)).
3. **Firma electrónica** (código, contraseña, biometría): vale como la manuscrita si es confiable. Si las partes pactan el método, se presume válida; quien lo provee debe probar que es seguro ([Decreto 2364 de 2012, arts. 3, 4, 5 y 7](https://normograma.dian.gov.co/dian/compilacion/docs/decreto_2364_2012.htm)).
4. **Firma digital:** es la especie criptográfica; presume la intención de obligarse (Ley 527, art. 28).

**Cuándo cambia:**
- **Estado:** contrato y cambios por escrito; adiciones hasta el 50 % del valor inicial en salarios mínimos ([Ley 80 de 1993, arts. 39-41](http://www.secretariasenado.gov.co/senado/basedoc/ley_0080_1993.html)). Dejarlo fuera del producto.
- **Consumidor:** puede serlo **también una empresa** que compra algo no ligado intrínsecamente a su actividad ([Ley 1480, art. 5](http://www.secretariasenado.gov.co/senado/basedoc/ley_1480_2011.html)). Entonces el silencio no vale como aceptación de un cobro, no se puede negar el reintegro de lo no ejecutado y puede haber retracto de 5 días hábiles en ventas a distancia, con excepciones ([arts. 43 y 47](http://www.secretariasenado.gov.co/senado/basedoc/ley_1480_2011_pr001.html)).

**Datos personales (nombres, correos, cédulas):**
- **[I]** La agencia es responsable; Redacta, encargada; AWS, subencargada. **[H]** Con contrato de transmisión no hace falta informar ni pedir permiso para ese envío internacional ([Decreto 1377 de 2013, arts. 24 y 25](https://normograma.dian.gov.co/dian/compilacion/docs/decreto_1377_2013.htm)); la autorización de base sí se exige ([Ley 1581, art. 9](http://www.secretariasenado.gov.co/senado/basedoc/ley_1581_2012.html)).
- **[H]** EE. UU. está en la lista de países adecuados de la SIC, sin quitar el deber de demostrar medidas ([Circular 005 de 2017](https://normograma.dian.gov.co/dian/compilacion/docs/circular_superindustria_0005_2017.htm)). Confirmar la lista vigente; la [Circular 003 de 2025](https://sedeelectronica.sic.gov.co/sites/default/files/normativa/Circular%20Externa%20003%20de%202025.pdf) trae cláusulas modelo para los demás países.
- **[H]** AWS afirma que no usa entradas ni salidas para entrenar ni las comparte con proveedores de modelos ([FAQ](https://aws.amazon.com/bedrock/faqs/)). **Ojo:** algunos modelos, como Claude Fable 5, exigen guardarlas hasta 30 días con posible revisión de AWS ([retención](https://docs.aws.amazon.com/bedrock/latest/userguide/data-retention.html)). Elegir un modelo que admita el modo `none` y activarlo.
- **Para la demo: solo cotizaciones ficticias.**

**Plantillas:** es ejercicio ilegal anunciarse como abogado sin serlo u ofrecer servicios personales que lo exijan ([Decreto 196 de 1971, art. 41](https://normativa.colpensiones.gov.co/colpensiones/docs/decreto_0196_1971.htm)). **[I]** Un formato que el usuario llena y revisa no parece caer ahí. **[N]** Norma que exija un aviso, o fallo sobre software. Aviso sugerido: "Formato de apoyo; no es asesoría legal".

**Debe revisar un abogado:** plantilla y reintegros, cláusula de firma, caso consumidor, y política y contrato de datos.

## 4. Lo que le falta a la orden de cambio
Base: [Ironclad, may-2026](https://ironcladapp.com/journal/learn/change-orders/), [ClickUp](https://clickup.com/learn/topic/operations/change-management/change-order/) y [formulario oficial de Misisipi](https://www.dfa.ms.gov/sites/default/files/Bureau%20of%20Building%20Grounds%20RPM%20Home/Forms%20and%20Information/Agencies%20%20Institutions/Construction%20Contract%20-%20Institution%20%20Agency%20Information/0%20Using%20Agency%20Change%20Order%20form.pdf) (sobre todo de construcción). La prioridad y lo no cubierto allí son criterio nuestro.

**Imprescindible**
1. Contrato original: número, fecha, objeto y órdenes anteriores con su valor acumulado.
2. Partes: razón social, NIT, y nombre, documento, cargo y facultad de quien firma.
3. Subtotal, IVA, total y moneda. La tarifa general es 19 %; hosting y nube figuran como excluidos ([E.T., arts. 468 y 476](http://www.secretariasenado.gov.co/senado/basedoc/estatuto_tributario_pr019.html)). El usuario confirma la tarifa.
4. **Lo ya hecho de lo retirado:** avance, pagado, y si se cobra, abona o devuelve. Sin esto, restar el precio completo puede estar mal.
5. Forma de pago: saldo, hitos y fechas.
6. Fecha de entrega anterior y nueva, días de diferencia y fecha de vigencia.

**Después:** entregables y criterio de aceptación de lo agregado; precio por ítem; motivo y mensaje original; exclusiones; "rige cuando ambas partes firmen"; método de firma pactado.

## 5. Veredicto
- **Hackatón: sí, condicionado [I].** *Impacto:* medio; sin un caso real, flojo. *Innovación:* media-baja si se presenta como "detecta cambios"; media si se muestra la cadena y se mide contra un modelo solo. *AWS (35 %):* pesa más que la idea; en la propuesta figura como pendiente. *Funcional:* alcanzable si se recorta.
- **Negocio: no por ahora.** Hay alternativas desde US$0-19 al mes; no hay evidencia de que alguien pague por esta diferencia **[I]**.
- **Argumento más fuerte en contra:** en una cotización de 5 a 10 módulos, el dueño ya sabe qué depende de qué, o se lo pregunta gratis a un chat. Y el mapa solo acierta si alguien confirmó las dependencias.

**Prueba de 24 horas.** Tres personas que vendan software y hayan tenido un cambio este año; 20 minutos, con una cotización propia sin datos personales:
1. Cuentan su último cambio: qué olvidaron y cuánto costó.
2. Reciben un cambio y anotan a mano qué se afecta. Se pide lo mismo a un chat general.
3. Ven Redacta y se comparan las tres listas.

**Seguir** si al menos 2 de 3 omitieron una dependencia real que Redacta sí mostró **y** 2 de 3 piden usarla en su próximo cambio. **Descartar la cadena como gancho** si 0 o 1 omitió algo, o si el chat la encontró igual en los 3 casos. Tres personas bastan para descartar, no para probar que hay mercado.

**Corregir ya en la propuesta:** la tabla de alternativas solo nombra plantillas y "un modelo"; un jurado hallará Apropo o LimesWorth en minutos. Nombrarlas y explicar la diferencia.
