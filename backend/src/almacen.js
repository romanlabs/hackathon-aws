import { GetCommand, PutCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb';

const clave = (id) => ({ pk: `PROYECTO#${id}` });

/** Acceso a DynamoDB. `db` es un DynamoDBDocumentClient. */
export function crearAlmacen(db, { tabla, limiteDiario = 100, diasVida = 7 }) {
  const expira = () => Math.floor(Date.now() / 1000) + diasVida * 86400;
  const condicional = (orden) => db.send(orden).then(() => true, (e) => {
    if (e.name === 'ConditionalCheckFailedException') return false;
    throw e;
  });
  return {
    leer: async (id) =>
      (await db.send(new GetCommand({ TableName: tabla, Key: clave(id), ConsistentRead: true }))).Item,

    crear: (proyecto) => db.send(new PutCommand({
      TableName: tabla, Item: { ...clave(proyecto.id), ...proyecto, expira: expira() },
      ConditionExpression: 'attribute_not_exists(pk)',
    })),

    /** Cambia `campos` solo si los valores `esperados` siguen iguales. Devuelve false si alguien cambió antes. */
    actualizar(id, campos, esperados) {
      const nombres = {}, valores = {};
      const pares = (objeto, p) => Object.entries(objeto).map(([campo, valor], i) => {
        nombres[`#${p}${i}`] = campo;
        valores[`:${p}${i}`] = valor;
        return `#${p}${i} = :${p}${i}`;
      });
      return condicional(new UpdateCommand({
        TableName: tabla, Key: clave(id),
        UpdateExpression: `SET ${pares(campos, 'c').join(', ')}`,
        ConditionExpression: pares(esperados, 'e').join(' AND '),
        ExpressionAttributeNames: nombres, ExpressionAttributeValues: valores,
      }));
    },

    /** Tope diario de operaciones con IA para toda la demo. Devuelve false si se agotó. */
    consumirCuota: () => condicional(new UpdateCommand({
      TableName: tabla, Key: { pk: `CUOTA#${new Date().toISOString().slice(0, 10)}` },
      UpdateExpression: 'ADD usos :uno SET expira = :expira',
      ConditionExpression: 'attribute_not_exists(usos) OR usos < :limite',
      ExpressionAttributeValues: { ':uno': 1, ':expira': expira(), ':limite': limiteDiario },
    })),
  };
}
