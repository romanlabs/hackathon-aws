import { BedrockRuntimeClient } from '@aws-sdk/client-bedrock-runtime';
import { GetObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { crearIa } from '../ia.js';

const { CUBO, MODELO, ESFUERZO } = process.env;
const s3 = new S3Client();
const ia = crearIa(new BedrockRuntimeClient({ maxAttempts: 2 }), { modelo: MODELO, esfuerzo: ESFUERZO });

export async function handler({ id }) {
  const { Body, ContentType } = await s3.send(new GetObjectCommand({ Bucket: CUBO, Key: `cotizaciones/${id}` }));
  const { propuesta, preguntas, origenes } = await ia.leer(
    ContentType === 'application/pdf' ? { pdf: await Body.transformToByteArray() } : { texto: await Body.transformToString() });
  return { propuesta, preguntas, origenes };
}
