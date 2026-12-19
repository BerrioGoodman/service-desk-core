/**
 * La solicitud no existe PARA ESTE USUARIO. Se usa igual si no existe en ninguna parte o si
 * existe en otra filial: así, quien prueba ids ajenos no puede saber si una solicitud existe.
 */
export class NotFoundError extends Error {
  constructor() {
    super('La solicitud no existe.');
    this.name = 'NotFoundError';
  }
}
