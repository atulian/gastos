# Gastos

App mínima para anotar gastos de a dos en una planilla de Google. Se escribe el monto, se elige la categoría y se toca Guardar.

- Se instala desde el navegador, en la pantalla de inicio.
- Funciona sin señal: guarda en el teléfono y envía al volver.
- Avisa cuando la otra persona carga algo, y a la noche si ese día no se cargó nada.
- La planilla sigue siendo la única fuente de datos. Este repositorio no contiene datos ni claves.

## Conectar la planilla

1. En [script.new](https://script.new) crear un proyecto y pegar `planilla/Codigo.gs`, con el identificador de la planilla en `PLANILLA`.
2. Ejecutar `configurar` y autorizar. La clave aparece en el registro de ejecución.
3. **Implementar > Nueva implementación > Aplicación web**. Ejecutar como: *Yo*. Acceso: *Cualquier persona*.
4. En el teléfono, agregar la app a la pantalla de inicio, abrirla desde ahí y pegar el enlace y la clave.

La clave permite cargar gastos y ver la deuda, no abrir la planilla. Si se filtra, ejecutar `cambiarClave` y volver a conectar.

## Probar

```bash
node --test pruebas/
node pruebas/servidor.js
```

El segundo comando abre la app en `http://127.0.0.1:8791` con una planilla simulada. La conexión de los teléfonos solo acepta enlaces de `script.google.com`; para ver la app sin conectar, usar "Probar con datos de ejemplo".
