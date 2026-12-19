import { RemovalPolicy } from 'aws-cdk-lib';
import { AttributeType, Billing, ProjectionType, TableEncryptionV2, TableV2 } from 'aws-cdk-lib/aws-dynamodb';
import { Construct } from 'constructs';

/**
 * Tabla única de solicitudes. Llaves e índice iguales a los de la API
 * (api/src/adapters/out/dynamodb/table-schema.ts); una prueba verifica que no se desincronicen.
 *
 *   Tabla:  PK = TENANT#<tenantId>                  SK = REQ#<ulid>
 *   GSI1:   GSI1PK = TENANT#<tenantId>#STATUS#<st>  GSI1SK = REQ#<ulid>
 */
export class RequestsTable extends Construct {
  readonly table: TableV2;

  constructor(scope: Construct, id: string) {
    super(scope, id);

    this.table = new TableV2(this, 'Table', {
      partitionKey: { name: 'PK', type: AttributeType.STRING },
      sortKey: { name: 'SK', type: AttributeType.STRING },
      globalSecondaryIndexes: [
        {
          indexName: 'GSI1',
          partitionKey: { name: 'GSI1PK', type: AttributeType.STRING },
          sortKey: { name: 'GSI1SK', type: AttributeType.STRING },
          projectionType: ProjectionType.ALL,
        },
      ],
      // Bajo demanda: sin capacidad que calcular; se paga por petición.
      billing: Billing.onDemand(),
      // Cifrado en reposo con llave administrada por AWS.
      encryption: TableEncryptionV2.awsManagedKey(),
      // Restaurar la tabla a cualquier segundo de los últimos 35 días.
      pointInTimeRecoverySpecification: { pointInTimeRecoveryEnabled: true },
      // Los datos de las filiales no se pierden por un error en el stack: borrar la tabla
      // exige quitar primero la protección, y al borrar el stack la tabla se conserva.
      deletionProtection: true,
      removalPolicy: RemovalPolicy.RETAIN,
    });
  }
}
