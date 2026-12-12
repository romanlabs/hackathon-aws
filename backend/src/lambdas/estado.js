import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';
import { crearAlmacen } from '../almacen.js';
import { crearEstado } from '../flujo.js';

export const handler = crearEstado(crearAlmacen(DynamoDBDocumentClient.from(new DynamoDBClient()), { tabla: process.env.TABLA }));
