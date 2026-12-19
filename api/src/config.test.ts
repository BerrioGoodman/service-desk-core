import { describe, expect, it } from 'vitest';
import { ConfigError, loadConfig } from './config.js';

const local = { TABLE_NAME: 'service-requests', DYNAMODB_ENDPOINT: 'http://localhost:8000' };

function problemsOf(env: Record<string, string | undefined>): readonly string[] {
  try {
    loadConfig(env);
  } catch (error) {
    if (error instanceof ConfigError) return error.problems;
    throw error;
  }
  throw new Error('Se esperaba ConfigError');
}

describe('Configuración', () => {
  it('en local carga los valores y completa los opcionales con su valor por defecto', () => {
    expect(loadConfig(local)).toEqual({
      port: 3000,
      region: 'us-east-1',
      tableName: 'service-requests',
      dynamoEndpoint: 'http://localhost:8000',
    });
  });

  it('convierte el puerto de texto a número', () => {
    expect(loadConfig({ ...local, PORT: '8080' }).port).toBe(8080);
  });

  it('en AWS (Lambda) no exige endpoint: usa DynamoDB real con el rol IAM', () => {
    const config = loadConfig({ TABLE_NAME: 'service-requests', AWS_LAMBDA_FUNCTION_NAME: 'api' });

    expect(config.dynamoEndpoint).toBeUndefined();
  });

  it('fuera de AWS, sin endpoint, no arranca y explica qué hacer', () => {
    expect(problemsOf({ TABLE_NAME: 'service-requests' })).toEqual([
      'DYNAMODB_ENDPOINT es obligatorio fuera de AWS. Copia api/.env.example como api/.env o usa docker compose.',
    ]);
  });

  it('reporta todos los problemas juntos', () => {
    const problems = problemsOf({ PORT: 'ochenta', DYNAMODB_ENDPOINT: 'localhost' });

    expect(problems).toEqual([
      'PORT debe ser un número entero entre 1 y 65535.',
      'TABLE_NAME es obligatorio (nombre de la tabla de DynamoDB, mínimo 3 caracteres).',
      'DYNAMODB_ENDPOINT debe ser una URL, por ejemplo http://localhost:8000.',
    ]);
  });
});
