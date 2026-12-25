export const LARGO_CODIGO = 8;
const CODIGO = /^[A-HJKMNP-Z2-9]{8}$/;
/**
 * El alfabeto no los usa porque se confunden al leer o dictar un código. No se convierten (la O en
 * 0, la I en 1): el 0 y el 1 tampoco existen, y el resultado seguiría sin ser un código.
 */
const AMBIGUOS = /[0O1IL]/;

/** Como lo espera el servidor. */
export const enMayusculas = (codigo: string) => codigo.toUpperCase();

export const esCodigo = (codigo: string) => CODIGO.test(enMayusculas(codigo));

/**
 * Lo escrito, sin espacios. Si se pega el mensaje entero de «Compartir código», se queda con el
 * código. No borra los signos que no valen: hay que ver cuál sobra. Tampoco lo pasa a mayúsculas:
 * cambiar el campo en cada tecla hace que TalkBack relea todo y tape el error.
 */
export function limpiarCodigo(escrito: string): string {
  const enMensaje = escrito.match(/\b[A-HJKMNP-Z2-9]{8}\b/g)?.at(-1);
  return enMensaje ?? escrito.replace(/\s/g, '').slice(0, LARGO_CODIGO);
}

/** Qué tiene de malo mientras se escribe. Que esté a medias no es un error. */
export function errorDeCodigo(escrito: string): string | undefined {
  const codigo = enMayusculas(escrito);
  if (AMBIGUOS.test(codigo)) {
    return 'El código nunca lleva 0, O, 1, I ni L: se confunden al copiarlo.';
  }
  return /[^A-Z0-9]/.test(codigo) ? 'Solo letras sin tilde y números.' : undefined;
}
