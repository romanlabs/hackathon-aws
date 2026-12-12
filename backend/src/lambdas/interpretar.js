import { BedrockRuntimeClient } from '@aws-sdk/client-bedrock-runtime';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';
import { crearAlmacen } from '../almacen.js';
import { manejar } from '../http.js';
import { crearIa } from '../ia.js';
import { rutasInterpretar } from '../interpretar.js';

const { TABLA, LIMITE_DIARIO, MODELO, ESFUERZO } = process.env;

export const handler = manejar(rutasInterpretar({
  almacen: crearAlmacen(DynamoDBDocumentClient.from(new DynamoDBClient()), { tabla: TABLA, limiteDiario: Number(LIMITE_DIARIO) }),
  ia: crearIa(new BedrockRuntimeClient({ maxAttempts: 2 }), { modelo: MODELO, esfuerzo: ESFUERZO }),
}));
