import { Injectable, signal } from '@angular/core';

/**
 * Usuarios de demostración: los mismos tokens que reconoce la API
 * (api/src/adapters/in/http/simulated-users.ts). El frontend solo guarda el token;
 * la filial y el rol los resuelve el servidor a partir de él.
 */
export interface DemoUser {
  readonly token: string;
  readonly name: string;
  /** Filial o rol, para mostrar junto al nombre. */
  readonly detail: string;
}

export const DEMO_USERS: readonly DemoUser[] = [
  { token: 'demo-filial-a', name: 'Ana', detail: 'Filial A · 50.000 solicitudes' },
  { token: 'demo-filial-b', name: 'Bruno', detail: 'Filial B' },
  { token: 'demo-filial-c', name: 'Carla', detail: 'Filial C · sin solicitudes' },
  { token: 'demo-analista-a', name: 'Luis', detail: 'Analista de la filial A' },
  { token: 'demo-analista-b', name: 'Marta', detail: 'Analista de la filial B' },
];

const STORAGE_KEY = 'service-desk.user';

/** Usuario activo, como signal: quien lo lea se actualiza solo cuando cambia. */
@Injectable({ providedIn: 'root' })
export class Session {
  readonly users = DEMO_USERS;
  private readonly current = signal<DemoUser>(this.restore());
  readonly user = this.current.asReadonly();

  select(token: string): void {
    const user = DEMO_USERS.find((u) => u.token === token);
    if (!user) return;
    this.current.set(user);
    localStorage.setItem(STORAGE_KEY, token);
  }

  private restore(): DemoUser {
    const saved = localStorage.getItem(STORAGE_KEY);
    return DEMO_USERS.find((u) => u.token === saved) ?? DEMO_USERS[0];
  }
}
