/**
 * El proceso acordado, expresado como datos: registrar → atender → resolver → la filial confirma
 * y se cierra; si la filial no queda conforme, vuelve a atención.
 *
 * Este archivo es lo único que hay que tocar para cambiar el proceso. El ejecutor (workflow.ts)
 * no conoce ningún estado por nombre: lee esta definición y deduce de ella qué estados son finales.
 */
import type { Action, RequestStatus, Role } from './request.js';

export interface Transition {
  readonly from: RequestStatus;
  readonly to: RequestStatus;
  readonly allowedRole: Role;
  /** Cómo se nombra la acción en los mensajes de error ("No se puede {label} una solicitud…"). */
  readonly label: string;
}

export interface WorkflowDefinition {
  /** Etapa en la que queda toda solicitud nueva. */
  readonly initial: RequestStatus;
  /**
   * Una regla por acción. `Record<Action, Transition>` obliga a que estén todas:
   * si se agrega una acción a ACTIONS sin su regla, el proyecto no compila.
   */
  readonly transitions: Readonly<Record<Action, Transition>>;
}

export const WORKFLOW: WorkflowDefinition = {
  initial: 'REGISTRADA',
  transitions: {
    start: { from: 'REGISTRADA', to: 'EN_ATENCION', allowedRole: 'ANALISTA', label: 'iniciar la atención de' },
    resolve: { from: 'EN_ATENCION', to: 'RESUELTA', allowedRole: 'ANALISTA', label: 'resolver' },
    confirm: { from: 'RESUELTA', to: 'CERRADA', allowedRole: 'FILIAL', label: 'confirmar la solución de' },
    reject: { from: 'RESUELTA', to: 'EN_ATENCION', allowedRole: 'FILIAL', label: 'rechazar la solución de' },
  },
};

/** Cómo se nombra cada rol en los mensajes ("Solo {rol} puede…"). */
export const ROLE_LABEL: Readonly<Record<Role, string>> = {
  FILIAL: 'la filial',
  ANALISTA: 'un analista del centro de servicios',
};
