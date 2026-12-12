import { BedrockRuntimeClient } from '@aws-sdk/client-bedrock-runtime';
import { crearIa } from '../ia.js';

const { MODELO, ESFUERZO } = process.env;
const ia = crearIa(new BedrockRuntimeClient({ maxAttempts: 2 }), { modelo: MODELO, esfuerzo: ESFUERZO });

export const handler = async ({ seccion, ficha, revision }) =>
  (await ia.redactar({ seccion, ficha, problemas: revision.problemas })) ?? null;
