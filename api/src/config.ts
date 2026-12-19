/**
 * Configuración de la API, leída de variables de entorno y validada al arrancar (fail fast):
 * si falta o sobra algo, la API no arranca y explica qué corregir, en lugar de fallar
 * en la primera consulta o, peor, conectarse sin avisar a otra base.
 *
 * Aquí no hay secretos: en AWS las credenciales vienen del rol IAM de la Lambda.
 */
import { z } from 'zod';

const PORT_ERROR = 'PORT debe ser un número entero entre 1 y 65535.';
const TABLE_ERROR = 'TABLE_NAME es obligatorio (nombre de la tabla de DynamoDB, mínimo 3 caracteres).';

const envSchema = z.object({
  PORT: z.coerce.number({ error: PORT_ERROR }).int(PORT_ERROR).min(1, PORT_ERROR).max(65535, PORT_ERROR).default(3000),
  AWS_REGION: z.string().min(1).default('us-east-1'),
  TABLE_NAME: z.string({ error: TABLE_ERROR }).min(3, TABLE_ERROR),
  DYNAMODB_ENDPOINT: z.url('DYNAMODB_ENDPOINT debe ser una URL, por ejemplo http://localhost:8000.').optional(),
  /** Lo define AWS dentro de una Lambda. Sirve para saber si estamos en la nube. */
  AWS_LAMBDA_FUNCTION_NAME: z.string().optional(),
});

export interface Config {
  readonly port: number;
  readonly region: string;
  readonly tableName: string;
  /** Solo fuera de AWS (DynamoDB Local). */
  readonly dynamoEndpoint?: string;
}

export class ConfigError extends Error {
  constructor(readonly problems: readonly string[]) {
    const lines = problems.map((problem) => '  - ' + problem);
    super(['Configuración inválida:', ...lines].join('\n'));
    this.name = 'ConfigError';
  }
}

/** Función pura: recibe el entorno (por defecto process.env) para poder probarla sin tocarlo. */
export function loadConfig(env: Record<string, string | undefined> = process.env): Config {
  const parsed = envSchema.safeParse(env);
  if (!parsed.success) {
    throw new ConfigError(parsed.error.issues.map((issue) => issue.message));
  }

  const { PORT, AWS_REGION, TABLE_NAME, DYNAMODB_ENDPOINT, AWS_LAMBDA_FUNCTION_NAME } = parsed.data;
  const runningInAws = AWS_LAMBDA_FUNCTION_NAME !== undefined;

  // Fuera de AWS, sin endpoint el SDK apuntaría a DynamoDB real en la nube: se exige explícito.
  if (!runningInAws && DYNAMODB_ENDPOINT === undefined) {
    throw new ConfigError([
      'DYNAMODB_ENDPOINT es obligatorio fuera de AWS. Copia api/.env.example como api/.env o usa docker compose.',
    ]);
  }

  return { port: PORT, region: AWS_REGION, tableName: TABLE_NAME, dynamoEndpoint: DYNAMODB_ENDPOINT };
}
