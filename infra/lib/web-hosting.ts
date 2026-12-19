import { RemovalPolicy, Stack } from 'aws-cdk-lib';
import type { IHttpApi } from 'aws-cdk-lib/aws-apigatewayv2';
import {
  AllowedMethods,
  CachePolicy,
  Distribution,
  FunctionCode,
  FunctionEventType,
  FunctionRuntime,
  HttpVersion,
  OriginRequestPolicy,
  PriceClass,
  ResponseHeadersPolicy,
  ViewerProtocolPolicy,
  Function as CloudFrontFunction,
} from 'aws-cdk-lib/aws-cloudfront';
import { HttpOrigin, S3BucketOrigin } from 'aws-cdk-lib/aws-cloudfront-origins';
import { BlockPublicAccess, Bucket, BucketEncryption } from 'aws-cdk-lib/aws-s3';
import { BucketDeployment, Source } from 'aws-cdk-lib/aws-s3-deployment';
import { Construct } from 'constructs';

/**
 * Las rutas de Angular (/solicitudes, /x/y) no existen como archivos: se reescriben a
 * /index.html y el router de Angular las resuelve. Los archivos (main-ABC.js) pasan tal cual.
 *
 * Se hace con una CloudFront Function y no con "páginas de error" de la distribución, porque
 * estas aplican a toda la distribución y convertirían en index.html los 404 de la API
 * ("La solicitud no existe").
 */
export const SPA_REWRITE_CODE = `function handler(event) {
  var request = event.request;
  if (request.uri.indexOf('.') === -1) {
    request.uri = '/index.html';
  }
  return request;
}`;

export interface WebHostingProps {
  readonly api: IHttpApi;
  /** Carpeta con el build de producción de Angular (web/dist/web/browser). */
  readonly webAssetsPath: string;
}

/**
 * La web en un bucket S3 privado, servida por CloudFront. CloudFront también envía /api/* a la
 * API, así que el navegador ve un solo origen (sin CORS), igual que con Nginx en Docker.
 */
export class WebHosting extends Construct {
  readonly distribution: Distribution;

  constructor(scope: Construct, id: string, props: WebHostingProps) {
    super(scope, id);

    // Privado: solo CloudFront lo lee (Origin Access Control). Nadie accede al bucket directo.
    const bucket = new Bucket(this, 'Bucket', {
      blockPublicAccess: BlockPublicAccess.BLOCK_ALL,
      encryption: BucketEncryption.S3_MANAGED,
      enforceSSL: true,
      // Solo contiene el build de la web, que se puede regenerar.
      removalPolicy: RemovalPolicy.DESTROY,
      autoDeleteObjects: true,
    });

    const spaRewrite = new CloudFrontFunction(this, 'SpaRewrite', {
      code: FunctionCode.fromInline(SPA_REWRITE_CODE),
      runtime: FunctionRuntime.JS_2_0,
    });

    const { region, urlSuffix } = Stack.of(this);
    const apiOrigin = new HttpOrigin(`${props.api.apiId}.execute-api.${region}.${urlSuffix}`);

    this.distribution = new Distribution(this, 'Distribution', {
      comment: 'Mesa de Solicitudes',
      defaultRootObject: 'index.html',
      httpVersion: HttpVersion.HTTP2_AND_3,
      priceClass: PriceClass.PRICE_CLASS_100,
      defaultBehavior: {
        origin: S3BucketOrigin.withOriginAccessControl(bucket),
        viewerProtocolPolicy: ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
        cachePolicy: CachePolicy.CACHING_OPTIMIZED,
        responseHeadersPolicy: ResponseHeadersPolicy.SECURITY_HEADERS,
        functionAssociations: [{ function: spaRewrite, eventType: FunctionEventType.VIEWER_REQUEST }],
      },
      additionalBehaviors: {
        '/api/*': {
          origin: apiOrigin,
          viewerProtocolPolicy: ViewerProtocolPolicy.HTTPS_ONLY,
          allowedMethods: AllowedMethods.ALLOW_ALL,
          // Nunca se guarda en caché: cada filial ve sus datos y siempre los actuales.
          cachePolicy: CachePolicy.CACHING_DISABLED,
          // Pasa cabeceras (incluida Authorization) y query; no Host, que API Gateway rechazaría.
          originRequestPolicy: OriginRequestPolicy.ALL_VIEWER_EXCEPT_HOST_HEADER,
          responseHeadersPolicy: ResponseHeadersPolicy.SECURITY_HEADERS,
        },
      },
    });

    // Sube el build al bucket e invalida index.html para que se vea la versión nueva.
    new BucketDeployment(this, 'Deployment', {
      sources: [Source.asset(props.webAssetsPath)],
      destinationBucket: bucket,
      distribution: this.distribution,
      distributionPaths: ['/index.html'],
    });
  }
}
