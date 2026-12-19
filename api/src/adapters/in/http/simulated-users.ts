/**
 * Identidad simulada: el alcance no incluye un proveedor de identidad real.
 *
 * Cada usuario tiene un token opaco. El cliente solo envía el token: la filial y el rol los
 * resuelve el servidor. Así nadie puede "declararse" de otra filial cambiando un campo, que es
 * lo que importa para el aislamiento. En AWS, este archivo se reemplaza por un autorizador de
 * Cognito que valida un JWT y entrega los mismos datos (usuario, filial, rol).
 */
import type { Actor } from '../../../domain/request.js';

export interface SimulatedUser extends Actor {
  readonly name: string;
}

export const SIMULATED_USERS: Readonly<Record<string, SimulatedUser>> = {
  'demo-filial-a': { userId: 'ana@filial-a', name: 'Ana (filial A)', tenantId: 'filial-a', role: 'FILIAL' },
  'demo-filial-b': { userId: 'bruno@filial-b', name: 'Bruno (filial B)', tenantId: 'filial-b', role: 'FILIAL' },
  'demo-filial-c': { userId: 'carla@filial-c', name: 'Carla (filial C)', tenantId: 'filial-c', role: 'FILIAL' },
  'demo-analista-a': { userId: 'luis@centro', name: 'Luis (analista, filial A)', tenantId: 'filial-a', role: 'ANALISTA' },
  'demo-analista-b': { userId: 'marta@centro', name: 'Marta (analista, filial B)', tenantId: 'filial-b', role: 'ANALISTA' },
};
