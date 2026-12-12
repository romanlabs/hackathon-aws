import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { SFNClient, StartExecutionCommand } from '@aws-sdk/client-sfn';
import { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';
import { crearAlmacen } from '../almacen.js';
import { rutasApi } from '../api.js';
import { manejar } from '../http.js';

const { TABLA, CUBO, FLUJO, LIMITE_DIARIO } = process.env;
const s3 = new S3Client();
const sfn = new SFNClient();

export const handler = manejar(rutasApi({
  almacen: crearAlmacen(DynamoDBDocumentClient.from(new DynamoDBClient()), { tabla: TABLA, limiteDiario: Number(LIMITE_DIARIO) }),
  iniciar: (entrada) => sfn.send(new StartExecutionCommand({ stateMachineArn: FLUJO, name: entrada.trabajo, input: JSON.stringify(entrada) })),
  guardarArchivo: (id, Body, ContentType) => s3.send(new PutObjectCommand({ Bucket: CUBO, Key: `cotizaciones/${id}`, Body, ContentType })),
}));
