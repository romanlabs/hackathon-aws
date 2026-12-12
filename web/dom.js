// Ayudas mínimas para crear elementos. El texto entra siempre con textContent.
export const $ = (id) => document.getElementById(id);

export const crear = (etiqueta, clase, ...hijos) => {
  const e = document.createElement(etiqueta);
  if (clase) e.className = clase;
  e.append(...hijos.filter((h) => h !== undefined && h !== null));
  return e;
};

export const boton = (texto, accion, clase) => {
  const b = crear('button', clase, texto);
  b.type = 'button';
  b.addEventListener('click', accion);
  return b;
};

let serie = 0;
/** Campo con etiqueta y mensaje de error al lado. `error(texto)` lo muestra u oculta. */
export function campo(etiqueta, atributos = {}, clase = '') {
  const id = `campo-${++serie}`;
  const entrada = Object.assign(crear('input'), { id, type: 'text', autocomplete: 'off', ...atributos });
  const aviso = Object.assign(crear('p', 'error'), { id: `${id}-error` });
  const rotulo = Object.assign(crear('label', '', etiqueta), { htmlFor: id });
  const error = (texto = '') => {
    aviso.textContent = texto;
    entrada.toggleAttribute('aria-invalid', Boolean(texto));
    if (texto) { entrada.setAttribute('aria-invalid', 'true'); entrada.setAttribute('aria-describedby', aviso.id); }
    else entrada.removeAttribute('aria-describedby');
  };
  entrada.addEventListener('input', () => error());
  return { caja: crear('div', `campo ${clase}`, rotulo, entrada, aviso), entrada, error };
}
