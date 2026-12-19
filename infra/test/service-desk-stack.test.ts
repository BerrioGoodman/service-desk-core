/**
 * Pruebas del stack sobre la plantilla de CloudFormation que genera, sin desplegar nada.
 * Verifican las decisiones que importan (aislamiento, mínimo privilegio, nada público), no
 * cada propiedad: así un cambio en CDK no rompe pruebas que no protegen nada.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { App } from 'aws-cdk-lib';
import { Match, Template } from 'aws-cdk-lib/assertions';
import { beforeAll, describe, expect, it } from 'vitest';
import { requestsTableDefinition } from '../../api/src/adapters/out/dynamodb/table-schema.js';
import { ServiceDeskStack } from '../lib/service-desk-stack.js';
import { SPA_REWRITE_CODE } from '../lib/web-hosting.js';

const MANAGED_CACHING_DISABLED = '4135ea2d-6df8-44a3-9df3-4b5a84be39ad';

type Resource = { Type: string; Properties: Record<string, unknown> };
type Statement = { Action: string | string[]; Resource: unknown };

let template: Template;

beforeAll(() => {
  // Mismos feature flags que `cdk synth`. Sin empaquetar la Lambda: aquí se revisa la
  // plantilla; el empaquetado real lo valida `npm run synth`.
  const { context } = JSON.parse(readFileSync(new URL('../cdk.json', import.meta.url), 'utf8')) as {
    context: Record<string, unknown>;
  };
  const app = new App({ context: { ...context, 'aws:cdk:bundling-stacks': [] } });
  const stack = new ServiceDeskStack(app, 'Test', {
    webAssetsPath: fileURLToPath(new URL('./fixtures/web/', import.meta.url)),
  });
  template = Template.fromStack(stack);
});

function onlyResource(type: string): Resource {
  const resources = Object.values(template.findResources(type)) as Resource[];
  expect(resources).toHaveLength(1);
  return resources[0]!;
}

function allStatements(): Statement[] {
  const policies = Object.values(template.findResources('AWS::IAM::Policy')) as Resource[];
  return policies.flatMap(
    (policy) => (policy.Properties['PolicyDocument'] as { Statement: Statement[] }).Statement,
  );
}

const asList = (action: string | string[]) => (Array.isArray(action) ? action : [action]);

type Attribute = { AttributeName?: string };
type TableProperties = {
  KeySchema: unknown;
  AttributeDefinitions: Attribute[];
  GlobalSecondaryIndexes: unknown;
  BillingMode: unknown;
};
const byName = (a: Attribute, b: Attribute) => (a.AttributeName ?? '').localeCompare(b.AttributeName ?? '');

describe('Datos (DynamoDB)', () => {
  it('usa exactamente las mismas llaves e índice que la API', () => {
    const expected = requestsTableDefinition('cualquiera');
    const table = onlyResource('AWS::DynamoDB::GlobalTable').Properties as unknown as TableProperties;

    expect(table.KeySchema).toEqual(expected.KeySchema);
    expect([...table.AttributeDefinitions].sort(byName)).toEqual([...(expected.AttributeDefinitions ?? [])].sort(byName));
    expect(table.GlobalSecondaryIndexes).toEqual(expected.GlobalSecondaryIndexes);
    expect(table.BillingMode).toBe(expected.BillingMode);
  });

  it('protege los datos: cifrado, recuperación a un punto en el tiempo y sin borrado accidental', () => {
    template.hasResource('AWS::DynamoDB::GlobalTable', {
      DeletionPolicy: 'Retain',
      UpdateReplacePolicy: 'Retain',
      Properties: {
        SSESpecification: { SSEEnabled: true },
        Replicas: [
          Match.objectLike({
            DeletionProtectionEnabled: true,
            PointInTimeRecoverySpecification: { PointInTimeRecoveryEnabled: true },
          }),
        ],
      },
    });
  });
});

describe('API (Lambda + API Gateway)', () => {
  it('corre en Node.js 24 sobre ARM y recibe el nombre de la tabla por variable de entorno', () => {
    const tableId = Object.keys(template.findResources('AWS::DynamoDB::GlobalTable'))[0]!;

    template.hasResourceProperties('AWS::Lambda::Function', {
      Runtime: 'nodejs24.x',
      Architectures: ['arm64'],
      Handler: 'index.handler',
      Environment: { Variables: Match.objectLike({ TABLE_NAME: { Ref: tableId } }) },
    });
  });

  it('da a la Lambda solo las operaciones que usa: sin Scan, sin borrar y solo sobre su tabla', () => {
    const dynamoStatements = allStatements().filter((s) => asList(s.Action).some((a) => a.startsWith('dynamodb:')));

    expect(dynamoStatements).toHaveLength(1);
    expect(asList(dynamoStatements[0]!.Action).sort()).toEqual(['dynamodb:GetItem', 'dynamodb:PutItem', 'dynamodb:Query']);
    expect(JSON.stringify(dynamoStatements[0]!.Resource)).not.toContain('"*"');
  });

  it('envía todas las rutas a la Lambda con límite de peticiones y logs de acceso', () => {
    template.hasResourceProperties('AWS::ApiGatewayV2::Route', { RouteKey: '$default' });
    template.hasResourceProperties('AWS::ApiGatewayV2::Stage', {
      StageName: '$default',
      DefaultRouteSettings: { ThrottlingRateLimit: 50, ThrottlingBurstLimit: 100 },
      AccessLogSettings: Match.objectLike({ DestinationArn: Match.anyValue() }),
    });
  });
});

describe('Web (S3 + CloudFront)', () => {
  it('guarda la web en un bucket privado, cifrado y que solo acepta HTTPS', () => {
    template.hasResourceProperties('AWS::S3::Bucket', {
      PublicAccessBlockConfiguration: {
        BlockPublicAcls: true,
        BlockPublicPolicy: true,
        IgnorePublicAcls: true,
        RestrictPublicBuckets: true,
      },
    });
    template.hasResourceProperties('AWS::S3::BucketPolicy', {
      PolicyDocument: {
        Statement: Match.arrayWith([
          Match.objectLike({ Effect: 'Deny', Condition: { Bool: { 'aws:SecureTransport': 'false' } } }),
        ]),
      },
    });
  });

  it('sirve todo por HTTPS y envía /api/* a la API sin caché', () => {
    template.hasResourceProperties('AWS::CloudFront::Distribution', {
      DistributionConfig: Match.objectLike({
        DefaultCacheBehavior: Match.objectLike({ ViewerProtocolPolicy: 'redirect-to-https' }),
        CacheBehaviors: [
          Match.objectLike({
            PathPattern: '/api/*',
            ViewerProtocolPolicy: 'https-only',
            CachePolicyId: MANAGED_CACHING_DISABLED,
          }),
        ],
      }),
    });
  });

  it('no usa páginas de error globales, que convertirían los 404 de la API en index.html', () => {
    template.hasResourceProperties('AWS::CloudFront::Distribution', {
      DistributionConfig: Match.objectLike({ CustomErrorResponses: Match.absent() }),
    });
  });
});

describe('Reescritura de rutas de Angular (CloudFront Function)', () => {
  type Handler = (event: { request: { uri: string } }) => { uri: string };
  const handler = new Function(`${SPA_REWRITE_CODE}\nreturn handler;`)() as Handler;

  it.each([
    ['/', '/index.html'],
    ['/solicitudes', '/index.html'],
    ['/solicitudes/01JFZZZZZZZZZZZZZZZZZZZZZZ', '/index.html'],
    ['/main-ABC123.js', '/main-ABC123.js'],
    ['/favicon.ico', '/favicon.ico'],
  ])('%s se sirve como %s', (uri, expected) => {
    expect(handler({ request: { uri } }).uri).toBe(expected);
  });
});
